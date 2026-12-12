#!/usr/bin/env node
// LabDrop AI evaluation runner.
// Runs every AI action on every test file in cases.json, checks the answers automatically, and writes a scored report.
//   node ai-eval/run-eval.js [path/to/ai-service.js] [label]
// Needs GEMINI_API_KEY in .env. Results go to ai-eval/results/<label>/.
const path = require('path');
const fs = require('fs');
const ROOT = path.resolve(__dirname, '..');
require(path.join(ROOT, 'node_modules/dotenv')).config({ path: path.join(ROOT, '.env'), quiet: true });

const servicePath = path.resolve(process.argv[2] || path.join(ROOT, 'ai-service.js'));
const label = process.argv[3] || 'current';
const ai = require(servicePath);
const { cases } = JSON.parse(fs.readFileSync(path.join(__dirname, 'cases.json'), 'utf8'));
const outDir = path.join(__dirname, 'results', label);
fs.mkdirSync(outDir, { recursive: true });

const words = (t) => (t || '').split(/\s+/).filter(Boolean).length;
const EMOJI = /[\p{Extended_Pictographic}]/u;

// Mirror what the server routes do before calling the AI
async function loadFile(c) {
  const buf = fs.readFileSync(path.join(__dirname, c.file));
  const name = c.uploadName || path.basename(c.file);
  const pdfBase64 = buf.toString('base64');
  const placeholder = `[Attached Document/Diagram File: ${name}]`;
  if (typeof ai.preparePdfForAi === 'function') {
    const prep = await ai.preparePdfForAi(pdfBase64, name);
    return { name, pdfBase64: prep.sendMedia ? pdfBase64 : null, text: prep.text || placeholder, prep };
  }
  return { name, pdfBase64, text: placeholder, prep: null };
}

async function drillStart(file) {
  if (typeof ai.generateDrillQuestions === 'function') {
    return ai.generateDrillQuestions({ topic: '', filename: file.name, text: file.text, pdfBase64: file.pdfBase64, mimeType: 'application/pdf' });
  }
  // Old behaviour (server.js before this change): only the file name reached the AI
  const raw = await ai.callAi(`Generate 5 viva questions for: ${file.name}`,
    'You are a strict but encouraging viva examiner. Generate exactly 5 short viva questions for a CS lab student.\nFormat your response as valid JSON ONLY: { "questions": ["Q1?", "Q2?", "Q3?", "Q4?", "Q5?"] }', 1024);
  const m = raw.match(/\{[\s\S]*\}/);
  return (JSON.parse(m ? m[0] : raw).questions || []).slice(0, 5);
}

function check(c, action, text) {
  const fails = [];
  const lower = (text || '').toLowerCase();
  if (!text || words(text) < 25) fails.push('empty/too short');
  if (EMOJI.test(text)) fails.push('emoji');
  if (/\$\\|\\rightarrow|\\leq/.test(text)) fails.push('LaTeX');
  const required = action === 'lab_record' && c.labRecordMustInclude ? c.labRecordMustInclude : c.mustInclude;
  const missing = required.filter(k => !lower.includes(k.toLowerCase()));
  // Viva/flashcards may legitimately skip a term; require most of them
  const allowedMissing = action === 'lab_record' || action === 'summary' ? 0 : 1;
  if (missing.length > allowedMissing) fails.push('missing: ' + missing.join(', '));
  for (const pat of c.mustNotMatch) if (new RegExp(pat, 'i').test(text)) fails.push('should not contain /' + pat + '/');
  if (action === 'lab_record' && c.labRecordNeedsCode) {
    if (!new RegExp('```' + c.labRecordNeedsCode + '\\b', 'i').test(text)) fails.push('no ' + c.labRecordNeedsCode + ' code block');
  }
  if (action === 'lab_record') {
    const allowed = ['AIM', 'THEORY', 'ALGORITHM', 'SOURCE CODE', 'OUTPUT', 'RESULT'];
    const extra = [...text.matchAll(/^###\s+([A-Z][A-Z &/]+)\s*$/gm)].map(m => m[1].trim()).filter(h => !allowed.includes(h));
    if (extra.length) fails.push('unrequested sections: ' + extra.join(', '));
  }
  if (action === 'lab_record' && c.expectOutput && !text.includes(c.expectOutput)) fails.push('wrong/missing output (' + c.expectOutput + ')');
  return fails;
}

const ACTIONS = {
  lab_record: async (f) => (await ai.generateLabRecord({ codeContent: f.text, filename: f.name, selectedSections: ['aim', 'theory', 'algorithm', 'program', 'output', 'result'], engine: 'auto', pdfBase64: f.pdfBase64 })).markdown,
  viva: (f) => ai.generateExamPrep({ filesData: [{ name: f.name, content: f.text, isPdf: true, pdfBase64: f.pdfBase64 }], examType: 'viva', difficulty: 'medium' }),
  summary: (f) => ai.generateExamPrep({ filesData: [{ name: f.name, content: f.text, isPdf: true, pdfBase64: f.pdfBase64 }], examType: 'summarize', lengthType: 'medium' }),
  chat: (f) => ai.chatWithFiles('Explain this file in simple words.', `--- Attached PDF: ${f.name} ---\n${f.text}`, [], '', f.pdfBase64 ? [{ inlineData: { mimeType: 'application/pdf', data: f.pdfBase64 } }] : []),
  drill: async (f) => (await drillStart(f)).map((q, i) => `${i + 1}. ${q}`).join('\n')
};

(async () => {
  const rows = [];
  await Promise.all(cases.map(async (c) => {
    const f = await loadFile(c);
    for (const [action, run] of Object.entries(ACTIONS)) {
      const t = Date.now();
      let text = '', err = '';
      try { text = await run(f); } catch (e) { err = e.message; }
      const secs = ((Date.now() - t) / 1000).toFixed(1);
      let fails = err ? ['error: ' + err] : check(c, action, text);
      if (action === 'drill' && !err) {
        // Drill questions must be about the document, not generic
        const hits = c.drillTerms.filter(k => text.toLowerCase().includes(k.toLowerCase())).length;
        fails = [];
        if (hits < 3) fails.push(`generic questions (only ${hits} document terms)`);
      }
      fs.writeFileSync(path.join(outDir, `${c.id}__${action}.md`), text || err);
      rows.push({ id: c.id, action, secs, words: words(text), pass: fails.length === 0, fails });
    }
  }));
  rows.sort((a, b) => (a.id + a.action).localeCompare(b.id + b.action));
  const passed = rows.filter(r => r.pass).length;
  let report = `# LabDrop AI eval: ${label}\n\nScore: **${passed}/${rows.length}** checks passed\n\n| File | Action | Pass | Words | Time | Problems |\n|---|---|---|---|---|---|\n`;
  for (const r of rows) report += `| ${r.id} | ${r.action} | ${r.pass ? 'yes' : 'NO'} | ${r.words} | ${r.secs}s | ${r.fails.join('; ')} |\n`;
  fs.writeFileSync(path.join(outDir, 'REPORT.md'), report);
  console.log(report);
})();
