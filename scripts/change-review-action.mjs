#!/usr/bin/env node
/**
 * The two steps of the GitHub Action in action.yml (ADR-113).
 *
 * `review` analyzes the checked-out merge commit against its first parent, the base branch.
 * It reads committed Git objects only and gets no token. `comment` posts the finished
 * report and is the only step that gets one. No step runs anything from the repository.
 */
import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CLI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../packages/cli/bin/atlas.js');
const DEFAULT_POLICY = 'atlas.architecture.json';
export const MARKER = '<!-- atlas-change-review -->';

/** An expected problem: shown as one line, without a stack. */
export class ActionError extends Error {}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...options });
  if (result.error) throw result.error;
  return result;
}

/** The base branch and the result, from the commit GitHub checked out. */
export function changeCommits(workspace, eventName) {
  const git = (...args) => run('git', ['-C', workspace, ...args]);
  const head = git('rev-parse', '--verify', 'HEAD^{commit}');
  if (head.status !== 0) throw new ActionError('No Git checkout found. Add actions/checkout with fetch-depth: 3 before this action.');
  const parents = git('rev-list', '--parents', '-n', '1', 'HEAD').stdout.trim().split(' ').slice(1);
  // On a pull request GitHub checks out a merge of the branch into its base, so the first
  // parent is the base. The branch's own last commit would show only part of the change.
  if (eventName.startsWith('pull_request') && parents.length !== 2)
    throw new ActionError('The checkout is not the pull request\'s merge commit. Use actions/checkout with fetch-depth: 3 and without a ref.');
  const base = parents[0];
  if (!base || git('cat-file', '-e', `${base}^{commit}`).status !== 0)
    throw new ActionError('The base commit is not in the checkout. Use actions/checkout with fetch-depth: 3.');
  return { base, head: head.stdout.trim() };
}

/**
 * The rules come from the base branch, so a pull request cannot loosen the rules it is
 * checked against. `cat-file` returns the committed bytes without filters or drivers.
 */
export function basePolicy(workspace, commits, requested) {
  const file = requested || DEFAULT_POLICY;
  const read = (commit) => run('git', ['-C', workspace, 'cat-file', 'blob', `${commit}:${file}`]);
  const base = read(commits.base);
  if (base.status === 0) return { text: base.stdout, note: '' };
  if (read(commits.head).status === 0) return { text: null, note: `The rules in \`${file}\` are new here. They apply once they are on the base branch.` };
  if (requested) throw new ActionError(`The policy file ${JSON.stringify(file)} is not committed. Use a path from the repository root.`);
  return { text: null, note: '' };
}

export function review(env, cli = CLI) {
  const workspace = path.resolve(env.GITHUB_WORKSPACE ?? '.');
  if (env.ATLAS_FAIL_ON !== 'none' && env.ATLAS_FAIL_ON !== 'new') throw new ActionError('fail-on accepts none or new.');
  const commits = changeCommits(workspace, env.GITHUB_EVENT_NAME ?? '');
  const policy = basePolicy(workspace, commits, env.ATLAS_POLICY ?? '');
  const work = mkdtempSync(path.join(env.RUNNER_TEMP ?? '.', 'atlas-change-'));
  const report = path.join(work, 'review.md');
  const atlas = (name, args, accepted) => {
    const result = run(process.execPath, [cli, ...args], { cwd: work });
    if (!accepted.includes(result.status)) throw new ActionError(`${name} failed (exit ${result.status}).\n${result.stderr.trim()}\n${result.stdout.trim().split('\n').at(-1)}`);
    return result;
  };

  atlas('Analysis', ['analyze', workspace, '--ref', commits.head, '--history-commits', '2', '--snapshots', '2', '--out', 'artifact', '--json'], [0, 2]);
  const args = ['review-change', 'artifact', '--base', commits.base, '--commit', commits.head, '--out', report, '--json'];
  if (policy.text !== null) {
    writeFileSync(path.join(work, 'policy.json'), policy.text);
    args.push('--policy', 'policy.json');
  }
  if (env.ATLAS_FAIL_ON === 'new') args.push('--fail-on', 'new');
  if (env.GITHUB_SERVER_URL && env.GITHUB_REPOSITORY) args.push('--link-base', `${env.GITHUB_SERVER_URL}/${env.GITHUB_REPOSITORY}/blob/${commits.head}/`);
  const summary = JSON.parse(atlas('Change review', args, [0, 2, 3]).stdout);

  const text = readFileSync(report, 'utf8') + (policy.note ? `\n${policy.note}\n` : '');
  writeFileSync(report, text);
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, text);
  if (env.GITHUB_OUTPUT)
    appendFileSync(env.GITHUB_OUTPUT, [
      `report=${report}`, `blocked=${summary.blocked}`, `changed-files=${summary.changedFiles}`, `importers=${summary.importers}`, `reached-from=${summary.reachedFrom}`,
      `new-cycles=${summary.newCycles}`, `new-rule-breaks=${summary.newRuleBreaks ?? 0}`, '',
    ].join('\n'));
  return { summary, text };
}

/** Create the pull request's review comment, or update the one from an earlier run. */
export async function comment(env, fetcher = fetch) {
  // The workflow passes the number, so no file content reaches the address of a request.
  const number = env.ATLAS_PULL_REQUEST ?? '';
  if (!/^[1-9][0-9]*$/.test(number)) return 'not-a-pull-request';
  const issues = `${env.GITHUB_API_URL}/repos/${env.GITHUB_REPOSITORY}/issues`;
  const call = async (method, url, body) => {
    const response = await fetcher(url, {
      method,
      headers: { accept: 'application/vnd.github+json', authorization: `Bearer ${env.GITHUB_TOKEN}`, 'x-github-api-version': '2022-11-28' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    // Pull requests from forks get a read-only token; the job summary still has the report.
    if (response.status === 403 || response.status === 404) return null;
    if (!response.ok) throw new ActionError(`GitHub answered ${response.status} to ${method} ${new URL(url).pathname}.`);
    return response.json();
  };

  const body = `${MARKER}\n${readFileSync(env.ATLAS_REPORT, 'utf8')}`;
  let earlier;
  for (let page = 1; page <= 10 && !earlier; page++) {
    const comments = await call('GET', `${issues}/${number}/comments?per_page=100&page=${page}`);
    if (comments === null) return 'not-permitted';
    // Anyone can paste the marker, and the token may edit any comment: only update a bot's.
    earlier = comments.find((c) => c.user?.type === 'Bot' && c.body?.startsWith(MARKER));
    if (comments.length < 100) break;
  }
  const saved = earlier
    ? await call('PATCH', `${issues}/comments/${earlier.id}`, { body })
    : await call('POST', `${issues}/${number}/comments`, { body });
  if (saved === null) return 'not-permitted';
  return earlier ? 'updated' : 'created';
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv[2] === 'review') {
      const { summary } = review(process.env);
      console.log(JSON.stringify(summary));
    } else if (process.argv[2] === 'comment') {
      const outcome = await comment(process.env);
      console.log(outcome === 'not-permitted'
        ? '::notice::ATLAS could not comment on this pull request. The report is in the job summary. To allow comments, give the job "pull-requests: write"; pull requests from forks never get it.'
        : `Comment: ${outcome}`);
    } else throw new ActionError('Usage: change-review-action.mjs review|comment');
  } catch (error) {
    if (!(error instanceof ActionError)) throw error;
    // One workflow command per line: escape as GitHub documents, so no text can add another.
    console.log(`::error::${error.message.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A')}`);
    process.exitCode = 1;
  }
}
