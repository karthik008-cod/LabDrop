"""Builds public/guides/ from tools/guides/content/.

    python tools/guides/build.py
    node tools/sync-header.js

Each content file starts with "key: value" lines, then a line of ---, then HTML.
    {{code LANG FILE}}   program from programs/
    {{out NAME}}         captured output from output/
    ```LANG ... ```      inline snippet (LANG "out" for output)
"""
import html, json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
PUB = os.path.join(ROOT, 'public')
SITE = 'https://labdrop.online'
AUTHOR = 'Yuvaan Kaarthikeyaa Adulapuram'
CSS = '3'

def icon(body, size=18, width=2):
    return (f'<svg width="{size}" height="{size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" '
            f'stroke-width="{width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{body}</svg>')

SECTIONS = [
    ('share', 'Sharing Files', 'Move files between phones and computers.',
     '<path d="M8 3 4 7l4 4"/><path d="M4 7h16"/><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/>'),
    ('labdrop', 'Using LabDrop', 'Transfers, classes, Lab Hub and the app.',
     '<path d="M12 3v12"/><path d="m17 8-5-5-5 5"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>'),
    ('exam', 'Records and Viva', 'Lab records and viva questions with answers.',
     '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M16 13H8"/><path d="M16 17H8"/>'),
    ('c', 'C Programming', 'Programs, pointers and compiler errors.',
     '<path d="m16 18 6-6-6-6"/><path d="m8 6-6 6 6 6"/>'),
    ('ds', 'Data Structures', 'Lists, stacks, queues, sorting and searching.',
     '<rect x="16" y="16" width="6" height="6" rx="1"/><rect x="2" y="16" width="6" height="6" rx="1"/><rect x="9" y="2" width="6" height="6" rx="1"/><path d="M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3"/><path d="M12 12V8"/>'),
    ('py', 'Python', 'Lab programs and error messages.',
     '<path d="m4 17 6-6-6-6"/><path d="M12 19h8"/>'),
    ('java', 'Java', 'Object-oriented lab programs.',
     '<path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>'),
    ('core', 'Databases and Operating Systems', 'SQL queries and CPU scheduling.',
     '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/><path d="M3 12a9 3 0 0 0 18 0"/>'),
]
SECTION = {s[0]: s for s in SECTIONS}
LANG = {'c': 'C', 'python': 'Python', 'java': 'Java', 'sql': 'SQL', 'text': 'Text', 'out': 'Output'}

KEYWORDS = {
    'c': 'int char float double long short void unsigned signed const struct union enum typedef static return if else for while do switch case break continue default sizeof NULL',
    'java': 'int char float double long boolean void class interface abstract extends implements public private protected static final return if else for while do switch case break continue default new this super try catch finally throw throws import package instanceof null true false',
    'python': 'def class return if elif else for while in not and or is import from as with try except finally raise pass break continue lambda None True False',
    'sql': 'SELECT FROM WHERE AND OR NOT NULL IS IN LIKE BETWEEN ORDER BY GROUP HAVING INNER LEFT RIGHT JOIN ON AS ASC DESC INSERT INTO VALUES UPDATE SET DELETE CREATE TABLE ALTER DROP PRIMARY FOREIGN KEY REFERENCES UNIQUE CHECK INTEGER VARCHAR DISTINCT',
}
COMMENT = {'c': r'/\*.*?\*/|//[^\n]*', 'java': r'/\*.*?\*/|//[^\n]*', 'python': r'#[^\n]*', 'sql': r'--[^\n]*'}

def highlight(code, lang):
    if lang not in KEYWORDS:
        return html.escape(code, quote=False)
    words = set(KEYWORDS[lang].split())
    pre = r'|(?P<pre>^[ \t]*#[^\n]*)' if lang == 'c' else ''
    token = re.compile(
        rf'(?P<com>{COMMENT[lang]}){pre}|(?P<str>[fr]?"(?:\\.|[^"\\\n])*"|\'(?:\\.|[^\'\\\n])*\')'
        r'|(?P<num>\b\d+(?:\.\d+)?f?\b)|(?P<word>[A-Za-z_]\w*)', re.S | re.M)
    out, pos = [], 0
    for m in token.finditer(code):
        out.append(html.escape(code[pos:m.start()], quote=False))
        text, kind = html.escape(m.group(0), quote=False), m.lastgroup
        if kind == 'word':
            kind = 'key' if m.group(0) in words else None
        out.append(f'<span class="tk-{kind}">{text}</span>' if kind else text)
        pos = m.end()
    out.append(html.escape(code[pos:], quote=False))
    return ''.join(out)

COPY = icon('<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>', 13)

def block(code, lang, name=''):
    code = '\n'.join(l.rstrip() for l in code.strip('\n').split('\n'))
    if lang == 'out':
        return (f'<figure class="guide-code guide-code--out"><figcaption><span>Output</span></figcaption>'
                f'<pre tabindex="0"><samp>{html.escape(code, quote=False)}</samp></pre></figure>')
    label = LANG[lang] + (f'<span class="guide-code__file">{name}</span>' if name else '')
    return (f'<figure class="guide-code"><figcaption><span>{label}</span>'
            f'<button type="button" class="guide-copy" hidden>{COPY}<span>Copy</span></button></figcaption>'
            f'<pre tabindex="0"><code>{highlight(code, lang)}</code></pre></figure>')

def read(*parts):
    with open(os.path.join(*parts), encoding='utf-8') as f:
        return f.read()

def render_body(src):
    held = []
    def hold(s):
        held.append(s)
        return f'\x00{len(held) - 1}\x00'
    src = re.sub(r'```(\w+)\n(.*?)\n```', lambda m: hold(block(m[2], m[1])), src, flags=re.S)
    src = re.sub(r'\{\{code (\w+) (\S+)\}\}',
                 lambda m: hold(block(read(HERE, 'programs', m[2]), m[1], os.path.basename(m[2]))), src)
    src = re.sub(r'\{\{out (\S+)\}\}', lambda m: hold(block(read(HERE, 'output', m[1] + '.txt'), 'out')), src)
    src = src.replace('<table>', '<div class="guide-table-wrap"><table>').replace('</table>', '</table></div>')

    toc, used = [], set()
    def head(m):
        text = re.sub(r'<[^>]+>', '', m[1])
        slug = re.sub(r'[^a-z0-9]+', '-', html.unescape(text).lower()).strip('-')
        while slug in used:
            slug += '-2'
        used.add(slug)
        toc.append((slug, text))
        return f'<h2 id="{slug}">{m[1]}</h2>'
    src = re.sub(r'<h2>(.*?)</h2>', head, src)
    words = len(re.sub(r'<[^>]+>|\x00\d+\x00', ' ', src).split())
    lines = sum(h.count('\n') for h in held)
    src = re.sub(r'\x00(\d+)\x00', lambda m: held[int(m[1])], src)
    return src, toc, words, max(2, round(words / 200 + lines / 60))

def load():
    guides = {}
    for f in sorted(os.listdir(os.path.join(HERE, 'content'))):
        if not f.endswith('.html'):
            continue
        meta, body = read(HERE, 'content', f).split('\n---\n', 1)
        g = dict(l.split(': ', 1) for l in meta.strip().split('\n'))
        g['slug'] = f[:-5]
        g['order'] = int(g.get('order', 50))
        g['html'], g['toc'], g['words'], g['mins'] = render_body(body)
        guides[g['slug']] = g
    return guides

def nice_date(iso):
    months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split()
    y, m, d = iso.split('-')
    return f'{int(d)} {months[int(m) - 1]} {y}'

def card(g, tag):
    ic = SECTION[g['section']][3]
    return (f'          <a class="guide-item" href="/guides/{g["slug"]}.html">\n'
            f'            <span class="guide-item__icon">{icon(ic)}</span>\n'
            f'            <{tag}>{g["title"]}</{tag}>\n            <p>{g["short"]}</p>\n'
            f'            <span class="guide-item__read">{g["mins"]} min read</span>\n          </a>')

def fill_head(shell, title, desc, url, name, ld):
    a = lambda s: html.escape(html.unescape(s), quote=True)
    t = a(title)
    for pat, val in [
        (r'(<title>).*?(</title>)', t), (r'(<meta name="title" content=").*?(")', t),
        (r'(<meta name="description" content=").*?(")', a(desc)),
        (r'(<link rel="canonical" href=").*?(")', url),
        (r'(<meta property="og:url" content=").*?(")', url),
        (r'(<meta property="og:title" content=").*?(")', a(name)),
        (r'(<meta property="og:description" content=").*?(")', a(desc)),
        (r'(/css/guides\.css\?v=)\d+(")', CSS),
    ]:
        shell, n = re.subn(pat, lambda m: m[1] + val + m[2], shell, count=1, flags=re.S)
        assert n == 1, pat
    data = '\n  '.join('<script type="application/ld+json">' + json.dumps(x, ensure_ascii=False).replace('</', '<\\/') + '</script>' for x in ld)
    return re.sub(r'<script type="application/ld\+json">.*</script>', lambda m: data, shell, count=1, flags=re.S)

def main():
    guides = load()
    page = read(PUB, 'guides', 'how-to-write-a-lab-record.html')
    start = page.index('  <div class="page-wrapper">')
    end = page.index('  <!-- Global Footer -->')
    # Header in <head> ends at </head>; keep the LD+JSON regex away from the body.
    cut = page.index('</head>')
    headpart, top, foot = page[:cut], page[cut:start], page[end:]
    foot = re.sub(r'  <script src="/js/guide-page\.js[^\n]*\n', '', foot)
    foot = foot.replace('</body>', '  <script src="/js/guide-page.js?v=1" defer></script>\n</body>')
    crumb_sep = '<span aria-hidden="true">/</span>'

    for g in guides.values():
        sid, sname, _, _ = SECTION[g['section']]
        url = f'{SITE}/guides/{g["slug"]}.html'
        plain = html.unescape(re.sub(r'<[^>]+>', '', g['title']))
        ld = [{
            '@context': 'https://schema.org', '@type': 'Article', 'headline': plain, 'description': html.unescape(g['desc']),
            'datePublished': g['date'], 'dateModified': g['updated'],
            'author': {'@type': 'Person', 'name': AUTHOR, 'url': SITE + '/about.html'},
            'publisher': {'@type': 'Organization', 'name': 'LabDrop', 'logo': {'@type': 'ImageObject', 'url': SITE + '/labdroplogo.png'}},
            'mainEntityOfPage': url, 'image': SITE + '/labdroplogo.png', 'articleSection': sname,
        }, {
            '@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [
                {'@type': 'ListItem', 'position': 1, 'name': 'Guides', 'item': SITE + '/guides/'},
                {'@type': 'ListItem', 'position': 2, 'name': sname, 'item': f'{SITE}/guides/#{sid}'},
                {'@type': 'ListItem', 'position': 3, 'name': plain},
            ]}]
        related = [guides[s.strip()] for s in g['related'].split(',')]
        toc = '\n'.join(f'            <li><a href="#{s}">{t}</a></li>' for s, t in g['toc'])
        body = f'''  <div class="page-wrapper">
    <main class="main-area guide-container guide-container--article">
      <article class="guide-card">
        <nav class="guide-crumbs" aria-label="Breadcrumb"><a href="/guides/">Guides</a>{crumb_sep}<a href="/guides/#{sid}">{sname}</a></nav>
        <h1>{g['title']}</h1>
        <div class="guide-subtitle">{g['short']}</div>
        <div class="guide-meta">
          <span>{icon('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>', 14)}<a href="/about.html">{AUTHOR}</a></span>
          <span>{icon('<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>', 14)}Updated <time datetime="{g['updated']}">{nice_date(g['updated'])}</time></span>
          <span>{icon('<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>', 14)}{g['mins']} min read</span>
        </div>
        <aside class="guide-side">
          <details class="guide-toc">
            <summary>On this page</summary>
            <ul>
{toc}
            </ul>
          </details>
        </aside>
        <div class="guide-body">
{g['html'].strip()}
        </div>
        <div class="guide-more">
          <h2>Related guides</h2>
          <div class="guide-list">
{chr(10).join(card(r, 'h3') for r in related)}
          </div>
        </div>
      </article>
    </main>
  </div>

'''
        out = fill_head(headpart, g['seo'] + ' | LabDrop Guides', g['desc'], url, plain, ld) + top + body + foot
        with open(os.path.join(PUB, 'guides', g['slug'] + '.html'), 'w', encoding='utf-8', newline='\n') as f:
            f.write(out)

    # Index
    blocks, parts = [], []
    for sid, sname, sdesc, _ in SECTIONS:
        items = sorted((g for g in guides.values() if g['section'] == sid), key=lambda g: (g['order'], g['slug']))
        parts += [{'@type': 'Article', 'headline': html.unescape(g['title']), 'url': f'{SITE}/guides/{g["slug"]}.html'} for g in items]
        blocks.append(f'''        <section class="guide-section" id="{sid}">
          <h2>{sname}</h2>
          <p class="guide-section__desc">{sdesc}</p>
          <div class="guide-list">
{chr(10).join(card(g, 'h3') for g in items)}
          </div>
        </section>''')
    nav = ''.join(f'<a href="#{s[0]}">{s[1]}</a>' for s in SECTIONS)
    body = f'''  <div class="page-wrapper">
    <main class="main-area guide-container guide-container--index">
      <div class="guide-card">
        <h1>LabDrop Guides</h1>
        <div class="guide-subtitle">File sharing made simple, plus help with lab records, vivas and programs.</div>
        <nav class="guide-topics" aria-label="Subjects">{nav}</nav>
{chr(10).join(blocks)}
      </div>
    </main>
  </div>

'''
    desc = 'Clear steps for sharing files between phones and computers, using LabDrop, and preparing lab records, vivas and programs.'
    ld = [{'@context': 'https://schema.org', '@type': 'CollectionPage', 'name': 'LabDrop Guides', 'url': SITE + '/guides/', 'hasPart': parts}]
    out = fill_head(headpart, 'File Sharing Guides and Lab Help for Students | LabDrop', desc, SITE + '/guides/', 'File Sharing Guides and Lab Help for Students', ld)
    out = out.replace('<meta property="og:type" content="article" />', '<meta property="og:type" content="website" />')
    with open(os.path.join(PUB, 'guides', 'index.html'), 'w', encoding='utf-8', newline='\n') as f:
        f.write(out + top + body + foot)

    # Sitemap: replace the guide entries, keep the rest.
    path = os.path.join(PUB, 'sitemap.xml')
    sm = read(path)
    keep = [u for u in re.findall(r'  <url>.*?</url>\n', sm, re.S) if '/guides/' not in u and '/community.html' not in u]
    newest = max(g['updated'] for g in guides.values())
    rows = [('', newest, 'weekly', '0.9')] + [(g['slug'] + '.html', g['updated'], 'monthly', '0.8') for g in sorted(guides.values(), key=lambda g: g['slug'])]
    keep += [f'  <url>\n    <loc>{SITE}/guides/{s}</loc>\n    <lastmod>{d}</lastmod>\n    <changefreq>{c}</changefreq>\n    <priority>{p}</priority>\n  </url>\n' for s, d, c, p in rows]
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        f.write(sm[:sm.index('  <url>')] + ''.join(keep) + '</urlset>\n')

    for g in sorted(guides.values(), key=lambda g: g['section']):
        print(f"{g['words']:5} words {g['mins']:2} min  {g['section']:8} {g['slug']}")

if __name__ == '__main__':
    sys.exit(main())
