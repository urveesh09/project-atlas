import { useMemo } from 'react';
import { hotspotFactors } from '@atlas/graph';
import { HISTORY_BOUNDARY_TEXT, codeLabels } from '@atlas/schema';
import { useViewer } from '../app/context';
import { formatNumber, shortOid } from '../app/model';
import { FindingCard } from './Inspector';
import { Meter, Paged, Section, StackBar } from './ui';

/** Repository overview: what was analyzed, what was not, and where to look first. */
export function Overview() {
  const { model, dataset, select } = useViewer();
  const c = model.graph.coverage;
  const labels = useMemo(() => codeLabels(model.graph.nodes), [model]);
  const files = useMemo(
    () =>
      model.graph.metrics
        .map((m) => ({ metric: m, node: model.node(m.nodeId) }))
        .filter((x): x is { metric: typeof x.metric; node: NonNullable<typeof x.node> } => x.node?.kind === 'file'),
    [model],
  );
  const mostComplex = [...files].filter((f) => (f.metric.maxCyclomatic ?? 0) > 0).sort((a, b) => b.metric.maxCyclomatic! - a.metric.maxCyclomatic!).slice(0, 8);
  const mostUsed = [...files].filter((f) => (f.metric.fanIn ?? 0) > 0).sort((a, b) => b.metric.fanIn! - a.metric.fanIn!).slice(0, 8);
  const packages = model.graph.nodes.filter((n) => n.kind === 'package');
  const repoMetrics = model.index.metrics.get(model.index.root.id);
  const status = model.manifest.frames[model.frame]!.analysisStatus;
  const h = model.manifest.coverage.history;
  const mostChanged = [...files].filter((f) => (f.metric.changedCommits ?? 0) > 0).sort((a, b) => b.metric.changedCommits! - a.metric.changedCommits!).slice(0, 8);
  const candidates = files
    .flatMap((f) => {
      const factors = f.node.kind === 'file' ? hotspotFactors(dataset.baseline, f.node, f.metric) : null;
      const score = factors ? (dataset.hotspotAvailable ? factors.score : factors.structureAttention) : null;
      return score === null || score === undefined ? [] : [{ id: f.node.id, path: model.pathOf(f.node.id), value: score }];
    })
    .sort((a, b) => b.value - a.value)
    .slice(0, 8);

  // At most one pointer per question, each naming its evidence in plain words (ADR-109).
  const leads: { key: string; id: string; path: string; kind: string; why: string }[] = [];
  const topCandidate = candidates[0];
  if (topCandidate)
    leads.push({
      key: 'hotspot',
      id: topCandidate.id,
      path: topCandidate.path,
      kind: dataset.hotspotAvailable ? 'Riskiest to change' : 'Needs most attention',
      why: dataset.hotspotAvailable
        ? 'Complex, widely used and often changed compared with the other source files.'
        : 'Complex and widely used compared with the other source files; history was not analyzed.',
    });
  const topUsed = mostUsed.find((f) => f.node.id !== topCandidate?.id);
  if (topUsed)
    leads.push({
      key: 'used',
      id: topUsed.node.id,
      path: model.pathOf(topUsed.node.id),
      kind: 'Most depended on',
      why: `${formatNumber(topUsed.metric.fanIn)} files import it directly, so a change here reaches them all.`,
    });
  const topFinding = model.diagnostics.find((d) => d.subjectIds[0] && !leads.some((l) => l.id === d.subjectIds[0]));
  if (topFinding)
    leads.push({
      key: 'finding',
      id: topFinding.subjectIds[0]!,
      path: model.pathOf(topFinding.subjectIds[0]!),
      kind: model.ruleTitle(topFinding),
      why: `The first of ${formatNumber(model.diagnostics.length)} findings below, each with its rule and evidence.`,
    });

  return (
    <article className="overview" aria-labelledby="overview-title">
      <header className="overview-header">
        <h2 id="overview-title" tabIndex={-1}>
          {model.manifest.repo.displayName}
        </h2>
        <p className="lede">
          {model.isHead ? 'Commit' : `Snapshot ${model.frame + 1} of ${dataset.frames.length}: commit`} <code title={model.commit.oid}>{shortOid(model.commit.oid)}</code> from{' '}
          {model.commit.committerTime.slice(0, 10)}: {formatNumber(repoMetrics?.codeLines)} lines of code in {formatNumber(c.includedFiles)} files.{' '}
          <span className={`status status-${status}`}>{status === 'complete' ? 'complete analysis' : 'partial analysis'}</span>
        </p>
      </header>

      {/* The first screen answers "where should I look?" before the coverage statistics (ADR-109). */}
      {leads.length > 0 && (
        <section className="look-first" aria-labelledby="look-first-title">
          <h3 id="look-first-title" className="section-title">
            Where to look first
          </h3>
          <ol className="look-first-list">
            {leads.map((lead) => (
              <li key={lead.key}>
                <button type="button" className="look-first-item" onClick={() => select(lead.id)}>
                  <span className="look-first-kind">{lead.kind}</span>
                  {/* The file name leads; its folder follows, so a narrow panel never splits the name. */}
                  <span className="look-first-path">
                    <span className="look-first-name">{lead.path.split('/').at(-1)}</span>
                    {lead.path.includes('/') && <span className="look-first-dir"> in {lead.path.slice(0, lead.path.lastIndexOf('/'))}</span>}
                  </span>
                  <span className="look-first-why">{lead.why}</span>
                </button>
              </li>
            ))}
          </ol>
        </section>
      )}

      <Section title="Findings" count={model.diagnostics.length} description="Places worth a look, each with the rule and the evidence that triggered it. Starting points, not verdicts.">
        {/* Five first, then twenty at a time: the count above is the total, and every finding
            is reachable (ADR-058). The list used to stop at twenty without saying so. */}
        <Paged
          items={model.diagnostics}
          pageSize={5}
          step={20}
          listClassName="findings"
          empty="No findings under the default rules."
          render={(d) => <FindingCard key={d.id} diagnostic={d} focusId={null} compact />}
        />
      </Section>

      <div className="cards">
        <Section title="Most branched" description="Highest single-function cyclomatic complexity.">
          <LeaderTable rows={mostComplex.map((f) => ({ id: f.node.id, path: model.pathOf(f.node.id), value: f.metric.maxCyclomatic! }))} unit="complexity" onSelect={select} />
        </Section>
        <Section title="Most depended on" description="Files with the most direct value consumers.">
          <LeaderTable rows={mostUsed.map((f) => ({ id: f.node.id, path: model.pathOf(f.node.id), value: f.metric.fanIn! }))} unit="consumers" onSelect={select} />
        </Section>
      </div>

      <div className="cards">
        <Section title="Changed most" description={h.status === 'unavailable' ? 'History was not analyzed: no change counts, never zero.' : 'Mainline commits in the window that changed each file, up to this snapshot.'}>
          <LeaderTable rows={mostChanged.map((f) => ({ id: f.node.id, path: model.pathOf(f.node.id), value: f.metric.changedCommits! }))} unit="commits" onSelect={select} />
        </Section>
        <Section
          title={dataset.hotspotAvailable ? 'Hotspot candidates' : 'Structure attention'}
          description={
            dataset.hotspotAvailable
              ? 'Complexity, consumers and change frequency as percentiles of the selected commit’s source files. Select a file to see every factor.'
              : 'No usable history, so the hotspot score is unavailable; this structure-only score is named separately.'
          }
        >
          <LeaderTable rows={candidates} unit="score" onSelect={select} />
        </Section>
      </div>

      <div className="cards">
        <Section title="Files" count={c.discoveredFiles} description="Every committed file is counted: analyzed, shown without analysis, excluded or left out by limits.">
          <StackBar
            label={`${c.parsedFiles} parsed, ${c.parseFailedFiles} failed, ${c.opaqueFiles} other included, ${c.excludedFiles} excluded, ${c.omittedFiles} omitted`}
            segments={[
              { value: c.parsedFiles, className: 'seg-parsed', name: 'parsed' },
              { value: c.parseFailedFiles, className: 'seg-warn', name: 'failed' },
              { value: c.opaqueFiles, className: 'seg-other', name: 'other' },
              { value: c.excludedFiles, className: 'seg-excluded', name: 'excluded' },
              { value: c.omittedFiles, className: 'seg-warn', name: 'omitted' },
            ]}
          />
          <dl className="facts">
            <div><dt>Parsed {labels.code}</dt><dd>{formatNumber(c.parsedFiles)}</dd></div>
            <div><dt>Parse failed</dt><dd>{formatNumber(c.parseFailedFiles)}</dd></div>
            <div><dt>Other included</dt><dd>{formatNumber(c.opaqueFiles)}</dd></div>
            <div><dt>Excluded</dt><dd>{formatNumber(c.excludedFiles)}</dd></div>
            <div><dt>Omitted by limits</dt><dd>{formatNumber(c.omittedFiles)}</dd></div>
          </dl>
        </Section>

        <Section title="Imports" count={c.observedImports} description="Import statements in the code, and what each one points to.">
          <StackBar
            label={`${c.internalResolved} internal, ${c.externalResolved + c.builtinResolved} packages and built-ins, ${c.unresolved} unresolved, ${c.unsupported + c.excludedTargets} unsupported or excluded`}
            segments={[
              { value: c.internalResolved, className: 'seg-parsed', name: 'internal' },
              { value: c.externalResolved + c.builtinResolved, className: 'seg-other', name: 'external' },
              { value: c.unresolved, className: 'seg-warn', name: 'unresolved' },
              { value: c.unsupported + c.excludedTargets, className: 'seg-excluded', name: 'unsupported' },
            ]}
          />
          <dl className="facts">
            <div><dt>Internal</dt><dd>{formatNumber(c.internalResolved)}</dd></div>
            <div><dt>{labels.packages}</dt><dd>{formatNumber(c.externalResolved)}</dd></div>
            <div><dt>{labels.builtins}</dt><dd>{formatNumber(c.builtinResolved)}</dd></div>
            <div><dt>Unresolved</dt><dd>{formatNumber(c.unresolved)}</dd></div>
            <div><dt>Unsupported / excluded</dt><dd>{formatNumber(c.unsupported + c.excludedTargets)}</dd></div>
          </dl>
        </Section>
      </div>

      <Section title="History coverage" description="What part of the past is analyzed, and how completely.">
        <dl className="facts">
          <div><dt>Status</dt><dd>{h.status}</dd></div>
          <div><dt>Mainline commits</dt><dd>{formatNumber(h.commitsTraversed)} (requested ≤ {h.requestedCommitCap} within {h.requestedDays} days)</dd></div>
          <div><dt>Window</dt><dd>{HISTORY_BOUNDARY_TEXT[h.boundary]}</dd></div>
          <div><dt>Snapshots</dt><dd>{h.framesCompleted} of {h.framesRequested} analyzed</dd></div>
          <div><dt>Renames</dt><dd>{h.renameDetection}</dd></div>
          <div><dt>Line counts</dt><dd>{h.lineDiffs}</dd></div>
          <div><dt>Co-change</dt><dd>{h.coChange}</dd></div>
        </dl>
      </Section>

      <Section title="Packages" count={packages.length}>
        <table className="table">
          <thead>
            <tr>
              <th scope="col">Package</th>
              <th scope="col">Path</th>
              <th scope="col" className="num">Code lines</th>
            </tr>
          </thead>
          <tbody>
            {packages.map((p) => (
              <tr key={p.id}>
                <td>
                  <button type="button" className="link" onClick={() => select(p.id)}>
                    {model.title(p)}
                  </button>
                </td>
                <td>
                  <code>{p.kind === 'package' ? p.path || '.' : ''}</code>
                </td>
                <td className="num">{formatNumber(model.index.metrics.get(p.id)?.codeLines)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>
    </article>
  );
}

function LeaderTable({ rows, unit, onSelect }: { rows: { id: string; path: string; value: number }[]; unit: string; onSelect: (id: string) => void }) {
  if (rows.length === 0) return <p className="empty">Nothing to show.</p>;
  const max = Math.max(...rows.map((r) => r.value));
  return (
    <table className="table leaders">
      <thead>
        <tr>
          <th scope="col">File</th>
          <th scope="col" className="num">
            {unit}
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id}>
            <td>
              <button type="button" className="link" onClick={() => onSelect(r.id)}>
                {r.path}
              </button>
              <Meter value={r.value} max={max} label={`${r.value} ${unit}`} />
            </td>
            <td className="num">{r.value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
