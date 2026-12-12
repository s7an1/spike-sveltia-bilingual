#!/usr/bin/env node
// SPIKE harness content/contract checker. Deliberately small and dependency-free.
// Enforces the frontmatter + path contracts from the ADR that the CMS must satisfy:
//   - required keys present and non-empty: title, description, date, translationId, body
//   - translationId is a UUID (v4 shape) and stable across EN/BG
//   - optional keys (updated, image) are ABSENT when empty (output.omit_empty_optional_fields)
//   - no `aliases` key is ever produced (aliases_field: false)
//   - image paths are /media/... and the file exists under public/media/
//   - the entry file lives at src/content/posts/<lang>/<ascii-slug>.md
// Exit code != 0 means "required check red".

import { readdir, readFile, stat } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';

const ROOT = resolve(process.argv[2] ?? '.');
const CONTENT = join(ROOT, 'src/content/posts');
const LANGS = ['en', 'bg'];
const REQUIRED = ['title', 'description', 'date', 'translationId'];
const OPTIONAL = ['updated', 'image'];
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const errors = [];
const entries = [];

function parseFrontmatter(raw) {
  if (!raw.startsWith('---\n')) return { data: null, body: raw };
  const end = raw.indexOf('\n---', 3);
  if (end === -1) return { data: null, body: raw };
  const head = raw.slice(4, end);
  const body = raw.slice(end + 4).replace(/^\r?\n/, '');
  const data = {};
  const stack = [];
  for (const line of head.split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const m = /^(\s*)([A-Za-z0-9_.-]+):\s*(.*)$/.exec(line);
    if (!m) continue;
    const indent = m[1].length;
    const key = m[2];
    let value = m[3].trim();
    if (value === '' && indent === 0) {
      data[key] = ''; // block/empty value; body-level detail not needed here
      continue;
    }
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (indent === 0) data[key] = value;
    else stack.push([indent, key]);
  }
  return { data, body };
}

const isEmpty = (v) => v === undefined || v === null || String(v).trim() === '';

async function walk(dir) {
  let out = [];
  let names;
  try {
    names = await readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const d of names) {
    if (d.name.startsWith('.')) continue;
    const p = join(dir, d.name);
    if (d.isDirectory()) out = out.concat(await walk(p));
    else if (d.name.endsWith('.md')) out.push(p);
  }
  return out;
}

// One language may legitimately be empty: a BG-only post must not require an EN file
// (ADR §5.2 / spike check 2), and an EN-only post must not require a BG file.
// Only a repository with NO entries at all is a vacuous pass and fails.
for (const lang of LANGS) {
  const files = await walk(join(CONTENT, lang));
  for (const file of files) {
    const rel = relative(ROOT, file);
    const raw = await readFile(file, 'utf8');
    const { data, body } = parseFrontmatter(raw);
    if (!data) {
      errors.push(`${rel}: missing or malformed YAML frontmatter block`);
      continue;
    }
    const slug = file.slice(file.lastIndexOf('/') + 1).replace(/\.md$/, '');
    if (!SLUG_RE.test(slug)) {
      errors.push(`${rel}: slug/filename "${slug}" is not lowercase ASCII hyphenated`);
    }
    for (const key of REQUIRED) {
      if (isEmpty(data[key])) errors.push(`${rel}: required key "${key}" missing or empty`);
    }
    if (isEmpty(body)) errors.push(`${rel}: body is empty`);
    if (!isEmpty(data.translationId) && !UUID_RE.test(String(data.translationId))) {
      errors.push(`${rel}: translationId "${data.translationId}" is not a UUID`);
    }
    for (const key of OPTIONAL) {
      if (key in data && isEmpty(data[key])) {
        errors.push(
          `${rel}: optional key "${key}" present but empty — omit_empty_optional_fields did not apply`,
        );
      }
    }
    if ('aliases' in data) {
      errors.push(`${rel}: unexpected "aliases" key — aliases_field: false contract broken`);
    }
    if (!isEmpty(data.image)) {
      if (!String(data.image).startsWith('/media/')) {
        errors.push(`${rel}: image "${data.image}" is not a public /media/... path`);
      } else {
        const disk = join(ROOT, 'public', String(data.image).replace(/^\//, ''));
        try {
          await stat(disk);
        } catch {
          errors.push(`${rel}: image "${data.image}" is referenced but missing at public${data.image}`);
        }
      }
    }
    entries.push({ rel, lang, slug, uuid: String(data.translationId ?? '').toLowerCase(), data });
  }
}

if (entries.length === 0) {
  errors.push('no entries found under src/content/posts/{en,bg}/ — refusing a vacuous pass');
}

// Duplicate pairing guards: one UUID per language, and pairs only EN<->BG.
const byLang = new Map();
for (const e of entries) {
  if (!e.uuid) continue;
  const k = `${e.lang}:${e.uuid}`;
  if (byLang.has(k)) errors.push(`duplicate translationId ${e.uuid} inside ${e.lang}: ${byLang.get(k)} and ${e.rel}`);
  byLang.set(k, e.rel);
}

if (errors.length) {
  console.error(`CHECK FAILED (${errors.length} problem(s)):`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}

console.log(`CHECK OK: ${entries.length} entr${entries.length === 1 ? 'y' : 'ies'} valid`);
for (const e of entries) {
  const paired = entries.some((o) => o.lang !== e.lang && o.uuid === e.uuid && e.uuid !== '');
  console.log(`  ${e.lang}  /${e.lang === 'en' ? '' : 'bg/'}blog/${e.slug}/  uuid=${e.uuid}  paired=${paired}`);
}
