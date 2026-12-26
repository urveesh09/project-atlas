import { compareAscii, compareUtf8, perimeterName, type ArchitecturePolicy, type FileNode, type GraphSnapshot } from '@atlas/schema';
import { reviewArchitecture } from './architecture.js';
import { comparedDependencyEvidence, compareFrames, type ComparedEdge } from './compare.js';
import { GraphIndex, POLICIES } from './graph-index.js';
import { codeSpan, linkedPath } from './markdown.js';
import { findStaticCycles, type StaticCycle } from './scc.js';

/**
 * What one change can affect, for a reviewer (ADR-113). Compares two validated frames of
 * one artifact, the base and the result, and keeps only what a diff does not show: who
 * depends on the changed files, and which cycles, package links, third-party packages,
 * unresolved imports and rule breaks are new. Everything is a static observation.
 */
export const CHANGE_REVIEW_LIMITS = Object.freeze({ files: 10, rows: 5, cyclePath: 8, closingImports: 50 });

/** A position in the result frame. */
export interface ReviewLocation {
  path: string;
  line: number | null;
}

/** Bounded rows with the true total, so omissions are always countable. */
export interface ReviewRows<T> {
  total: number;
  rows: T[];
}

export interface ReviewedFile {
  path: string;
  added: boolean;
  /** Files outside the change that import this one directly. */
  importers: number;
  /** Files outside the change that reach this one through any number of imports. */
  reachedFrom: number;
  /** Highest cyclomatic complexity of one callable; null when unknown or absent. */
  complexityBefore: number | null;
  complexityAfter: number | null;
  /** A test file imports it directly or indirectly; null when the repository has no test files. */
  tested: boolean | null;
}

export interface ReviewedCycle {
  /** Files in the largest base cycle it overlaps, or null for a cycle that was not there. */
  sizeBefore: number | null;
  size: number;
  /** A closed path, first file repeated at the end; empty when no bounded path is known. */
  path: string[];
  /** The import added by this change that closes `path`, when one does. */
  closedBy: { from: ReviewLocation; to: string } | null;
}

export interface ChangeReview {
  baseCommit: string;
  headCommit: string;
  files: { changed: number; added: number; deleted: number; renamed: number };
  /** Analyzed code files in the result, outside the change. */
  otherCodeFiles: number;
  /** Files outside the change that import a changed file directly, and that reach one at all. */
  importers: number;
  reachedFrom: number;
  reviewed: ReviewRows<ReviewedFile>;
  untested: number;
  cycles: ReviewRows<ReviewedCycle>;
  cyclesGone: number;
  unresolvedImports: ReviewRows<{ at: ReviewLocation; specifier: string }>;
  parseErrors: ReviewRows<ReviewLocation>;
  packageLinks: ReviewRows<{ from: string; to: string; at: ReviewLocation; target: string }>;
  thirdParty: ReviewRows<{ name: string; at: ReviewLocation }>;
  /** Newly observed breaks of the declared rules; null when no policy was given. */
  ruleBreaks: ReviewRows<{ ruleId: string; at: ReviewLocation; target: string }> | null;
  /** A selector of the policy matches no file, so its rule could not find anything. */
  unmatchedSelector: boolean;
  /** Evidence the result frame lacks. */
  gaps: { parseFailedFiles: number; omittedFiles: number; unresolvedImports: number };
  /** The change adds a cycle or breaks a rule the caller asked to enforce. */
  blocking: boolean;
}

const isFile = (index: GraphIndex, id: string): FileNode | null => {
  const node = index.nodes.get(id);
  return node?.kind === 'file' ? node : null;
};

/** Files reached from `starts` over the fan-in/fan-out policy, without the starts. */
function closure(index: GraphIndex, starts: Iterable<string>, direction: 'incoming' | 'outgoing'): Set<string> {
  const seen = new Set(starts);
  const initial = seen.size;
  const queue = [...seen];
  for (let at = 0; at < queue.length; at++)
    for (const next of index.fileNeighbors(queue[at]!, direction)) if (!seen.has(next)) {
      seen.add(next);
      queue.push(next);
    }
  // A Set iterates in insertion order, so the starts are the first `initial` entries.
  return new Set([...seen].slice(initial));
}

function bounded<T, R>(items: readonly T[], limit: number, make: (item: T) => R): ReviewRows<R> {
  return { total: items.length, rows: items.slice(0, limit).map(make) };
}

/** Shortest path from `start` to `goal` inside one component, both ends included. */
function pathWithin(index: GraphIndex, members: ReadonlySet<string>, start: string, goal: string): string[] | null {
  const from = new Map<string, string | null>([[start, null]]);
  const queue = [start];
  for (let at = 0; at < queue.length; at++) {
    const id = queue[at]!;
    if (id === goal) {
      const path: string[] = [];
      for (let hop: string | null = id; hop !== null; hop = from.get(hop)!) path.unshift(hop);
      return path;
    }
    for (const next of index.fileNeighbors(id, 'outgoing', POLICIES.cycle)) if (members.has(next) && !from.has(next)) {
      from.set(next, id);
      queue.push(next);
    }
  }
  return null;
}

export function reviewChange(analysisId: string, base: GraphSnapshot, head: GraphSnapshot, policy: ArchitecturePolicy | null = null): ChangeReview {
  const comparison = compareFrames(base, head);
  const before = new GraphIndex(base);
  const after = new GraphIndex(head);
  const { rows: ROWS, files: FILES } = CHANGE_REVIEW_LIMITS;

  const locate = (edge: ComparedEdge): ReviewLocation => ({
    path: edge.sourcePath,
    line: comparedDependencyEvidence(after, edge)?.locations[0]?.range.startLine ?? null,
  });

  // Every file the change touches, as nodes of the result.
  const changedPaths = new Set([...comparison.added, ...comparison.modified, ...comparison.roleChanged].map((f) => f.path));
  for (const rename of comparison.renamed) changedPaths.add(rename.toPath);
  const changed = [...changedPaths].map((path) => after.filesByPath.get(path)!);
  const changedIds = new Set(changed.map((file) => file.id));
  const outside = (ids: Iterable<string>) => [...ids].filter((id) => !changedIds.has(id));

  const direct = new Set(changed.flatMap((file) => outside(after.fileNeighbors(file.id, 'incoming'))));
  const reaching = closure(after, changedIds, 'incoming');

  const code = [...after.filesByPath.values()].filter((file) => file.language !== null);
  const tests = code.filter((file) => file.role === 'test').map((file) => file.id);
  const underTest = closure(after, tests, 'outgoing');
  const added = new Set(comparison.added.map((file) => file.path));
  const beforeByLineage = new Map([...before.filesByPath.values()].flatMap((file) => file.lineageId ? [[file.lineageId, file] as const] : []));

  const candidates = changed
    .filter((file) => file.language !== null && (file.role === 'source' || file.role === 'declaration'))
    .map((file) => {
      const old = file.lineageId ? beforeByLineage.get(file.lineageId) : undefined;
      return {
        file,
        importers: outside(after.fileNeighbors(file.id, 'incoming')).length,
        complexityBefore: (old && before.metrics.get(old.id)?.maxCyclomatic) ?? null,
        complexityAfter: after.metrics.get(file.id)?.maxCyclomatic ?? null,
        // A declaration file has no behaviour a test could exercise.
        tested: tests.length === 0 || file.role !== 'source' ? null : underTest.has(file.id),
      };
    });
  const growth = (c: (typeof candidates)[number]) => (c.complexityAfter ?? 0) - (c.complexityBefore ?? 0);
  candidates.sort((a, b) => b.importers - a.importers || growth(b) - growth(a) || compareUtf8(a.file.path, b.file.path));

  // Cycles match by lineage. One that lost files is progress, not a new problem.
  const lineage = (index: GraphIndex, id: string) => isFile(index, id)?.lineageId ?? id;
  const lineages = (index: GraphIndex, cycle: StaticCycle) => new Set(cycle.members.map((id) => lineage(index, id)));
  const oldCycles = findStaticCycles(base).map((cycle) => lineages(before, cycle));
  const newCycles = findStaticCycles(head).map((cycle) => ({ cycle, ids: lineages(after, cycle) }));
  const addedByLineage = comparison.edgesAdded.filter((edge) => (POLICIES.cycle as readonly string[]).includes(edge.kind));
  const cycles = newCycles.flatMap(({ cycle, ids }) => {
    const overlapping = oldCycles.filter((old) => [...ids].some((id) => old.has(id)));
    if (overlapping.some((old) => [...ids].every((id) => old.has(id)))) return [];
    return [{ cycle, ids, sizeBefore: overlapping.length ? Math.max(...overlapping.map((old) => old.size)) : null }];
  });
  const cycleRow = ({ cycle, ids, sizeBefore }: (typeof cycles)[number]): ReviewedCycle => {
    const members = new Set(cycle.members);
    const byLineage = new Map(cycle.members.map((id) => [lineage(after, id), id]));
    let closing: { edge: ComparedEdge; path: string[] } | null = null;
    // Each added import costs one search, so a huge tangle looks at the first few only.
    for (const edge of addedByLineage.filter((e) => ids.has(e.sourceLineageId) && ids.has(e.target)).slice(0, CHANGE_REVIEW_LIMITS.closingImports)) {
      const back = pathWithin(after, members, byLineage.get(edge.target)!, byLineage.get(edge.sourceLineageId)!);
      if (back && (!closing || back.length < closing.path.length)) closing = { edge, path: back };
    }
    // The path starts at the file with the new import, so the closing edge is its first step.
    const closed = closing ? [closing.path.at(-1)!, ...closing.path] : cycle.witness[0] === cycle.witness.at(-1) ? cycle.witness : [];
    return {
      sizeBefore,
      size: cycle.members.length,
      path: closed.map((id) => after.pathOf(id)),
      closedBy: closing ? { from: locate(closing.edge), to: closing.edge.targetLabel } : null,
    };
  };
  cycles.sort((a, b) => a.cycle.members.length - b.cycle.members.length || compareUtf8(after.pathOf(a.cycle.members[0]!), after.pathOf(b.cycle.members[0]!)));

  // Findings carry a fingerprint made for matching across frames (plan §7.1).
  const newFindings = (ruleId: string) => {
    const known = new Set(base.diagnostics.filter((d) => d.ruleId === ruleId).map((d) => d.fingerprint));
    return head.diagnostics
      .filter((d) => d.ruleId === ruleId && !known.has(d.fingerprint))
      .map((d) => ({ at: { path: after.pathOf(d.subjectIds[0]!), line: d.range?.startLine ?? null }, specifier: String(d.parameters['specifier'] ?? '') }))
      .sort((a, b) => compareUtf8(a.at.path, b.at.path) || (a.at.line ?? 0) - (b.at.line ?? 0));
  };

  // Package links and third-party packages: new when nothing outside tests had them before.
  const links = (index: GraphIndex) => {
    const packages = new Set<string>();
    const external = new Set<string>();
    for (const edge of index.snapshot.edges) {
      const source = isFile(index, edge.sourceId);
      if (!source || source.role === 'test' || !(POLICIES.all as readonly string[]).includes(edge.kind)) continue;
      const target = index.nodes.get(edge.targetId)!;
      if (target.kind === 'external-package') external.add(perimeterName(target));
      if (target.kind !== 'file') continue;
      const from = index.packageOf(source.id);
      const to = index.packageOf(target.id);
      if (from && to && from.path !== to.path) packages.add(`${from.path}\0${to.path}`);
    }
    return { packages, external };
  };
  const known = links(before);
  const packageLinks = new Map<string, { from: string; to: string; edge: ComparedEdge }>();
  const thirdParty = new Map<string, ComparedEdge>();
  for (const edge of comparison.edgesAdded) {
    const source = after.filesByPath.get(edge.sourcePath)!;
    if (source.role === 'test') continue;
    if (/^(?:npm|pypi):/.test(edge.target)) {
      if (!known.external.has(edge.target) && !thirdParty.has(edge.target)) thirdParty.set(edge.target, edge);
      continue;
    }
    const target = after.filesByPath.get(edge.targetLabel);
    const from = after.packageOf(source.id);
    const to = target && after.packageOf(target.id);
    if (!from || !to || from.path === to.path) continue;
    const key = `${from.path}\0${to.path}`;
    if (!known.packages.has(key) && !packageLinks.has(key)) packageLinks.set(key, { from: from.path, to: to.path, edge });
  }

  // Dependency rules only: this review judges cycles itself, so a shrinking one never blocks.
  const dependencyRules = policy?.rules.filter((rule) => rule.kind === 'forbidden-dependency') ?? [];
  const architecture = policy && dependencyRules.length ? reviewArchitecture(analysisId, head, { ...policy, rules: dependencyRules }, base) : null;
  const breaks = (architecture?.rows ?? [])
    .flatMap((row) => row.kind === 'forbidden-dependency' && row.state === 'newly-observed' ? [row] : [])
    .sort((a, b) => compareUtf8(a.ruleId, b.ruleId) || compareUtf8(a.edge.from.path, b.edge.from.path) || compareUtf8(a.edge.to.path, b.edge.to.path) || compareAscii(a.edge.kind, b.edge.kind));
  const breakCount = architecture?.rules.reduce((sum, rule) => sum + (rule.newlyObserved ?? 0), 0) ?? 0;
  const enforcesCycles = policy === null || policy.rules.some((rule) => rule.kind === 'cycle');

  return {
    baseCommit: base.commitOid,
    headCommit: head.commitOid,
    files: { changed: changed.length + comparison.deleted.length, added: comparison.added.length, deleted: comparison.deleted.length, renamed: comparison.renamed.length },
    otherCodeFiles: code.filter((file) => !changedIds.has(file.id)).length,
    importers: direct.size,
    reachedFrom: reaching.size,
    reviewed: bounded(candidates, FILES, (c) => ({
      path: c.file.path,
      added: added.has(c.file.path),
      importers: c.importers,
      reachedFrom: outside(closure(after, [c.file.id], 'incoming')).length,
      complexityBefore: c.complexityBefore,
      complexityAfter: c.complexityAfter,
      tested: c.tested,
    })),
    untested: candidates.filter((c) => c.tested === false).length,
    cycles: bounded(cycles, ROWS, cycleRow),
    cyclesGone: oldCycles.filter((old) => !newCycles.some(({ ids }) => [...ids].some((id) => old.has(id)))).length,
    unresolvedImports: bounded(newFindings('ATLAS_LOCAL_IMPORT_UNRESOLVED'), ROWS, (f) => f),
    parseErrors: bounded(newFindings('ATLAS_PARSE_ERROR'), ROWS, (f) => f.at),
    packageLinks: bounded([...packageLinks.values()], ROWS, ({ from, to, edge }) => ({ from, to, at: locate(edge), target: edge.targetLabel })),
    thirdParty: bounded([...thirdParty], ROWS, ([target, edge]) => ({ name: target.slice(target.indexOf(':') + 1), at: locate(edge) })),
    ruleBreaks: policy === null ? null : {
      total: breakCount,
      rows: breaks.slice(0, ROWS).map((row) => ({
        ruleId: row.ruleId,
        at: { path: row.edge.from.path, line: row.edge.locations[0]?.range.startLine ?? null },
        target: row.edge.to.path,
      })),
    },
    unmatchedSelector: architecture?.reasons.includes('unmatched-selector') ?? false,
    gaps: { parseFailedFiles: head.coverage.parseFailedFiles, omittedFiles: head.coverage.omittedFiles, unresolvedImports: head.coverage.unresolved },
    blocking: breakCount > 0 || (enforcesCycles && cycles.length > 0),
  };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

/** GitHub refuses comments over 65,536 characters; long paths make links the largest part. */
const COMMENT_CHARS = 60_000;

/** The review as a pull request comment. `linkBase` is a `…/blob/<commit>/` address. */
export function changeReviewMarkdown(review: ChangeReview, linkBase: string | null = null): string {
  const text = render(review, linkBase);
  return linkBase !== null && text.length > COMMENT_CHARS ? render(review, null) : text;
}

function render(review: ChangeReview, linkBase: string | null): string {
  const at = (where: ReviewLocation) => linkedPath(where.path, where.line, linkBase);
  const packageName = (path: string) => path === '' ? 'the root package' : codeSpan(path);
  const notes: string[] = [];
  const note = <T>(list: ReviewRows<T> | null, one: string, many: string, row: (item: T) => string) => {
    if (!list || list.total === 0) return;
    notes.push(`- **${list.total === 1 ? one : `${list.total.toLocaleString('en-US')} ${many}`}**`, ...list.rows.map((item) => `  - ${row(item)}`));
    if (list.total > list.rows.length) notes.push(`  - and ${(list.total - list.rows.length).toLocaleString('en-US')} more`);
  };

  note(review.ruleBreaks, 'Architecture rule broken', 'architecture rule breaks', (b) => `${codeSpan(b.ruleId)}: ${at(b.at)} imports ${codeSpan(b.target)}`);
  note(review.cycles, 'New or larger import cycle', 'new or larger import cycles', (c) => {
    const size = c.sizeBefore === null ? `New, ${plural(c.size, 'file')}` : `Grew from ${c.sizeBefore} to ${plural(c.size, 'file')}`;
    const { cyclePath } = CHANGE_REVIEW_LIMITS;
    const steps = c.path.length <= cyclePath ? c.path.map(codeSpan) : [...c.path.slice(0, cyclePath - 2).map(codeSpan), `${c.path.length - cyclePath + 1} more`, codeSpan(c.path.at(-1)!)];
    const closed = c.closedBy ? ` This change closes it: ${at(c.closedBy.from)} now imports ${codeSpan(c.closedBy.to)}.` : '';
    return `${size}${steps.length ? `: ${steps.join(' → ')}.` : '.'}${closed}`;
  });
  note(review.unresolvedImports, 'Local import that no longer matches a committed file', 'local imports that no longer match a committed file', (i) => `${at(i.at)} imports ${codeSpan(i.specifier)}`);
  note(review.parseErrors, 'File that no longer parses', 'files that no longer parse', at);
  note(review.packageLinks, 'New dependency between packages', 'new dependencies between packages', (l) => `${packageName(l.from)} now imports ${packageName(l.to)}: ${at(l.at)} → ${codeSpan(l.target)}`);
  note(review.thirdParty, 'New third-party package', 'new third-party packages', (p) => `${codeSpan(p.name)}, imported by ${at(p.at)}`);

  const lines = ['### ATLAS change review', ''];
  if (review.files.changed === 0) lines.push('No analyzed file differs between the two commits.', '');
  else {
    lines.push(
      review.reachedFrom === 0
        ? '**No file outside this change imports anything it touches.**'
        : `**${plural(review.importers, 'file')} outside this change ${review.importers === 1 ? 'imports' : 'import'} something it touches.** Following imports further, ${review.reachedFrom.toLocaleString('en-US')} of ${plural(review.otherCodeFiles, 'other code file')} can be affected.`,
      '',
    );
    if (review.untested > 0) lines.push(`${plural(review.untested, 'changed source file')} ${review.untested === 1 ? 'is' : 'are'} not imported by any test file, directly or indirectly.`, '');
    lines.push('#### New in this change', '');
    lines.push(...(notes.length ? notes : [`No new import cycles, unresolved local imports, package dependencies or third-party packages${review.ruleBreaks ? ', and no new rule breaks' : ''}.`]), '');
    if (review.cyclesGone > 0) lines.push(`${plural(review.cyclesGone, 'import cycle')} from the base ${review.cyclesGone === 1 ? 'is' : 'are'} gone.`, '');
  }

  const { rows, total } = review.reviewed;
  if (rows.length) {
    const tested = rows.some((file) => file.tested !== null);
    lines.push('#### Changed files, most imported first', '',
      `| File | Imported by | Reached from | Highest complexity |${tested ? ' Imported by a test |' : ''}`,
      `|---|---:|---:|---:|${tested ? '---|' : ''}`);
    for (const file of rows) {
      const { complexityBefore: from, complexityAfter: to } = file;
      const complexity = to === null ? '–' : file.added || from === null || from === to ? `${to}` : `${from} → ${to}`;
      const test = file.tested === null ? '–' : file.tested ? 'yes' : 'no';
      lines.push(`| ${linkedPath(file.path, null, linkBase)}${file.added ? ' (new)' : ''} | ${file.importers} | ${file.reachedFrom} | ${complexity} |${tested ? ` ${test} |` : ''}`);
    }
    lines.push('');
    if (total > rows.length) lines.push(`${plural(total - rows.length, 'more changed source file')} not listed.`, '');
    lines.push('*Imported by* and *Reached from* count files outside this change.', '');
  }

  const { gaps } = review;
  const missing = [
    gaps.unresolvedImports ? `${plural(gaps.unresolvedImports, 'import')} could not be resolved` : '',
    gaps.parseFailedFiles ? `${plural(gaps.parseFailedFiles, 'file')} did not parse` : '',
    gaps.omittedFiles ? `${plural(gaps.omittedFiles, 'file')} ${gaps.omittedFiles === 1 ? 'was' : 'were'} over the analysis limits` : '',
    review.unmatchedSelector ? 'a rule in the policy matches no files' : '',
  ].filter(Boolean);
  lines.push(`<sub>Compared ${codeSpan(review.baseCommit.slice(0, 12))} with ${codeSpan(review.headCommit.slice(0, 12))}. Static imports only: this shows what can be affected, not what is broken.${missing.length ? ` Not covered: ${missing.join('; ')}.` : ''}</sub>`, '');
  return lines.join('\n');
}
