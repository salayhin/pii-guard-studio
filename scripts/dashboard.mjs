#!/usr/bin/env node
// Builds a static dashboard of ADRs, specs and tickets. Run: node scripts/dashboard.mjs
// Reads docs/adr/*.md, .scratch/<feature>/spec.md, .scratch/<feature>/issues/*.md, GLOSSARY.md.
// Writes docs/dashboard.html. No dependencies.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = join(ROOT, 'docs/dashboard.html');
const read = (p) => readFileSync(p, 'utf8').replace(/\r/g, '');
const ls = (d) => (existsSync(d) ? readdirSync(d).sort() : []);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const title = (src) => src.match(/^#\s+(.+)$/m)?.[1].trim() ?? '';
const field = (src, name) => src.match(new RegExp(`^\\*\\*${name}:\\*\\*\\s*(.+)$`, 'm'))?.[1].trim() ?? '';
const stripFields = (src) => src.replace(/^#\s+.+\n/, '').replace(/^\*\*(Status|Blocked by|Source|Tickets):\*\*.*$/gm, '');

function frontmatter(src) {
  const m = src.match(/^---\n([\s\S]*?)\n---\n/);
  const meta = {};
  if (m) for (const l of m[1].split('\n')) { const i = l.indexOf(':'); if (i > 0) meta[l.slice(0, i).trim()] = l.slice(i + 1).trim(); }
  return { meta, body: m ? src.slice(m[0].length) : src };
}

/** Ticket numbers from a "Blocked by" line: only the first sentence, ignoring (titles in parentheses). */
function parseBlockers(line) {
  const first = line.replace(/\([^)]*\)/g, '').split(/\.\s/)[0];
  if (/^\s*none/i.test(first)) return [];
  const out = [];
  for (const [, a, b] of first.matchAll(/\b(\d{2})(?:\s*[–-]\s*(\d{2}))?\b/g))
    for (let n = +a; n <= +(b ?? a); n++) out.push(String(n).padStart(2, '0'));
  return out;
}
assert.deepEqual(parseBlockers('None (can start immediately)'), []);
assert.deepEqual(parseBlockers('01, 03–08'), ['01', '03', '04', '05', '06', '07', '08']);
assert.deepEqual(parseBlockers('02 ("Mask text" finds a bare name). Works alongside signed-releases ticket 03.'), ['02']);
assert.deepEqual(parseBlockers('01 (Repo is on GitHub). Credentials from 02 are only needed for the signed path.'), ['01']);

// ---------- Minimal markdown: headings, paragraphs, nested lists, checkboxes, tables, inline code/bold/italic/links ----------

function inline(s) {
  const codes = [];
  s = s.replace(/`([^`]+)`/g, (_, c) => `\u0000${codes.push(c) - 1}\u0000`);
  s = esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?!\*)/g, '$1<em>$2</em>')
    .replace(/(^|[\s(])_([^_]+?)_(?=[\s.,;:)]|$)/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, u) => (/^https?:/.test(u) ? `<a href="${u}">${t}</a>` : t));
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${esc(codes[i])}</code>`);
}

function md(src) {
  const lines = src.split('\n');
  const html = [];
  const lists = []; // open lists: { type, indent }
  let para = [];
  const flush = () => { if (para.length) html.push(`<p>${inline(para.join(' '))}</p>`); para = []; };
  const close = (indent = -1) => { while (lists.length && lists.at(-1).indent > indent) html.push(`</li></${lists.pop().type}>`); };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let m;
    if (!line.trim()) { flush(); continue; }
    if ((m = line.match(/^(#{1,6})\s+(.*)/))) {
      flush(); close();
      const n = Math.min(m[1].length + 1, 5);
      html.push(`<h${n}>${inline(m[2])}</h${n}>`);
    } else if (line.startsWith('|') && /^\|[\s:|-]+\|$/.test(lines[i + 1] ?? '')) {
      flush(); close();
      const row = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const head = row(line);
      const body = [];
      for (i++; lines[i + 1]?.startsWith('|'); ) body.push(row(lines[++i]));
      html.push(`<table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${
        body.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
    } else if ((m = line.match(/^(\s*)([-*]|\d+\.)\s+(.*)/))) {
      flush();
      const indent = m[1].length;
      close(indent);
      if (!lists.length || lists.at(-1).indent < indent) {
        const type = /\d/.test(m[2]) ? 'ol' : 'ul';
        html.push(`<${type}>`); lists.push({ type, indent });
      } else html.push('</li>');
      const cb = m[3].match(/^\[( |x)\]\s+(.*)/i);
      html.push(cb
        ? `<li class="check${cb[1] === ' ' ? '' : ' done'}"><span class="box"></span><span>${inline(cb[2])}</span>`
        : `<li>${inline(m[3])}`);
    } else if (lists.length && /^\s+\S/.test(line)) {
      html.push(' ' + inline(line.trim())); // list item continuation
    } else {
      close();
      para.push(line.trim());
    }
  }
  flush(); close();
  return html.join('\n');
}

// ---------- Load ----------

const adrs = ls(join(ROOT, 'docs/adr')).filter((f) => /^\d{4}-.*\.md$/.test(f)).map((f) => {
  const { meta, body } = frontmatter(read(join(ROOT, 'docs/adr', f)));
  return { num: f.slice(0, 4), file: `docs/adr/${f}`, title: title(body), status: meta.status || 'accepted', implied: !meta.status, body: stripFields(body) };
});

const features = ls(join(ROOT, '.scratch')).map((slug) => {
  const dir = join(ROOT, '.scratch', slug);
  const specSrc = existsSync(join(dir, 'spec.md')) ? read(join(dir, 'spec.md')) : null;
  const prefix = slug.split('-').map((w) => w[0]).join('').toUpperCase();
  const spec = specSrc && {
    file: `.scratch/${slug}/spec.md`, title: title(specSrc).replace(/^Spec:\s*/, ''),
    status: (field(specSrc, 'Status') || 'draft').split(/\s/)[0], adr: specSrc.match(/docs\/adr\/(\d{4})/)?.[1], body: stripFields(specSrc),
  };
  const tickets = ls(join(dir, 'issues')).filter((f) => /^\d{2}-.*\.md$/.test(f)).map((f) => {
    const src = read(join(dir, 'issues', f));
    const statusLine = field(src, 'Status') || 'unknown';
    const blockedRaw = field(src, 'Blocked by');
    return {
      id: `${prefix}-${f.slice(0, 2)}`, slug, file: `.scratch/${slug}/issues/${f}`, title: title(src).replace(/^\d+:\s*/, ''),
      status: statusLine.split(/\s/)[0], statusNote: statusLine.replace(/^\S+\s*/, '').replace(/^\((.*)\)$/, '$1'),
      blockers: parseBlockers(blockedRaw).map((n) => `${prefix}-${n}`), blockedExtra: blockedRaw.replace(/\([^)]*\)/g, '').split(/\.\s/).slice(1).join('. ').trim(),
      done: (src.match(/^\s*[-*] \[x\]/gim) || []).length, total: (src.match(/^\s*[-*] \[[ x]\]/gim) || []).length, body: stripFields(src),
    };
  });
  return { slug, spec, tickets };
}).filter((f) => f.spec || f.tickets.length);

const glossaryPath = join(ROOT, 'GLOSSARY.md');
const glossary = existsSync(glossaryPath) ? read(glossaryPath) : '';
const project = title(glossary) || title(existsSync(join(ROOT, 'README.md')) ? read(join(ROOT, 'README.md')) : '') || 'Project';

// ---------- Derive ----------

const COLORS = ['#3b5bdb', '#0b7285', '#7048e8', '#c2255c', '#e8590c', '#2b8a3e', '#5c940d'];
const adrColor = new Map(adrs.map((a, i) => [a.num, COLORS[i % COLORS.length]]));
for (const f of features) for (const t of f.tickets) { t.adr = f.spec?.adr; t.color = adrColor.get(t.adr) ?? '#495057'; }
const tickets = features.flatMap((f) => f.tickets);
const byId = new Map(tickets.map((t) => [t.id, t]));
const isDone = (t) => t.status === 'done' || (t.total > 0 && t.done === t.total);
const canStart = (t) => !isDone(t) && t.blockers.every((b) => !byId.has(b) || isDone(byId.get(b)));
const blocks = new Map();
for (const t of tickets) for (const b of t.blockers) blocks.set(b, [...(blocks.get(b) ?? []), t]);
const stepOf = new Map();
const step = (t, seen = new Set()) => {
  if (stepOf.has(t.id)) return stepOf.get(t.id);
  if (seen.has(t.id)) return 1; // cycle guard
  seen.add(t.id);
  const s = 1 + Math.max(0, ...t.blockers.filter((b) => byId.has(b)).map((b) => step(byId.get(b), seen)));
  stepOf.set(t.id, s);
  return s;
};

// ---------- Render ----------

const cls = (s) => 's-' + s.toLowerCase().replace(/[^a-z-]/g, '');
const pill = (s, note = '') => `<span class="pill st ${cls(s)}"${note ? ` title="${esc(note)}"` : ''}>${esc(s)}</span>`;
const chip = (t) => `<a class="chip ${cls(isDone(t) ? 'done' : t.status)}" style="--c:${t.color}" href="#${t.id}" title="${esc(`${t.title} · ${t.status}`)}">${t.id}</a>`;
const muted = (s) => `<span class="muted">${s}</span>`;
const navLink = (href, label, text, color) =>
  `<a href="#${href}" data-search="${esc(`${label} ${text}`.toLowerCase())}">${label ? `<b style="color:${color}">${esc(label)}</b>` : ''}${esc(text)}</a>`;
const navGroup = (head, links) => `<div class="nav-group"><div class="nav-head">${esc(head)}<span>${links.length}</span></div>${links.join('')}</div>`;

const rows = [...adrs.map((a) => ({ a, fs: features.filter((f) => f.spec?.adr === a.num) })),
  { a: null, fs: features.filter((f) => !adrColor.has(f.spec?.adr)) }].filter((r) => r.a || r.fs.length);
const overview = rows.map(({ a, fs }) => {
  const ts = fs.flatMap((f) => f.tickets);
  const crit = ts.reduce((n, t) => n + t.done, 0), tot = ts.reduce((n, t) => n + t.total, 0);
  return `<tr style="--c:${a ? adrColor.get(a.num) : '#495057'}">
<td>${a ? `<a class="adr" href="#adr-${a.num}">ADR ${a.num}</a><div>${esc(a.title)}</div>` : muted('No ADR')}</td>
<td>${a ? pill(a.status, a.implied ? 'No status line in the ADR; it describes code that is in use' : '') + (a.implied ? '<sup title="No status line in the ADR">*</sup>' : '') : ''}</td>
<td>${fs.filter((f) => f.spec).map((f) => `<a href="#spec-${f.slug}">${esc(f.spec.title)}</a><br>${pill(f.spec.status)}`).join('<br>') || muted('No spec')}</td>
<td>${ts.map(chip).join('') || muted('No tickets')}</td>
<td>${ts.filter(isDone).length}/${ts.length} tickets<br>${muted(`${crit}/${tot} criteria`)}</td></tr>`;
}).join('');

const steps = [...new Set(tickets.map((t) => step(t)))].sort((a, b) => a - b);
const board = steps.map((s) => {
  const ts = tickets.filter((t) => step(t) === s);
  return `<div class="wave"><div class="wave-head">Step ${s}<span>${ts.length} ticket${ts.length > 1 ? 's' : ''}${ts.length > 1 ? ' · parallel' : ''}</span></div>${ts.map((t) =>
    `<a class="card ${cls(isDone(t) ? 'done' : t.status)}" href="#${t.id}" style="--c:${t.color}"><div class="card-top"><span class="id">${t.id}</span><span class="ac">${t.done}/${t.total}</span></div><div class="card-title">${esc(t.title)}</div><div class="card-st">${esc(isDone(t) ? 'done' : t.status)}</div></a>`).join('')}</div>`;
}).join('');

const ticketArticle = (t) => `<article id="${t.id}" style="--c:${t.color}">
<header><span class="id">${t.id}</span>${pill(isDone(t) ? 'done' : t.status)}${t.adr ? `<a class="pill" href="#adr-${t.adr}">ADR ${t.adr}</a>` : ''}<a class="pill" href="#spec-${t.slug}">${esc(t.slug)}</a><span class="pill">Step ${step(t)}</span>${canStart(t) ? '<span class="pill now">Can start now</span>' : ''}</header>
<h2>${esc(t.title)}</h2>
<dl class="meta"><div><dt>Blocked by</dt><dd>${t.blockers.length ? t.blockers.map((b) => (byId.has(b) ? chip(byId.get(b)) : esc(b))).join('') : muted('None, can start now')}${t.blockedExtra ? `<div class="muted">${inline(t.blockedExtra)}</div>` : ''}</dd></div>
<div><dt>Blocks</dt><dd>${blocks.get(t.id)?.map(chip).join('') || muted('Nothing')}</dd></div>
<div><dt>Acceptance</dt><dd>${t.done} of ${t.total} done</dd></div></dl>
${t.statusNote ? `<div class="callout"><strong>${esc(t.status)}</strong> ${inline(t.statusNote)}</div>` : ''}
<div class="prose">${md(t.body)}</div><footer>${esc(t.file)}</footer></article>`;

const ready = tickets.filter(canStart);
const open = tickets.filter((t) => !isDone(t));
const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(project)} · ADRs, Specs &amp; Tickets</title><style>
:root{--bg:#f6f7f9;--panel:#fff;--ink:#16181d;--muted:#6a7280;--line:#e4e7ec;--accent:#3b5bdb}
*{box-sizing:border-box}html{scroll-behavior:smooth;scroll-padding-top:72px}
body{margin:0;background:var(--bg);color:var(--ink);font:14.5px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI","Hiragino Sans","Noto Sans JP",sans-serif;-webkit-font-smoothing:antialiased}
a{color:var(--accent);text-decoration:none}a:hover{text-decoration:underline}
code{font:12.5px/1.4 "SF Mono",Menlo,Consolas,monospace;background:#f1f3f5;border:1px solid #e9ecef;border-radius:4px;padding:1px 5px;white-space:break-spaces}
.s-ready-for-agent,.s-accepted{--st:#2b8a3e}.s-needs-human,.s-proposed,.s-needs-triage,.s-needs-info{--st:#d9480f}.s-done{--st:#1971c2}.s-superseded,.s-draft,.s-unknown,.s-wontfix{--st:#868e96}
.topbar{position:sticky;top:0;z-index:5;height:56px;display:flex;align-items:center;gap:16px;padding:0 24px;background:rgba(255,255,255,.92);backdrop-filter:blur(8px);border-bottom:1px solid var(--line)}
.logo{width:28px;height:28px;border-radius:7px;background:linear-gradient(135deg,#0b7285,#7048e8);color:#fff;display:grid;place-items:center;font-weight:700;font-size:13px}
.topbar h1{font-size:15px;margin:0;font-weight:650}.topbar .sub{color:var(--muted);font-size:13px}.topbar .spacer{flex:1}.topbar .gen{color:var(--muted);font-size:12px}
.layout{display:grid;grid-template-columns:290px 1fr;min-height:calc(100vh - 56px)}
nav{position:sticky;top:56px;height:calc(100vh - 56px);overflow:auto;padding:16px 12px 40px;border-right:1px solid var(--line);background:var(--panel)}
nav input{width:100%;padding:8px 10px;border:1px solid var(--line);border-radius:8px;font:inherit;font-size:13px;margin-bottom:8px;outline:none}
nav input:focus{border-color:var(--accent);box-shadow:0 0 0 3px rgba(59,91,219,.12)}
.nav-group{margin-top:14px}.nav-head{display:flex;justify-content:space-between;font-size:11px;font-weight:650;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);padding:0 8px 4px}
.nav-head span{background:#f1f3f5;border-radius:10px;padding:0 7px;letter-spacing:0}
nav a{display:flex;gap:8px;padding:5px 8px;border-radius:6px;color:var(--ink);font-size:13px;line-height:1.4}
nav a:hover{background:#f1f3f5;text-decoration:none}nav a.active{background:#edf2ff;color:var(--accent)}nav a b{flex:none;font:600 11px/1.9 "SF Mono",Menlo,monospace}
main{padding:28px 40px 120px;max-width:1120px;width:100%}
.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:28px}
.stat{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:14px 16px}
.stat .n{font-size:24px;font-weight:650;line-height:1.2}.stat .l{color:var(--muted);font-size:12.5px}.stat .n small{font-size:13px;font-weight:500;color:var(--muted)}
section>h2.sec{font-size:13px;font-weight:650;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);margin:36px 0 12px}
table{width:100%;border-collapse:collapse;background:var(--panel);border:1px solid var(--line);border-radius:10px;overflow:hidden;font-size:13.5px}
th,td{text-align:left;vertical-align:top;padding:9px 12px;border-bottom:1px solid var(--line)}th{font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:var(--muted);background:#fafbfc}
table.overview td:first-child{border-left:4px solid var(--c)}a.adr{font:600 12px "SF Mono",Menlo,monospace;color:var(--c)}
.board{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px}
.wave{background:#eef0f3;border-radius:10px;padding:8px;min-width:0}
.wave-head{font-weight:650;font-size:13px;margin:0 2px 8px;display:flex;flex-direction:column}.wave-head span{font-weight:400;color:var(--muted);font-size:11.5px}
.card{display:block;background:var(--panel);border:1px solid var(--line);border-left:3px solid var(--st,#adb5bd);border-radius:8px;padding:9px 10px;margin-bottom:8px;color:var(--ink);box-shadow:0 1px 1px rgba(16,24,40,.04)}
.card:hover{border-color:#c5cbd3;border-left-color:var(--st,#adb5bd);text-decoration:none;box-shadow:0 2px 6px rgba(16,24,40,.08)}
.card-top{display:flex;justify-content:space-between;align-items:center;margin-bottom:3px}.card-title{font-size:12px;line-height:1.4;overflow-wrap:anywhere}
.card-st{font-size:10.5px;color:var(--st);margin-top:4px;font-weight:600}.ac{font-size:11px;color:var(--muted)}
.id{font:600 11.5px/1 "SF Mono",Menlo,monospace;padding:4px 6px;border-radius:5px;color:#fff;background:var(--c)}
.chip{display:inline-flex;align-items:center;font:600 11.5px/1 "SF Mono",Menlo,monospace;padding:4px 7px;border-radius:5px;margin:0 4px 4px 0;border:1px solid var(--c);color:var(--c);background:#fff}
.chip::before{content:"";width:7px;height:7px;border-radius:50%;margin-right:5px;background:var(--st,#adb5bd)}.chip:hover{text-decoration:none;filter:brightness(.94)}
.legend{display:flex;flex-wrap:wrap;gap:16px;color:var(--muted);font-size:12.5px;margin:-4px 0 12px}.legend i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px;vertical-align:-1px}
article{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:20px 26px 14px;margin:0 0 16px;box-shadow:0 1px 2px rgba(16,24,40,.04)}
article header{display:flex;flex-wrap:wrap;gap:6px;align-items:center}article h2{font-size:19px;line-height:1.35;margin:10px 0 12px;font-weight:650}
.pill{font-size:11.5px;padding:2px 9px;border-radius:20px;background:#f1f3f5;color:#495057;border:1px solid #e9ecef}a.pill:hover{text-decoration:none;border-color:#c5cbd3}
.pill.st{background:#fff;color:var(--st);border-color:var(--st);font-weight:600}.pill.now{background:#ebfbee;color:#2b8a3e;border-color:#b2f2bb}
dl.meta{display:grid;grid-template-columns:1fr 1fr 150px;margin:0;border:1px solid var(--line);border-radius:8px;overflow:hidden}
dl.meta div{padding:9px 12px;border-right:1px solid var(--line)}dl.meta div:last-child{border-right:0}dl.meta dd .muted{display:block;margin-top:4px;font-size:12px}
dt{font-size:11px;font-weight:650;letter-spacing:.05em;text-transform:uppercase;color:var(--muted);margin-bottom:4px}dd{margin:0}
.muted{color:var(--muted);font-size:13px}
.callout{margin:14px 0 0;padding:10px 14px;border-radius:8px;background:#fff4e6;border:1px solid #ffd8a8;font-size:13.5px}
li.check{display:flex;gap:10px;align-items:flex-start;list-style:none;padding:6px 0;border-bottom:1px dashed var(--line)}li.check:last-child{border-bottom:0}
.box{flex:none;width:16px;height:16px;margin-top:3px;border:1.5px solid #adb5bd;border-radius:4px;background:#fff}li.done .box{background:#2b8a3e;border-color:#2b8a3e}
article footer{margin-top:14px;padding-top:10px;border-top:1px solid var(--line);font:11.5px "SF Mono",Menlo,monospace;color:var(--muted)}
.prose p{margin:8px 0}.prose h2,.prose h3{font-size:15px;margin:22px 0 6px}.prose h4,.prose h5{font-size:13.5px;margin:16px 0 4px}
.prose ul,.prose ol{padding-left:22px;margin:6px 0}.prose li{margin:3px 0}.prose ul:has(>li.check){padding-left:0}.prose table{margin:10px 0;font-size:12.5px}
@media (max-width:900px){.layout{grid-template-columns:1fr}nav{display:none}main{padding:20px}.stats{grid-template-columns:1fr 1fr}dl.meta{grid-template-columns:1fr}}
@media print{.topbar,nav{display:none}.layout{display:block}main{padding:0;max-width:none}article{break-inside:avoid;box-shadow:none}}
</style></head><body>
<div class="topbar"><div class="logo">${esc(project.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase())}</div><div><h1>${esc(project)}</h1><div class="sub">ADRs, specs &amp; tickets</div></div>
<div class="spacer"></div><div class="gen">Generated ${new Date().toISOString().slice(0, 10)} · local snapshot · <code>node scripts/dashboard.mjs</code></div></div>
<div class="layout"><nav><input id="q" placeholder="Filter tickets and docs…" autocomplete="off">
${features.filter((f) => f.tickets.length).map((f) => navGroup(f.slug, f.tickets.map((t) => navLink(t.id, t.id, t.title, t.color)))).join('')}
${navGroup('Specs', features.filter((f) => f.spec).map((f) => navLink(`spec-${f.slug}`, '', f.spec.title)))}
${navGroup('Decisions (ADR)', adrs.map((a) => navLink(`adr-${a.num}`, a.num, a.title, adrColor.get(a.num))))}
${glossary ? navGroup('Glossary', [navLink('glossary', '', project)]) : ''}
</nav><main>
<div class="stats">
<div class="stat"><div class="n">${adrs.length} <small>${adrs.filter((a) => a.status === 'proposed').length} proposed</small></div><div class="l">Decisions (ADR)</div></div>
<div class="stat"><div class="n">${features.filter((f) => f.spec).length}</div><div class="l">Specs</div></div>
<div class="stat"><div class="n">${open.length} <small>/ ${tickets.length} · ${open.filter((t) => t.status === 'needs-human').length} need a human</small></div><div class="l">Open tickets</div></div>
<div class="stat"><div class="n">${ready.map(chip).join('') || muted('none')}</div><div class="l">Ready to start now</div></div>
</div>
<section><h2 class="sec">ADR → Spec → Tickets</h2>
<div class="legend"><span><i style="background:#2b8a3e"></i>ready-for-agent / accepted</span><span><i style="background:#d9480f"></i>needs-human / proposed</span><span><i style="background:#1971c2"></i>done</span><span>* no status line in the ADR; counted as accepted because the code follows it</span></div>
<table class="overview"><thead><tr><th>Decision</th><th>Status</th><th>Spec</th><th>Tickets</th><th>Progress</th></tr></thead><tbody>${overview}</tbody></table></section>
<section><h2 class="sec">Roadmap</h2>
<div class="legend"><span>Each step starts once the tickets it depends on are done. Card colour = ADR, left edge = status. ${tickets.reduce((n, t) => n + t.total, 0)} acceptance criteria in total.</span></div>
<div class="board">${board}</div></section>
<section><h2 class="sec">Tickets</h2>${tickets.map(ticketArticle).join('')}</section>
<section><h2 class="sec">Specs</h2>${features.filter((f) => f.spec).map((f) => `<article id="spec-${f.slug}" style="--c:${adrColor.get(f.spec.adr) ?? '#495057'}">
<header>${pill(f.spec.status)}${f.spec.adr ? `<a class="pill" href="#adr-${f.spec.adr}">ADR ${f.spec.adr}</a>` : ''}<span class="pill">${f.tickets.length} tickets</span></header>
<h2>${esc(f.spec.title)}</h2><div>${f.tickets.map(chip).join('')}</div><div class="prose">${md(f.spec.body)}</div><footer>${esc(f.spec.file)}</footer></article>`).join('')}</section>
<section><h2 class="sec">Decisions (ADR)</h2>${adrs.map((a) => `<article id="adr-${a.num}" style="--c:${adrColor.get(a.num)}">
<header><span class="id">ADR ${a.num}</span>${pill(a.status)}${a.implied ? muted('no status line') : ''}${features.filter((f) => f.spec?.adr === a.num).map((f) => `<a class="pill" href="#spec-${f.slug}">spec: ${esc(f.slug)}</a>`).join('')}</header>
<h2>${esc(a.title)}</h2><div class="prose">${md(a.body)}</div><footer>${esc(a.file)}</footer></article>`).join('')}</section>
${glossary ? `<section><h2 class="sec">Glossary</h2><article id="glossary"><div class="prose">${md(glossary.replace(/^#\s+.+\n/, ''))}</div><footer>GLOSSARY.md</footer></article></section>` : ''}
</main></div><script>
const q=document.getElementById('q');q.addEventListener('input',()=>{const v=q.value.toLowerCase();
document.querySelectorAll('nav a[data-search]').forEach(a=>a.style.display=a.dataset.search.includes(v)?'':'none')});
const links=[...document.querySelectorAll('nav a[href^="#"]')];const map=new Map(links.map(a=>[a.getAttribute('href').slice(1),a]));
const obs=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){links.forEach(l=>l.classList.remove('active'));map.get(e.target.id)?.classList.add('active')}}),{rootMargin:'-80px 0px -70% 0px'});
document.querySelectorAll('article[id]').forEach(el=>obs.observe(el));
</script></body></html>`;

writeFileSync(OUT, html);
console.log(`Wrote ${OUT}: ${adrs.length} ADRs, ${features.filter((f) => f.spec).length} specs, ${tickets.length} tickets (${ready.length} ready now)`);
