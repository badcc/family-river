// What a family's workflow on GitHub runs around the AI. gather comes first, and writes the request into .request/. Then an AI,
// any AI, does what .request/README.md says. pack takes its changes as a patch to a second machine, where finish checks and
// saves them. The AI never holds a key that can change the repository.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { check } from './check.mjs';
import { api, clean, git, GITHUB, quiet, readMessage } from './github.mjs';

const { GITHUB_REPOSITORY: repo, GITHUB_RUN_ID, ISSUE, ASK_RESULT } = process.env, n = +ISSUE, here = '.', box = '.request', reply = join(box, 'reply.md'), patch = join(box, 'change.patch');
const say = body => api(`${repo}/issues/${n}/comments`, { body });
const log = GITHUB_RUN_ID ? ` ([log](${GITHUB}/${repo}/actions/runs/${GITHUB_RUN_ID}))` : '';

const TASK = `# A request from the family

Someone in the family wrote what is under "The conversation" below. Do what the last messages ask, and follow AGENTS.md.

- If they asked a question, answer it. Not every request needs a change.
- If they gave you a fact, a story or a correction, add it, and credit them by name. Look for records that support it.
- If they want something researched, search well before you say that nothing was found.
- You can't ask them anything while you work. Do what is clear, and end your reply with one question if you need to.
- Files they sent are in \`.request/files/\`. Open each one. To keep one as evidence, copy it with \`cp\` into \`evidence/\` under a good name, and link it. If they mention a file that isn't there, ask them to add it on the website.
- Change only the family's documents and \`evidence/\`. A change to AGENTS.md, CLAUDE.md, FORMAT.md, README.md or \`.github/\` is refused, and everything else you did is lost with it.
- Run \`family-river check .\` and fix what it says, until it ends with "all fine".

Last of all, write your reply to \`.request/reply.md\`. Without that file, nothing you did is saved. It goes to the person who asked, who may never have seen a file or a table. In a few plain sentences, say what you changed or found, how sure it is, and what you couldn't find. No file names and no technical words.

# The conversation
`;

export async function gather() {
  const issue = await api(`${repo}/issues/${n}`), comments = [];
  for (let page = 1, more; page === 1 || more.length === 100; page++) comments.push(...more = await api(`${repo}/issues/${n}/comments?per_page=100&page=${page}`));
  const messages = [issue, ...comments].map(readMessage);
  mkdirSync(join(box, 'files'), { recursive: true });
  for (const branch of new Set([issue, ...comments].flatMap(m => (m.body || '').match(/\buploads\/\d{4}-\d\d-\d\d-[0-9a-f]{8}\b/g) || []))) {
    await git(here, 'fetch', '--quiet', '--depth', '1', 'origin', branch);
    execFileSync('tar', ['-x', '-C', join(box, 'files')], { input: execFileSync('git', ['archive', 'FETCH_HEAD'], { maxBuffer: 2 ** 31 }) });
  }
  writeFileSync(join(box, 'README.md'), `${TASK}\n${messages.map(m => `## ${m.who || 'You, earlier'}, ${m.when.slice(0, 10)}${m.about ? `, about ${m.about}` : ''}\n\n${m.text}${m.files.length ? `\n\nSent with it: ${m.files.join(', ')}` : ''}`).join('\n\n')}\n`);
}

export async function pack() {
  await git(here, 'add', '--all', '--', '.', `:!${box}`);
  writeFileSync(patch, execFileSync('git', ['diff', '--cached', '--binary', '--no-renames', 'HEAD'], { maxBuffer: 2 ** 31 }));
}

/* Makes a change on top of the newest version, checks it and pushes it. If someone else was faster, it starts again. */
async function save(change, message, changesOnly) {
  for (let turn = 1; ; turn++) {
    await git(here, 'fetch', '--quiet', 'origin', 'main'); await git(here, 'reset', '--quiet', '--hard', 'FETCH_HEAD');
    try { await change(); } catch (e) { console.error(e.message); await git(here, 'reset', '--quiet', '--hard'); return { clash: true }; }
    const { errors } = check(here, { changesOnly }); if (errors.length) return { errors };
    await git(here, '-c', 'user.name=github-actions[bot]', '-c', 'user.email=41898282+github-actions[bot]@users.noreply.github.com', 'commit', '--quiet', '-m', message);
    try { await git(here, 'push', '--quiet', 'origin', 'HEAD:refs/heads/main'); return { commit: await git(here, 'rev-parse', 'HEAD') }; }
    catch (e) { if (turn === 5) throw e; }
  }
}
const CLASH = 'Someone else changed the same lines at the same time, so nothing was saved. Write here again and I will redo it.';

export async function finish() {
  if (ASK_RESULT !== 'success' || !existsSync(reply)) return say(`I couldn't finish this, and nothing was changed. It may have needed more work than one request allows. Write here again to have another try, or ask for a smaller part of it.${log}`);
  const text = quiet(clean(readFileSync(reply, 'utf8').trim())).slice(0, 20_000);
  if (!existsSync(patch) || !readFileSync(patch).length) return say(text);
  const { title } = await api(`${repo}/issues/${n}`);
  const { commit, errors, clash } = await save(() => git(here, 'apply', '--index', '--3way', patch), `${title}\n\nRequest: #${n}`, true);
  if (clash) return say(CLASH);
  if (errors) return say(`I made a change, but it didn't pass the checks, so it wasn't saved. Write here again to have another try.${log}\n\n${errors.slice(0, 10).map(e => `- ${quiet(e)}`).join('\n')}`);
  await say(`${text}\n\nChanged in ${commit}.`);
  await api(`${repo}/issues/${n}`, { state: 'closed' }, 'PATCH');
}

/* Takes back what this request changed, since the last time it was taken back */
export async function undo() {
  const change = async () => {
    const past = (await git(here, 'log', '--format=%H%x09%(trailers:key=Request,valueonly,separator=%x2C)%x09%(trailers:key=Undoes,valueonly,separator=%x2C)')).split('\n').map(l => l.split('\t'));
    const end = past.findIndex(([, , undoes]) => undoes === `#${n}`), commits = past.slice(0, end < 0 ? undefined : end).filter(([, request]) => request === `#${n}`).map(([hash]) => hash);
    if (!commits.length) { nothing = true; throw Error('nothing to undo'); }
    await git(here, 'revert', '--no-commit', ...commits);
  };
  let nothing = false; const { title } = await api(`${repo}/issues/${n}`);
  const { commit, errors, clash } = await save(change, `Undo: ${title}\n\nUndoes: #${n}`, false);
  if (nothing) return say('This request has no change to undo.');
  if (clash || errors) return say('Something newer builds on this change, so it can\'t be undone by itself. Write here what should be different, and I will change it.');
  await say(`This is undone. It is still in the history, so it can come back.\n\nUndone in ${commit}.`);
}
