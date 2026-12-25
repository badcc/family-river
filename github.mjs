// GitHub, for the website and for the workflow. The names of the settings are the ones GitHub gives its workflows.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const { GITHUB_TOKEN = '', GITHUB_API_URL = 'https://api.github.com' } = process.env, run = promisify(execFile);
export const GITHUB = process.env.GITHUB_SERVER_URL || 'https://github.com';

/* The token goes to git through the environment, so that it is never written to the disk */
export const gitEnv = { ...process.env, GIT_TERMINAL_PROMPT: '0', ...(GITHUB_TOKEN && { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: `http.${GITHUB}/.extraHeader`,
  GIT_CONFIG_VALUE_0: `Authorization: Basic ${Buffer.from(`x-access-token:${GITHUB_TOKEN}`).toString('base64')}` }) };
export const git = async (folder, ...args) => (await run('git', ['-C', folder, ...args], { env: gitEnv, timeout: 300_000, maxBuffer: 1e8 })).stdout.trim();
export const contains = (folder, commit, newer = 'HEAD') => git(folder, 'merge-base', '--is-ancestor', commit, newer).then(() => true, () => false);

export async function api(path, body, method = body ? 'POST' : 'GET') {
  const r = await fetch(`${GITHUB_API_URL}/repos/${path}`, { method, body: body && JSON.stringify(body), signal: AbortSignal.timeout(20_000),
    headers: { Authorization: `Bearer ${GITHUB_TOKEN}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'family-river' } });
  if (!r.ok) throw Error(`GitHub said ${r.status} to ${path}: ${(await r.text()).slice(0, 300)}`);
  return r.json();
}

/* Messages. One from the website is "**Sue** (signed in as cousins) on the website, about [story 7](link):", then what Sue wrote, then
   the files. Sue is whatever they typed. Who is signed in comes from the login, and decides who may read it. */
const HEAD = /^\*\*(.+?)\*\*(?: \(signed in as (\S+)\))? on the website(?:, about \[(.*?)\]\((.*?)\))?:\n\n/, FILES = /\n\nFiles: (.*)$/, DONE = /\n*(Changed|Undone) in ([0-9a-f]{40})\.\s*$/;
export const quiet = text => text.replace(/@(?=\w)/g, '@\u200b');   // GitHub would write to whoever has that name
export const clean = text => text.replace(/\b(Changed|Undone) in (?=[0-9a-f]{40})/g, '$1: ');   // only the workflow may end a message like that
export function writeMessage({ name, login, about, link, text, files = [] }, repo, branch) {
  return quiet(`**${name}**${login ? ` (signed in as ${login})` : ''} on the website${about ? `, about [${about}](${link})` : ''}:\n\n${text}`)
    + (files.length ? `\n\nFiles: ${files.map(f => `[${f}](${GITHUB}/${repo}/blob/${branch}/${encodeURIComponent(f)})`).join(', ')}` : '');
}
export function readMessage({ user, body, created_at: when }) {   // who is null for the assistant
  const all = (body || '').replace(/\r\n/g, '\n'), bot = user.type === 'Bot', head = !bot && all.match(HEAD), files = head && all.match(FILES), done = bot && all.match(DONE);
  return { who: bot ? null : head?.[1] || user.login, login: head?.[2]?.replaceAll('\u200b', ''), about: head?.[3], when, files: files ? [...files[1].matchAll(/\[(.*?)\]\(/g)].map(m => m[1]) : [],
    text: all.trim() === '/undo' ? 'Please undo this.' : all.replace(head ? HEAD : '', '').replace(head ? FILES : bot ? DONE : '', '').trim(),
    ...(done && { [done[1].toLowerCase()]: done[2] }) };
}
