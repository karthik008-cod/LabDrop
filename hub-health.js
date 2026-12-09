// ============================================================
// LabDrop — Pre-Publish Health Shield & Heuristic Auto-Router
// Validates uploads before publish and auto-sorts into Subject/Exp slots
// ============================================================

const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { execFile } = require('child_process');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);

const CODE_TEXT_EXTS = new Set([
  '.c', '.cpp', '.cc', '.cxx', '.h', '.hpp', '.java', '.py', '.js', '.mjs', '.cjs',
  '.ts', '.tsx', '.jsx', '.html', '.htm', '.css', '.scss', '.json', '.xml', '.sql',
  '.sh', '.bash', '.txt', '.md', '.log', '.csv', '.r', '.kt', '.kts', '.rs', '.go',
  '.php', '.cs', '.swift', '.yaml', '.yml', '.mmd', '.puml'
]);

const SUBJECT_RULES = [
  {
    subject: 'SE Lab',
    patterns: [
      /\b(srs|software\s+requirements|dfd|data\s+flow\s+diagram|use\s*case|sequence\s+diagram|activity\s+diagram|class\s+diagram|uml|cocomo|waterfall|agile|scrum|gantt|testing|test\s*case|black\s*box|white\s*box|pert|cpm|se\s*lab)\b/i
    ],
    exts: ['.mmd', '.puml']
  },
  {
    subject: 'OS Lab',
    patterns: [
      /\b(fcfs|sjf|round\s*robin|priority\s+scheduling|banker'?s|semaphore|mutex|pthread|fork\(|wait\(|pipe\(|fifo|lru|page\s+replacement|deadlock|producer\s*consumer|dining\s*philosopher|cpu\s+scheduling|memory\s+allocation|os\s*lab)\b/i
    ],
    exts: []
  },
  {
    subject: 'DBMS',
    patterns: [
      /\b(create\s+table|select\s+.+\s+from|insert\s+into|foreign\s+key|primary\s+key|inner\s+join|group\s+by|pl\/sql|trigger|cursor|normalization|er\s*diagram|dbms|mysql|oracle|sqlite)\b/i
    ],
    exts: ['.sql']
  },
  {
    subject: 'CN',
    patterns: [
      /\b(socket|tcp|udp|subnet|cidr|dijkstra\s+routing|distance\s+vector|link\s+state|crc|hamming|checksum|sliding\s+window|stop\s+and\s+wait|arp|dhcp|dns|ns2|cisco|wireshark|cn\s*lab)\b/i
    ],
    exts: []
  },
  {
    subject: 'DSA',
    patterns: [
      /\b(linked\s*list|binary\s+tree|bst|avl|bfs|dfs|merge\s*sort|quick\s*sort|heap\s*sort|knapsack|dp|dynamic\s+programming|stack|queue|trie|kruskal|prim'?s|dsa\s*lab|hash\s*table)\b/i
    ],
    exts: []
  },
  {
    subject: 'Python / ML',
    patterns: [
      /\b(pandas|numpy|sklearn|scikit-learn|matplotlib|tensorflow|pytorch|linear\s+regression|logistic\s+regression|k-means|kmeans|naive\s+bayes|decision\s+tree|random\s+forest|pca|cnn)\b/i
    ],
    exts: ['.py', '.ipynb']
  },
  {
    subject: 'Web Dev',
    patterns: [
      /\b(react|express|dom|addEventListener|<!doctype html|localStorage|fetch\(|flexbox|grid-template|node\.js|mongodb|mongoose)\b/i
    ],
    exts: ['.html', '.htm', '.css', '.scss', '.jsx', '.tsx']
  }
];

function hasBalancedDelimiters(text) {
  const pairs = { '(': ')', '{': '}', '[': ']' };
  const closing = new Set([')', '}', ']']);
  const stack = [];
  let inSingle = false;
  let inDouble = false;
  let inBacktick = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1] || '';

    if (inLineComment) {
      if (ch === '\n') inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i++;
      }
      continue;
    }
    if (!inSingle && !inDouble && !inBacktick) {
      if (ch === '/' && next === '/') { inLineComment = true; i++; continue; }
      if (ch === '/' && next === '*') { inBlockComment = true; i++; continue; }
      if (ch === '#') { inLineComment = true; continue; }
    }

    if (ch === '\\' && (inSingle || inDouble || inBacktick)) {
      i++;
      continue;
    }
    if (ch === "'" && !inDouble && !inBacktick) { inSingle = !inSingle; continue; }
    if (ch === '"' && !inSingle && !inBacktick) { inDouble = !inDouble; continue; }
    if (ch === '`' && !inSingle && !inDouble) { inBacktick = !inBacktick; continue; }

    if (inSingle || inDouble || inBacktick) continue;

    if (pairs[ch]) {
      stack.push(pairs[ch]);
    } else if (closing.has(ch)) {
      if (stack.length === 0 || stack[stack.length - 1] !== ch) {
        return { ok: false, reason: `Unexpected '${ch}' bracket` };
      }
      stack.pop();
    }
  }

  if (stack.length > 0) {
    return { ok: false, reason: `Unclosed delimiter waiting for '${stack[stack.length - 1]}'` };
  }
  return { ok: true, reason: 'Balanced syntax delimiters' };
}

function inspectFileHealth(buffer, originalName) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return {
      healthStatus: 'corrupted',
      healthReason: 'Empty (0-byte) file detected',
      textSnippet: ''
    };
  }

  const ext = path.extname(originalName || '').toLowerCase();
  const len = buffer.length;

  // Magic-header checks for binary formats
  if (ext === '.pdf') {
    const head = buffer.slice(0, Math.min(16, len)).toString('ascii');
    if (!head.includes('%PDF-') || len < 100) {
      return { healthStatus: 'corrupted', healthReason: 'Invalid or truncated PDF header', textSnippet: '' };
    }
    return { healthStatus: 'ok', healthReason: 'Valid PDF header', textSnippet: '' };
  }

  if (['.zip', '.docx', '.xlsx', '.pptx'].includes(ext)) {
    const isPk = buffer[0] === 0x50 && buffer[1] === 0x4b && (buffer[2] === 0x03 || buffer[2] === 0x05) && (buffer[3] === 0x04 || buffer[3] === 0x06);
    if (!isPk || len < 22) {
      return { healthStatus: 'corrupted', healthReason: `Corrupted ${ext.toUpperCase()} archive structure`, textSnippet: '' };
    }
    return { healthStatus: 'ok', healthReason: `Valid ${ext.toUpperCase()} container`, textSnippet: '' };
  }

  if (ext === '.png') {
    const ok = len > 24 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
    return ok
      ? { healthStatus: 'ok', healthReason: 'Valid PNG image', textSnippet: '' }
      : { healthStatus: 'corrupted', healthReason: 'Corrupted PNG image header', textSnippet: '' };
  }

  if (ext === '.jpg' || ext === '.jpeg') {
    const ok = len > 24 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    return ok
      ? { healthStatus: 'ok', healthReason: 'Valid JPEG image', textSnippet: '' }
      : { healthStatus: 'corrupted', healthReason: 'Corrupted JPEG image header', textSnippet: '' };
  }

  if (ext === '.webp') {
    const ok = len > 20 && buffer.slice(0, 4).toString('ascii') === 'RIFF' && buffer.slice(8, 12).toString('ascii') === 'WEBP';
    return ok
      ? { healthStatus: 'ok', healthReason: 'Valid WebP image', textSnippet: '' }
      : { healthStatus: 'corrupted', healthReason: 'Corrupted WebP image header', textSnippet: '' };
  }

  if (ext === '.gif') {
    const head = buffer.slice(0, 6).toString('ascii');
    const ok = len > 20 && (head === 'GIF87a' || head === 'GIF89a');
    return ok
      ? { healthStatus: 'ok', healthReason: 'Valid GIF image', textSnippet: '' }
      : { healthStatus: 'corrupted', healthReason: 'Corrupted GIF header', textSnippet: '' };
  }

  // Code / Text validation
  if (CODE_TEXT_EXTS.has(ext)) {
    const sample = buffer.slice(0, Math.min(len, 256 * 1024));
    // Reject binary blobs masquerading as source files (null bytes)
    if (sample.includes(0x00)) {
      return { healthStatus: 'corrupted', healthReason: 'Binary bytes found inside text/code file', textSnippet: '' };
    }
    const text = sample.toString('utf8');
    const trimmed = text.trim();
    if (!trimmed) {
      return { healthStatus: 'corrupted', healthReason: 'Blank whitespace-only file', textSnippet: '' };
    }

    const snippet = trimmed.slice(0, 4000);

    if (ext === '.json') {
      try {
        JSON.parse(buffer.toString('utf8'));
        return { healthStatus: 'ok', healthReason: 'Valid JSON syntax', textSnippet: snippet };
      } catch (e) {
        return { healthStatus: 'syntax_error', healthReason: `JSON syntax error: ${e.message}`, textSnippet: snippet };
      }
    }

    if (ext === '.js' || ext === '.mjs' || ext === '.cjs') {
      try {
        new vm.Script(buffer.toString('utf8'), { filename: originalName || 'check.js' });
        return { healthStatus: 'ok', healthReason: 'JS syntax check passed', textSnippet: snippet };
      } catch (e) {
        return { healthStatus: 'syntax_error', healthReason: `JS syntax error: ${e.message}`, textSnippet: snippet };
      }
    }

    if (['.c', '.cpp', '.cc', '.cxx', '.h', '.hpp', '.java', '.kt', '.cs', '.go', '.rs', '.php', '.py', '.sql', '.ts'].includes(ext)) {
      if (len <= 256 * 1024) {
        const balanced = hasBalancedDelimiters(text);
        if (!balanced.ok) {
          return { healthStatus: 'syntax_error', healthReason: balanced.reason, textSnippet: snippet };
        }
      }
      return { healthStatus: 'ok', healthReason: 'Syntax sanity passed', textSnippet: snippet };
    }

    return { healthStatus: 'ok', healthReason: 'Text verified', textSnippet: snippet };
  }

  return { healthStatus: 'ok', healthReason: 'File header verified', textSnippet: '' };
}

function extractExperimentLabel(text) {
  const m = String(text || '').match(/\b(exp(?:eriment)?|week|lab|prac(?:tical)?|unit|assignment)\s*[-_#:. ]*\s*(\d{1,2}[a-z]?)\b/i);
  if (!m) return '';
  const num = m[2].toUpperCase();
  const kind = m[1].toLowerCase();
  if (kind.startsWith('week')) return `Week ${num}`;
  return `Exp ${num}`;
}

function heuristicClassifyPack(files = [], titleHint = '') {
  const combinedText = [
    titleHint,
    ...files.map(f => `${f.originalName || f.name || ''} ${f.textSnippet || ''}`)
  ].join('\n');

  const expLabel = extractExperimentLabel(titleHint) || extractExperimentLabel(files.map(f => f.originalName || '').join(' ')) || 'General';
  const scores = {};

  for (const rule of SUBJECT_RULES) {
    let score = 0;
    for (const pat of rule.patterns) {
      const matches = combinedText.match(new RegExp(pat.source, 'gi'));
      if (matches) score += Math.min(matches.length, 6) * 2;
    }
    for (const f of files) {
      const ext = path.extname(f.originalName || f.name || '').toLowerCase();
      if (rule.exts.includes(ext)) score += 3;
    }
    scores[rule.subject] = score;
  }

  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  const [topSubject, topScore] = ranked[0] || ['Other', 0];
  const confidence = topScore >= 4 ? Math.min(0.96, 0.55 + topScore * 0.04) : (topScore >= 2 ? 0.6 : 0.25);

  const firstBase = files[0]
    ? path.basename(files[0].originalName || files[0].name || 'Lab_Pack', path.extname(files[0].originalName || files[0].name || ''))
    : 'Lab Pack';

  return {
    subject: topScore >= 2 ? topSubject : 'Other',
    experimentLabel: expLabel,
    suggestedTitle: titleHint ? titleHint.trim().slice(0, 80) : `${topScore >= 2 ? topSubject : 'Lab'} ${expLabel} — ${firstBase}`.slice(0, 80),
    confidence
  };
}

const COMPILER_SYNTAX_EXTS = new Set(['.c', '.cpp', '.cc', '.cxx', '.py', '.java']);

function isBlockingHealthStatus(status) {
  return status === 'corrupted' || status === 'syntax_error' || status === 'syntax_warning';
}

function sanitizeCompilerDiagnostic(rawErr, displayName) {
  const lines = String(rawErr || '')
    .replace(/\r/g, '')
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean);

  // Pick the most actionable error/SyntaxError line first
  const errorLine = lines.find(l => /:\s*(?:fatal\s+)?error:|SyntaxError:|IndentationError:/i.test(l))
    || lines[lines.length - 1]
    || 'Compiler syntax check failed';

  const cleaned = errorLine
    .replace(/[A-Za-z]:\\[^\s:]+\\([^\\:\s]+)/g, '$1')
    .replace(/\/tmp\/[^\s:]+\/([^/:\s]+)/g, '$1')
    .trim();

  if (cleaned.startsWith(displayName)) return cleaned.slice(0, 180);
  return `${displayName}: ${cleaned}`.slice(0, 180);
}

async function execSyntaxTool(commands, argsBuilder) {
  for (const cmd of commands) {
    try {
      await execFileAsync(cmd, argsBuilder(cmd), {
        timeout: 5000,
        maxBuffer: 256 * 1024,
        windowsHide: true
      });
      return { available: true, ok: true };
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        continue;
      }
      const stderr = err.stderr || err.stdout || err.message || '';
      return { available: true, ok: false, stderr };
    }
  }
  return { available: false, ok: true };
}

async function runCompilerSyntaxCheck(buffer, ext, safeName, siblingFiles = []) {
  if (!COMPILER_SYNTAX_EXTS.has(ext) || buffer.length > 256 * 1024) {
    return { checked: false, ok: true };
  }

  const text = buffer.toString('utf8');
  if ((ext === '.c' || ext === '.cpp' || ext === '.cc' || ext === '.cxx') &&
      /#\s*include\s*["'](?:\/|\\|[A-Za-z]:|\.\.)/i.test(text)) {
    return { checked: true, ok: false, reason: 'Blocked suspicious non-local #include path' };
  }

  let tmpDir = '';
  try {
    tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'labdrop-chk-'));
    // Write optional sibling headers/Java sources cleanly without overwriting main target
    for (const sib of siblingFiles) {
      const sibBase = path.basename(sib.safeName || '');
      if (!sibBase || sibBase === path.basename(safeName)) continue;
      if (['.h', '.hpp', '.java'].includes(path.extname(sibBase).toLowerCase())) {
        await fs.promises.writeFile(path.join(tmpDir, sibBase), sib.buffer);
      }
    }

    let targetName = path.basename(safeName).replace(/[^A-Za-z0-9._-]/g, '_') || `source${ext}`;
    if (ext === '.java') {
      const classMatch = text.match(/\bpublic\s+(?:final\s+|abstract\s+)?(?:class|interface|enum|record)\s+([A-Za-z_][A-Za-z0-9_]*)/);
      targetName = `${classMatch ? classMatch[1] : 'Main'}.java`;
    }
    const targetPath = path.join(tmpDir, targetName);
    await fs.promises.writeFile(targetPath, buffer);

    if (ext === '.c') {
      const r = await execSyntaxTool(['gcc'], () => ['-fsyntax-only', '-Wformat', '-Werror=format', targetPath]);
      if (!r.available) return { checked: false, ok: true };
      if (!r.ok) return { checked: true, ok: false, reason: sanitizeCompilerDiagnostic(r.stderr, safeName) };
      return { checked: true, ok: true, tool: 'gcc' };
    }

    if (ext === '.cpp' || ext === '.cc' || ext === '.cxx') {
      const r = await execSyntaxTool(['g++'], () => ['-fsyntax-only', '-Wformat', '-Werror=format', targetPath]);
      if (!r.available) return { checked: false, ok: true };
      if (!r.ok) return { checked: true, ok: false, reason: sanitizeCompilerDiagnostic(r.stderr, safeName) };
      return { checked: true, ok: true, tool: 'g++' };
    }

    if (ext === '.py') {
      const r = await execSyntaxTool(['python', 'python3'], () => ['-B', '-m', 'py_compile', targetPath]);
      if (!r.available) return { checked: false, ok: true };
      if (!r.ok) return { checked: true, ok: false, reason: sanitizeCompilerDiagnostic(r.stderr, safeName) };
      return { checked: true, ok: true, tool: 'python' };
    }

    if (ext === '.java') {
      const outDir = path.join(tmpDir, 'out');
      await fs.promises.mkdir(outDir, { recursive: true });
      const r = await execSyntaxTool(['javac'], () => ['-proc:none', '-d', outDir, targetPath]);
      if (!r.available) return { checked: false, ok: true };
      if (!r.ok) return { checked: true, ok: false, reason: sanitizeCompilerDiagnostic(r.stderr, safeName) };
      return { checked: true, ok: true, tool: 'javac' };
    }
  } catch (err) {
    return { checked: false, ok: true };
  } finally {
    if (tmpDir) {
      fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  }
  return { checked: false, ok: true };
}

async function inspectFileHealthAsync(buffer, originalName, siblingFiles = []) {
  const base = inspectFileHealth(buffer, originalName);
  if (base.healthStatus !== 'ok') return base;

  const ext = path.extname(originalName || '').toLowerCase();
  const comp = await runCompilerSyntaxCheck(buffer, ext, originalName || `file${ext}`, siblingFiles);
  if (comp.checked && !comp.ok) {
    return {
      healthStatus: 'syntax_error',
      healthReason: comp.reason,
      textSnippet: base.textSnippet || ''
    };
  }
  if (comp.checked && comp.ok) {
    return {
      healthStatus: 'ok',
      healthReason: `Compiled clean (${comp.tool})`,
      textSnippet: base.textSnippet || ''
    };
  }
  return base;
}

module.exports = {
  CODE_TEXT_EXTS,
  inspectFileHealth,
  inspectFileHealthAsync,
  isBlockingHealthStatus,
  extractExperimentLabel,
  heuristicClassifyPack
};
