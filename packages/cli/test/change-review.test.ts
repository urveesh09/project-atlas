import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { run } from '@atlas/cli';
import { changeReviewMarkdown, type ChangeReview } from '@atlas/graph';
import { createGitFixture, runGit, type GitFixture } from '@atlas/test-fixtures';
import { codeSpan, linkedPath } from '../../graph/src/markdown.js';
// @ts-expect-error Action tooling is plain Node ESM outside runtime packages.
import { ActionError, MARKER, basePolicy, changeCommits, comment, review } from '../../../scripts/change-review-action.mjs';

/**
 * A pull request as GitHub checks it out: a two-commit branch merged into a base that has
 * its own history. The expected numbers below were worked out by hand from these files.
 */
const POLICY = {
  format: 'atlas.architecture-policy/1',
  rules: [
    { id: 'ui-stays-apart', kind: 'forbidden-dependency', from: { packages: ['packages/ui'] }, to: { packages: ['packages/core'] }, edgeKinds: ['imports-value'] },
    { id: 'no-cycles', kind: 'cycle' },
  ],
};
const core = (name: string) => `packages/core/src/${name}.ts`;
const imports = (...names: string[]) => names.map((name) => `import { ${name} } from './${name}';\n`).join('');

let work: string;
let repo: GitFixture;
let base: string;
let head: string;

async function atlas(args: string[]) {
  let stdout = '';
  let stderr = '';
  const code = await run(args, { cwd: work, env: { NO_COLOR: '1' }, signal: new AbortController().signal, stdout: { write: (s) => { stdout += s; } }, stderr: { write: (s) => { stderr += s; } } });
  return { code, stdout, stderr };
}

function commit(dir: string, date: string, files: Record<string, string | null>) {
  for (const [file, text] of Object.entries(files)) {
    const full = path.join(dir, file);
    if (text === null) rmSync(full);
    else {
      mkdirSync(path.dirname(full), { recursive: true });
      writeFileSync(full, text);
    }
  }
  runGit(dir, ['add', '-A']);
  runGit(dir, ['commit', '-q', '-m', 'change'], { date });
}

beforeAll(async () => {
  work = mkdtempSync(path.join(tmpdir(), 'atlas-change-review-'));
  repo = createGitFixture([
    { date: '2026-11-01T00:00:00Z', message: 'root', files: { 'README.md': 'fixture\n' } },
    {
      date: '2026-11-02T00:00:00Z', message: 'base', files: {
        'package.json': '{"private":true,"workspaces":["packages/*"]}',
        'atlas.architecture.json': JSON.stringify(POLICY),
        'packages/core/package.json': '{"name":"core"}',
        'packages/ui/package.json': '{"name":"ui","dependencies":{"left-pad":"1.3.0"}}',
        [core('a')]: 'export const a = 1;\n',
        [core('b')]: `${imports('a')}export const b = a;\n`,
        [core('c')]: `${imports('b')}export const c = b;\n`,
        [core('a.test')]: `${imports('b')}b;\n`,
        // A cycle of three that loses z, one that disappears and one that grows by o.
        [core('x')]: `${imports('y')}export const x = () => y;\n`,
        [core('y')]: `${imports('x', 'z')}export const y = () => [x, z];\n`,
        [core('z')]: `${imports('x')}export const z = () => x;\n`,
        [core('p')]: `${imports('q')}export const p = () => q;\n`,
        [core('q')]: `${imports('p')}export const q = () => p;\n`,
        [core('m')]: `${imports('n')}export const m = () => n;\n`,
        [core('n')]: `${imports('m')}export const n = () => m;\n`,
        [core('gone')]: 'export const gone = 1;\n',
        [core('keep')]: `${imports('gone')}export const keep = gone;\n`,
        [core('old')]: 'export const moved = 1;\nexport const second = 2;\nexport const third = 3;\n',
        [core('user')]: `import { moved } from './old';\nexport const user = moved;\n`,
        'packages/ui/src/view.ts': 'export const view = 1;\n',
      },
    },
  ], { parent: work });
  const { dir } = repo;
  runGit(dir, ['checkout', '-q', '-b', 'topic']);
  commit(dir, '2026-11-03T00:00:00Z', {
    [core('a')]: `${imports('c')}export const a = (n: number): number => (n > 0 && n < 9 ? c : 0);\n`,
    [core('z')]: 'export const z = () => 0;\n',
    [core('q')]: 'export const q = () => 0;\n',
  });
  runGit(dir, ['mv', core('old'), core('new')]);
  commit(dir, '2026-11-04T00:00:00Z', {
    [core('n')]: `${imports('m')}${imports('o')}export const n = () => [m, o];\n`,
    [core('o')]: `${imports('m')}export const o = () => m;\n`,
    [core('gone')]: null,
    [core('user')]: `import { moved } from './new';\nexport const user = moved;\n`,
    'packages/ui/src/view.ts': `import pad from 'left-pad';\nimport { z } from '../../core/src/z';\nexport const view = pad(z);\n`,
    // The branch also drops the rules it breaks.
    'atlas.architecture.json': JSON.stringify({ ...POLICY, rules: [POLICY.rules[1]] }),
  });
  runGit(dir, ['checkout', '-q', 'main']);
  runGit(dir, ['merge', '-q', '--no-ff', '-m', 'merge', 'topic'], { date: '2026-11-05T00:00:00Z' });
  [head, base] = [runGit(dir, ['rev-parse', 'HEAD']).trim(), runGit(dir, ['rev-parse', 'HEAD^1']).trim()];
  expect((await atlas(['analyze', dir, '--out', 'artifact', '--history-commits', '2', '--snapshots', '2', '--json'])).code).toBe(0);
  writeFileSync(path.join(work, 'policy.json'), JSON.stringify(POLICY));
}, 120_000);

afterAll(() => {
  repo?.dispose();
  if (work) rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

describe('atlas review-change', () => {
  it('counts the whole pull request, who it can affect and what is new', async () => {
    const result = await atlas(['review-change', 'artifact', '--out', 'full.md', '--policy', 'policy.json', '--fail-on', 'new', '--json']);
    expect(result.code, result.stderr).toBe(3);
    expect(JSON.parse(result.stdout)).toEqual({
      ok: true, base, commit: head,
      // a, z, q, n, o, new, user, view, atlas.architecture.json and the deleted gone.
      changedFiles: 10,
      // b imports a; y imports z; p imports q; m imports n.
      importers: 4,
      // Those four, then c and a.test through b, and x through y.
      reachedFrom: 7,
      // a.test reaches b, a and c only.
      untested: 7,
      // a-b-c is new and m-n grew. x-y-z shrank and p-q is gone.
      newCycles: 2, newUnresolvedImports: 1, newParseErrors: 0, newPackageLinks: 1, newThirdPartyPackages: 1, newRuleBreaks: 1,
      gaps: { parseFailedFiles: 0, omittedFiles: 0, unresolvedImports: 1 }, unmatchedSelector: false, blocked: true,
    });

    const text = readFileSync(path.join(work, 'full.md'), 'utf8');
    for (const line of [
      '**4 files outside this change import something it touches.** Following imports further, 7 of 8 other code files can be affected.',
      '7 changed source files are not imported by any test file, directly or indirectly.',
      '  - `ui-stays-apart`: `packages/ui/src/view.ts:2` imports `packages/core/src/z.ts`',
      `  - New, 3 files: \`${core('a')}\` → \`${core('c')}\` → \`${core('b')}\` → \`${core('a')}\`. This change closes it: \`${core('a')}:1\` now imports \`${core('c')}\`.`,
      `  - Grew from 2 to 3 files: \`${core('n')}\` → \`${core('o')}\` → \`${core('m')}\` → \`${core('n')}\`. This change closes it: \`${core('n')}:2\` now imports \`${core('o')}\`.`,
      `  - \`${core('keep')}:1\` imports \`./gone\``,
      `  - \`packages/ui\` now imports \`packages/core\`: \`packages/ui/src/view.ts:2\` → \`${core('z')}\``,
      '  - `left-pad`, imported by `packages/ui/src/view.ts:1`',
      '1 import cycle from the base is gone.',
      // No callable is complexity 0; then the ternary and the && each add a path. b, c and a.test reach a.
      `| \`${core('a')}\` | 1 | 3 | 0 → 3 | yes |`,
      `| \`${core('o')}\` (new) | 0 | 1 | 1 | no |`,
    ]) expect(text.split('\n')).toContain(line);
    expect(text).not.toContain(`${core('x')}\` →`);
    expect(text).not.toContain('](');
  });

  it('reports without a policy or blocking, and links every position to the analyzed commit', async () => {
    const link = `https://github.com/acme/shop/blob/${head}/`;
    const result = await atlas(['review-change', 'artifact', '--base', base, '--commit', head, '--out', 'links.md', '--link-base', link]);
    // One import does not resolve, so the evidence is incomplete.
    expect(result.code, result.stderr).toBe(2);
    expect(result.stdout).toContain('2 import cycles, 1 unresolved local imports, 1 package dependencies, 1 third-party packages.');
    const text = readFileSync(path.join(work, 'links.md'), 'utf8');
    expect(text).toContain(`[\`${core('keep')}:1\`](${link}${core('keep')}#L1) imports \`./gone\``);
    expect(text).not.toContain('Architecture rule');
  });

  it('never blocks a change that only shrinks a cycle', async () => {
    const small = createGitFixture([
      { date: '2026-11-01T00:00:00Z', message: 'base', files: { 'x.ts': `${imports('y')}export const x = () => y;\n`, 'y.ts': `${imports('x', 'z')}export const y = () => [x, z];\n`, 'z.ts': `${imports('x')}export const z = () => x;\n` } },
      { date: '2026-11-02T00:00:00Z', message: 'untangle', files: { 'z.ts': 'export const z = () => 0;\n' } },
    ], { parent: work });
    try {
      expect((await atlas(['analyze', small.dir, '--out', 'small', '--snapshots', '2', '--json'])).code).toBe(0);
      const result = await atlas(['review-change', 'small', '--out', 'small.md', '--fail-on', 'new', '--json']);
      expect(result.code, result.stdout).toBe(0);
      expect(JSON.parse(result.stdout)).toMatchObject({ newCycles: 0, blocked: false, importers: 1, reachedFrom: 2 });
      expect(readFileSync(path.join(work, 'small.md'), 'utf8')).toContain('No new import cycles, unresolved local imports, package dependencies or third-party packages.');
    } finally {
      small.dispose();
    }
  });

  it('refuses unknown commits, unsafe outputs and links, and never replaces a file', async () => {
    const usage = async (...args: string[]) => {
      const result = await atlas(['review-change', 'artifact', ...args]);
      expect(result.code, result.stderr).toBe(64);
      return result.stderr;
    };
    expect(await usage('--out', 'n.md', '--commit', base)).toContain('no snapshot before that commit');
    expect(await usage('--out', 'n.md', '--base', head)).toContain('--base is not an earlier snapshot');
    expect(await usage('--out', 'n.md', '--commit', 'main')).toContain('--commit is not a snapshot');
    expect(await usage('--out', path.join('artifact', 'n.md'))).toContain('outside');
    for (const link of ['http://github.com/a/b/', 'https://github.com/a/b', 'https://u:p@github.com/a/', 'https://github.com/a/?q=/', 'https://github.com/a)b/', 'nonsense'])
      expect(await usage('--out', 'n.md', '--link-base', link)).toContain('--link-base');
    expect(await usage()).toContain('--out');
    expect(await usage('--out', 'n.md', '--fail-on', 'all')).toContain('--fail-on accepts new');
    expect(existsSync(path.join(work, 'n.md'))).toBe(false);

    writeFileSync(path.join(work, 'mine.md'), 'mine');
    expect((await atlas(['review-change', 'artifact', '--out', 'mine.md'])).code).toBe(1);
    expect(readFileSync(path.join(work, 'mine.md'), 'utf8')).toBe('mine');
  });
});

describe('change review Markdown', () => {
  it('keeps repository names inert and links intact', () => {
    expect(codeSpan('@vue/runtime <b>#1</b>')).toBe('`@vue/runtime <b>#1</b>`');
    expect(codeSpan('a`|b@c')).toBe('“a&#96;&#124;b&#64;c”');
    expect(codeSpan('a\nb\u202ec')).toBe('`a\\u000ab\\u202ec`');
    expect(codeSpan('x'.repeat(5_000)).length).toBe(162);
    expect(linkedPath('a (1)/b#c?.ts', 7, 'https://h/')).toBe('[`a (1)/b#c?.ts:7`](https://h/a%20%281%29/b%23c%3F.ts#L7)');
  });

  it('fits a GitHub comment even when every list is full of the longest paths', () => {
    const at = { path: `${'é/'.repeat(1_300)}f.ts`, line: 123_456 };
    const five = <T>(row: T) => ({ total: 9_999, rows: Array<T>(5).fill(row) });
    const worst: ChangeReview = {
      baseCommit: base, headCommit: head, files: { changed: 9_999, added: 1, deleted: 1, renamed: 1 }, otherCodeFiles: 9_999, importers: 9_999, reachedFrom: 9_999,
      reviewed: { total: 9_999, rows: Array<ChangeReview['reviewed']['rows'][number]>(10).fill({ path: at.path, added: true, importers: 9_999, reachedFrom: 9_999, complexityBefore: 1, complexityAfter: 2, tested: false }) },
      untested: 9_999, cycles: five({ sizeBefore: 5, size: 9_999, path: Array<string>(64).fill(at.path), closedBy: { from: at, to: at.path } }), cyclesGone: 2,
      unresolvedImports: five({ at, specifier: at.path }), parseErrors: five(at), packageLinks: five({ from: at.path, to: '', at, target: at.path }),
      thirdParty: five({ name: 'n'.repeat(214), at }), ruleBreaks: five({ ruleId: 'r'.repeat(64), at, target: at.path }),
      unmatchedSelector: true, gaps: { parseFailedFiles: 1, omittedFiles: 1, unresolvedImports: 1 }, blocking: true,
    };
    const text = changeReviewMarkdown(worst, `https://github.com/${'o'.repeat(39)}/${'r'.repeat(100)}/blob/${head}/`);
    expect(text.length).toBeLessThan(65_536 - MARKER.length - 1);
    expect(text).toContain('9,994 more');
    expect(text).toContain('the root package');
  });
});

describe('the GitHub Action', () => {
  const actionEnv = (workspace: string, extra: Record<string, string> = {}) => {
    const temp = mkdtempSync(path.join(work, 'runner-'));
    return {
      GITHUB_WORKSPACE: workspace, GITHUB_EVENT_NAME: 'pull_request', GITHUB_SERVER_URL: 'https://github.com', GITHUB_REPOSITORY: 'acme/shop',
      GITHUB_STEP_SUMMARY: path.join(temp, 'summary'), GITHUB_OUTPUT: path.join(temp, 'output'), RUNNER_TEMP: temp, ATLAS_POLICY: '', ATLAS_FAIL_ON: 'new', ...extra,
    };
  };

  it('reviews a shallow pull request checkout, with the rules of the base branch', () => {
    // actions/checkout with fetch-depth: 3.
    const clone = path.join(work, 'clone');
    execFileSync('git', ['clone', '-q', '--depth', '3', pathToFileURL(repo.dir).href, clone], { stdio: 'pipe' });
    const env = actionEnv(clone);
    const { summary, text } = review(env);
    // The branch removed the rule it breaks; it still counts.
    expect(summary).toMatchObject({ base, commit: head, changedFiles: 10, newRuleBreaks: 1, blocked: true });
    expect(text).toContain(`(https://github.com/acme/shop/blob/${head}/packages/ui/src/view.ts#L2)`);
    expect(readFileSync(env.GITHUB_STEP_SUMMARY, 'utf8')).toBe(text);
    expect(readFileSync(env.GITHUB_OUTPUT, 'utf8')).toMatch(/^report=.+review\.md\nblocked=true\nchanged-files=10\nimporters=4\nreached-from=7\nnew-cycles=2\nnew-rule-breaks=1\n$/);
  });

  it('refuses a checkout that would review only part of the pull request', () => {
    runGit(repo.dir, ['branch', '-f', 'tip', 'topic']);
    const tip = path.join(work, 'tip');
    execFileSync('git', ['clone', '-q', '--branch', 'tip', repo.dir, tip], { stdio: 'pipe' });
    expect(() => changeCommits(tip, 'pull_request')).toThrow(/not the pull request's merge commit/);
    // A push reviews its commit against the one before it.
    const [last, before] = runGit(tip, ['rev-list', '-n', '2', 'HEAD']).trim().split('\n');
    expect(changeCommits(tip, 'push')).toEqual({ base: before, head: last });
    const shallow = path.join(work, 'shallow');
    execFileSync('git', ['clone', '-q', '--depth', '1', pathToFileURL(repo.dir).href, shallow], { stdio: 'pipe' });
    expect(() => changeCommits(shallow, 'pull_request')).toThrow(ActionError);
    expect(() => changeCommits(work, 'pull_request')).toThrow(/No Git checkout/);
  });

  it('reads the policy from the base, and says when rules are new', () => {
    const commits = { base, head };
    expect(JSON.parse(basePolicy(repo.dir, commits, '').text!)).toEqual(POLICY);
    expect(basePolicy(repo.dir, { base: repo.commits[0]!, head }, '')).toEqual({ text: null, note: expect.stringContaining('apply once they are on the base branch') });
    expect(basePolicy(repo.dir, { base: repo.commits[0]!, head: repo.commits[0]! }, '')).toEqual({ text: null, note: '' });
    expect(() => basePolicy(repo.dir, commits, 'typo.json')).toThrow(/not committed/);
  });

  describe('comment', () => {
    type Call = { method: string; url: string; body?: { body: string } };
    const post = async (event: object, answers: (call: Call) => { status: number; json?: unknown }) => {
      const temp = mkdtempSync(path.join(work, 'comment-'));
      writeFileSync(path.join(temp, 'event.json'), JSON.stringify(event));
      writeFileSync(path.join(temp, 'review.md'), 'report');
      const calls: Call[] = [];
      const outcome = await comment(
        { GITHUB_EVENT_PATH: path.join(temp, 'event.json'), GITHUB_API_URL: 'https://api.test', GITHUB_REPOSITORY: 'acme/shop', GITHUB_TOKEN: 'token', ATLAS_REPORT: path.join(temp, 'review.md') },
        ((url: string, init: { method: string; headers: Record<string, string>; body?: string }) => {
          expect(init.headers['authorization']).toBe('Bearer token');
          const call: Call = { method: init.method, url, ...(init.body ? { body: JSON.parse(init.body) } : {}) };
          calls.push(call);
          const { status, json } = answers(call);
          return Promise.resolve({ status, ok: status < 300, json: () => Promise.resolve(json) });
        }) as unknown as typeof fetch,
      );
      return { outcome, calls };
    };
    const pull = { pull_request: { number: 7 } };
    const human = { id: 1, user: { type: 'User' }, body: `${MARKER} pasted` };

    it('creates one comment and leaves a person\'s copy of the marker alone', async () => {
      const { outcome, calls } = await post(pull, (c) => c.method === 'GET' ? { status: 200, json: [human] } : { status: 201, json: {} });
      expect(outcome).toBe('created');
      expect(calls.at(-1)).toEqual({ method: 'POST', url: 'https://api.test/repos/acme/shop/issues/7/comments', body: { body: `${MARKER}\nreport` } });
    });

    it('updates its own comment, even on a later page', async () => {
      const { outcome, calls } = await post(pull, (c) => c.method !== 'GET' ? { status: 200, json: {} }
        : { status: 200, json: c.url.endsWith('page=1') ? Array(100).fill(human) : [{ id: 42, user: { type: 'Bot' }, body: `${MARKER}\nold` }] });
      expect(outcome).toBe('updated');
      expect(calls.map((c) => c.method)).toEqual(['GET', 'GET', 'PATCH']);
      expect(calls.at(-1)!.url).toBe('https://api.test/repos/acme/shop/issues/comments/42');
    });

    it('accepts a read-only token, skips other events and reports real failures', async () => {
      expect((await post(pull, (c) => c.method === 'GET' ? { status: 200, json: [] } : { status: 403 })).outcome).toBe('not-permitted');
      expect(await post({}, () => ({ status: 500 }))).toEqual({ outcome: 'not-a-pull-request', calls: [] });
      await expect(post(pull, () => ({ status: 500 }))).rejects.toThrow('GitHub answered 500 to GET /repos/acme/shop/issues/7/comments.');
    });
  });
});
