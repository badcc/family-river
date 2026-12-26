// What a family folder must satisfy. read.js checks the contents; this checks the files themselves.
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { NEEDED, OPTIONAL, read } from './src/read.js';

const MAX_MB = 50, SKIP = new Set(['.git', '.github', '.request', 'node_modules', '.DS_Store']);
const EVIDENCE = /^evidence\/[\p{L}\p{N}][^/\\]*\.(jpe?g|png|gif|webp|pdf|txt|md|mp3|m4a|wav|mp4|mov)$/iu;
const RULES = new Set(['AGENTS.md', 'CLAUDE.md', 'FORMAT.md', 'README.md', 'LICENSE.md']);

/* The files a request may add or change: the family's documents and evidence. Not the instructions, not the workflow. */
export const isDocument = path => !RULES.has(path) && (/^[\p{L}\p{N}][^/\\]*\.md$/u.test(path) || [...NEEDED, ...OPTIONAL].includes(path) || EVIDENCE.test(path));

export function readFamily(folder) {
  const files = {};
  for (const name of [...NEEDED, ...OPTIONAL]) if (existsSync(join(folder, name))) files[name] = readFileSync(join(folder, name), 'utf8');
  return files;
}

/* When those files last changed, or nothing if the folder isn't kept in git. */
export function lastChange(folder) {
  try { return execFileSync('git', ['-C', folder, 'log', '-1', '--format=%cI', '--', ...NEEDED, ...OPTIONAL], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || undefined; } catch { return undefined; }
}

/* Every evidence file that the family's files mention, as written in their links. */
export const evidenceIn = files => new Set(Object.values(files).flatMap(t => [...t.matchAll(/\]\((evidence\/(?:[^\s()]|\([^\s()]*\))+)\)/g)].map(m => { try { return decodeURI(m[1]); } catch { return m[1]; } })));

export function check(folder, { changesOnly = false } = {}) {
  const errors = [], paths = [];
  (function walk(dir) {
    for (const name of readdirSync(join(folder, dir))) {
      if (SKIP.has(name)) continue;
      const path = dir ? `${dir}/${name}` : name, info = lstatSync(join(folder, path));
      if (info.isDirectory()) walk(path);
      else if (!info.isFile()) errors.push(`${path} is a link to another file. Put the file itself here`);
      else { paths.push(path); if (info.size > MAX_MB * 2 ** 20) errors.push(`${path} is larger than ${MAX_MB} MB`); }
    }
  })('');
  if (errors.length) return { errors, warnings: [] };          // don't read through a link

  const files = readFamily(folder), result = read(files);
  for (const path of evidenceIn(files)) if (!paths.includes(path)) errors.push(`${path} is linked but is not there`);
  if (changesOnly) {
    const git = (...args) => execFileSync('git', ['-C', folder, ...args], { encoding: 'utf8' }).split('\0').filter(Boolean);
    for (const path of new Set([...git('diff', '--name-only', '--no-renames', '-z', 'HEAD'), ...git('ls-files', '--others', '-z')])) {
      if (!path.startsWith('.request/') && !isDocument(path)) errors.push(`${path} is not one of the family's documents, so a request can't change it`);
    }
  }
  return { errors: [...errors, ...result.errors], warnings: result.warnings, data: result.data };
}
