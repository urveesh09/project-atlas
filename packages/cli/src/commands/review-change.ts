import { open, realpath } from 'node:fs/promises';
import path from 'node:path';
import { openArtifactDirectory } from '@atlas/artifact/node';
import { ARCHITECTURE_LIMITS } from '@atlas/schema';
import { changeReviewMarkdown, parseArchitecturePolicy, reviewChange, QualityImportError } from '@atlas/graph';
import { EXIT, UsageError, type CommandContext } from '../context.js';
import { readReport } from './findings.js';

/** A `…/blob/<commit>/` address. It becomes part of Markdown links, so nothing in it may end one. */
export function parseLinkBase(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new UsageError('--link-base must be an https address ending in "/".');
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || !url.pathname.endsWith('/') || /[()\s<>]/.test(url.href))
    throw new UsageError('--link-base must be an https address ending in "/", without credentials, a query or parentheses.');
  return url.href;
}

export async function reviewChangeCommand(ctx: CommandContext, args: {
  artifact: string;
  out: string;
  base?: string;
  commit?: string;
  policy?: string;
  failOnNew: boolean;
  linkBase?: string;
}): Promise<number> {
  const linkBase = args.linkBase === undefined ? null : parseLinkBase(args.linkBase);
  try {
    if (ctx.io.signal.aborted) return EXIT.cancelled;
    const at = (value: string) => path.resolve(ctx.io.cwd, value);
    const artifactDir = await realpath(at(args.artifact));
    const requested = at(args.out);
    const output = path.join(await realpath(path.dirname(requested)), path.basename(requested));
    const relative = path.relative(artifactDir, output);
    if (relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative)))
      throw new UsageError('--out must be outside the ATLAS artifact directory.');
    const policy = args.policy === undefined ? null : parseArchitecturePolicy(await readReport(at(args.policy), ARCHITECTURE_LIMITS.policyBytes));

    const opened = await openArtifactDirectory(artifactDir);
    if (!opened.ok) throw new QualityImportError('ATLAS artifact did not validate.');
    const { artifact } = opened;
    const { frames, selectedCommit, analysisId } = artifact.manifest;
    const headAt = frames.findIndex((frame) => frame.commit.oid === (args.commit ?? selectedCommit.oid));
    if (headAt < 0) throw new UsageError('--commit is not a snapshot of this artifact. Use a full commit ID.');
    if (headAt === 0) throw new UsageError('This artifact has no snapshot before that commit. Analyze with --history-commits 2 --snapshots 2, in a clone that includes the parent commit. Commits more than 90 days apart cannot share an analysis.');
    const baseAt = args.base === undefined ? headAt - 1 : frames.findIndex((frame) => frame.commit.oid === args.base);
    if (baseAt < 0 || baseAt >= headAt) throw new UsageError('--base is not an earlier snapshot of this artifact. Use a full commit ID.');

    const base = await artifact.frame(baseAt, ctx.io.signal);
    const head = await artifact.frame(headAt, ctx.io.signal);
    if (!base.ok || !head.ok) throw new QualityImportError('The compared snapshots did not validate.');
    const review = reviewChange(analysisId, base.graph, head.graph, policy);
    if (ctx.io.signal.aborted) return EXIT.cancelled;
    const handle = await open(output, 'wx', 0o600);
    try {
      await handle.writeFile(changeReviewMarkdown(review, linkBase), 'utf8');
    } finally {
      await handle.close();
    }

    const blocked = args.failOnNew && review.blocking;
    if (ctx.json) {
      ctx.print(JSON.stringify({
        ok: true,
        base: review.baseCommit,
        commit: review.headCommit,
        changedFiles: review.files.changed,
        importers: review.importers,
        reachedFrom: review.reachedFrom,
        untested: review.untested,
        newCycles: review.cycles.total,
        newUnresolvedImports: review.unresolvedImports.total,
        newParseErrors: review.parseErrors.total,
        newPackageLinks: review.packageLinks.total,
        newThirdPartyPackages: review.thirdParty.total,
        newRuleBreaks: review.ruleBreaks?.total ?? null,
        gaps: review.gaps,
        unmatchedSelector: review.unmatchedSelector,
        blocked,
      }));
    } else {
      ctx.print(`Change review: ${review.files.changed} changed files; ${review.importers} files outside the change import them directly, ${review.reachedFrom} in all.`);
      ctx.print(`New: ${review.cycles.total} import cycles, ${review.unresolvedImports.total} unresolved local imports, ${review.packageLinks.total} package dependencies, ${review.thirdParty.total} third-party packages${review.ruleBreaks ? `, ${review.ruleBreaks.total} rule breaks` : ''}.`);
      ctx.print('Static imports only: this shows what can be affected, not what is broken.');
      if (blocked) ctx.print('--fail-on new: the change adds an import cycle or breaks a rule.');
    }
    if (blocked) return EXIT.policyBlocked;
    const { gaps } = review;
    return gaps.omittedFiles || gaps.parseFailedFiles || gaps.unresolvedImports || review.unmatchedSelector ? EXIT.partial : EXIT.ok;
  } catch (error) {
    if (error instanceof UsageError) throw error;
    if (ctx.io.signal.aborted) return EXIT.cancelled;
    const message = error instanceof QualityImportError ? error.message : 'Change review failed. Check the artifact, the policy and that the output file is new; existing files were not replaced.';
    if (ctx.json) ctx.print(JSON.stringify({ ok: false, code: 'CHANGE_REVIEW_FAILED', message }));
    else ctx.note(message);
    return EXIT.failure;
  }
}
