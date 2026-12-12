#!/usr/bin/env node
// SPIKE harness "build": the deliberately simple required check.
// 1. Runs scripts/check-content.mjs (contract validation) — non-zero exit = red check.
// 2. Emits two plain HTML preview destinations per entry:
//      dist/blog/<slug>/index.html        (EN)
//      dist/bg/blog/<slug>/index.html     (BG)
// 3. Copies public/ (media, admin, _redirects) into dist/ so the Pages preview is self-contained.

import { spawnSync } from 'node:child_process';
import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPTS = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(process.argv[2] ?? '.');
const DIST = join(ROOT, 'dist');
const LANGS = [
  { lang: 'en', prefix: 'blog' },
  { lang: 'bg', prefix: 'bg/blog' },
];

const check = spawnSync(process.execPath, [join(SCRIPTS, 'check-content.mjs'), ROOT], {
  stdio: 'inherit',
});
if (check.status !== 0) {
  console.error('BUILD FAILED: content check returned non-zero (required check would be red)');
  process.exit(check.status || 1);
}

function summarize(raw) {
  const head = raw.startsWith('---\n') ? raw.slice(4, raw.indexOf('\n---', 3)) : '';
  const get = (k) => {
    const m = new RegExp(`^${k}:\\s*(.+)$`, 'm').exec(head);
    if (!m) return '';
    return m[1].trim().replace(/^["']|["']$/g, '');
  };
  return { title: get('title'), description: get('description'), image: get('image'), uuid: get('translationId') };
}

await mkdir(DIST, { recursive: true });
if (existsSync(join(ROOT, 'public'))) {
  await cp(join(ROOT, 'public'), DIST, { recursive: true });
}

const pages = [];
for (const { lang, prefix } of LANGS) {
  const dir = join(ROOT, 'src/content/posts', lang);
  if (!existsSync(dir)) continue;
  for (const name of await readdir(dir)) {
    if (!name.endsWith('.md')) continue;
    const raw = await readFile(join(dir, name), 'utf8');
    const meta = summarize(raw);
    const slug = name.replace(/\.md$/, '');
    const out = join(DIST, prefix, slug);
    await mkdir(out, { recursive: true });
    const body = raw.slice(raw.indexOf('\n---', 3) + 4).trim();
    await writeFile(
      join(out, 'index.html'),
      `<!doctype html>
<html lang="${lang}">
<head><meta charset="utf-8"><meta name="robots" content="noindex,nofollow">
<title>${meta.title}</title></head>
<body>
<p>SPIKE preview · lang=${lang} · path=/${prefix}/${slug}/</p>
<h1>${meta.title}</h1>
<p>${meta.description}</p>
${meta.image ? `<img src="${meta.image}" alt="" width="480">` : ''}
<pre>${body.replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[c])}</pre>
<p>translationId: ${meta.uuid}</p>
</body></html>
`,
    );
    pages.push(`/${prefix}/${slug}/`);
  }
}

await writeFile(
  join(DIST, 'index.html'),
  `<!doctype html><html><head><meta charset="utf-8"><title>spike</title></head><body>
<h1>Spike harness</h1><ul>${pages.map((p) => `<li><a href="${p}">${p}</a></li>`).join('')}</ul>
</body></html>
`,
);

console.log(`BUILD OK: ${pages.length} page(s)`);
for (const p of pages) console.log(`  ${p}`);
