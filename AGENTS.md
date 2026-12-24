# Guide for coding agents

Read this before changing anything. It is the shortest path to working safely in this
repository. People should start with [docs/START_HERE.md](docs/START_HERE.md).

## 1. Orientation (read in this order)

1. [docs/plan/PROJECT_ATLAS_V0.1_MASTER_PLAN.md](docs/plan/PROJECT_ATLAS_V0.1_MASTER_PLAN.md): the
   specification. When unsure what is required, reread the relevant section; don't guess.
2. [docs/implementation-status.md](docs/implementation-status.md): what is done, with evidence.
3. [docs/release/release-audit.md](docs/release/release-audit.md): requirement → evidence
   trace, and the open acceptance items R6-01…R6-07.
4. [docs/adr/](docs/adr/): design decisions and dated evidence. Every non-obvious choice lives here.
   Check for an ADR before "fixing" something that looks odd.
5. [docs/plan/production-plan.md](docs/plan/production-plan.md): the path to production,
   with milestones, how to test each kind of change, and the coding standards. Start
   there for new work.

**Current state (2026-10-29):** the four pillars and Phase 6 candidate tooling are
implemented for committed TS/JS and Python (`.py`, `.pyi`), including mixed repositories.
Production milestones M1–M4 have landed (PRs #20–#46), except M3.4, an unreproduced layout
overflow. M2.7's Python 3.15 grammar (ADR-080) and M2.2's Python capacity rows (ADR-081)
landed in PR #48. `0.1.0-beta.2` was tagged
on 2026-10-19; its release is an unpublished draft. M5.2 part 1 landed in PRs #49 and #50:
exact capacity fixtures (ADR-082), export fitting (ADR-083) and history memory (ADR-084).
Analyzer `0.1.0-dev.10`; the artifact schema stays 1.4.0. Cython, notebooks and further
languages remain opaque buildings. The hosted kit (M4) is implemented but not deployed:
nothing authorizes a live deployment or closes R6-06. Never point restored cleanup at
live storage; older backups cannot remember later deletions.
Everything open is in [docs/backlog.md](docs/backlog.md): the three exact 20-run rows,
the reviewer packets and candidate freeze, M3.4's unreproduced layout overflow, and
R6-01…R6-07, which need people, reference hardware or a real deployment. Gate G6 stays
open until they have real results.
The owner authorized local external findings on 2026-10-28 (ADR-085): Ruff SARIF import,
separate quality sidecars and conservative report comparison. Read
`docs/guides/external-findings.md` and `docs/plan/external-findings-roadmap.md`.
No scanner/repository code executes; raw messages/source stay out of sidecars, commit
binding is user-declared, and scan scope/configuration remain unverified. These reports
cannot establish resolution or feed a merge gate. Hosted publications are unchanged.
PR #52 is merged. Continued development on 2026-10-28 authorizes Q2.1 (ADR-086):
source-free scan declarations and separate, explicit offline GitHub provenance
verification. Read `docs/guides/scan-provenance.md`. Trust policy/root/workflow revisions
come from the operator, never from the bundle. Browser declarations stay unauthenticated;
no "resolved", clean or merge verdict follows from an attestation. The signing recipe
is inactive documentation; owner review/merge/dispatch is needed for a live ATLAS proof.
PR #53 is merged. Continued owner direction on 2026-10-29 authorizes Q2.2 (ADR-087):
contextual finding review within one bounded history artifact. Read
`docs/guides/finding-review.md`. Track unique unchanged context, never guess between
duplicates or label disappearance resolved. Historical review policies separately pin
the inspected commit and attested producer checkout; direct `verify-scan` is unchanged.
Stored review verification claims remain unauthenticated in the browser. Producer/signing
recipes stay inactive; no release, deployment, private hosting or billing is authorized.
ADR-088 updates the runtime security floor and every Node image pin to 24.22.1 after
the original Q2.2 CI scan blocked 24.22.0. Keep the vulnerability gate unchanged.
PR #54 is merged. Continued owner direction authorizes Q3 (ADR-089): offline
`review-architecture` policies, baseline comparison and bounded JSON/Markdown reports.
Read `docs/guides/architecture-review.md`. Policy execution, private hosting and billing
are not authorized. CI blocking is explicit (`--fail-on new|all`, exit 3); incomplete
evidence cannot establish a clean result. Cycle identity is component membership,
not every possible cycle path. Do not change core graph bytes for this extension.
ADR-091 adds the local Q4 pilot foundation. Read
`docs/guides/local-review-workspace.md` for report recomputation, bounded decision
fields and filesystem recovery. Local queues carry no authenticated identity,
and decisions leave the original architecture policy result intact.

Do not mark those done without real results. Any new scope beyond V0.1, such as runtime
tracing, more languages or private hosted repositories, needs the owner's direction and
an ADR first.

## 2. Non-negotiable rules

- **Repositories are data, never code.** Never check out, install, build or run anything
  from an analyzed repository: hooks, filters, configs, scripts. Read only committed
  Git objects through `packages/ingest`. Analysis has **no network**. Hosted acquisition
  goes only through the egress broker (`github.com`/`api.github.com:443`).
- **Artifacts contain no source text, author emails, commit messages or absolute paths.**
  Management tokens never appear in URLs.
- **Honest evidence.** Never fabricate results, participants or measurements; never relax
  a budget, deadline or assertion to make a gate pass; never count a partial run as a
  pass. Keep failed reports. A fix records the original failure, the cause and the retest.
- **Exact bytes.** Canonical JSON, IDs and artifact payloads are deterministic and
  cross-platform. A change that should preserve output must pass
  `node scripts/check-repository-baseline.mjs`, which compares against the committed real
  corpus. A deliberate semantic change bumps `ANALYZER_VERSION`
  (`packages/analyzer-core/src/options.ts`) or `ARTIFACT_VERSION`
  (`packages/schema/src/versions.ts`), comes with an ADR, and updates the baseline in the same commit.
- **Changing an ADR:** supersede it with a new ADR; don't silently rewrite accepted decisions.
- **Dependency direction** (enforced by `pnpm check:deps`): `schema` is foundational;
  analyzers never import the viewer or API; the viewer never imports analyzer or ingest
  code; runtime instrumentation is banned in V0.1.
- **Pinned toolchain:** Node 24.22.1 or newer 24.x, pnpm 10.34.6, exact library versions
  ([toolchain](docs/toolchain.md)). Don't upgrade pnpm or dependencies casually, and don't use floating versions.
- **Least privilege** for hosted roles, sandboxes (uid 10001, read-only root, no
  capabilities) and tokens. Never put a personal token in containers, files or logs.

## 3. Map

| Path | Role |
|---|---|
| `packages/schema` | Contracts, IDs, canonical JSON, validators, delta/indexed transports; generated JSON Schema |
| `packages/ingest` | Safe local Git reader, GitHub admission/acquisition, egress broker |
| `packages/analyzer-ts`, `analyzer-py`, `analyzer-core` | TS/JS and Python facts and resolution; snapshot/history orchestration (`analyzeCommit`) |
| `packages/graph`, `history`, `layout` | Aggregation/SCCs/queries; lineage and churn; deterministic integer city layout |
| `packages/artifact` | Packing, verification and loading (Node and browser) |
| `packages/cli` | `atlas doctor/analyze/inspect/verify/serve/findings/scan-evidence/verify-scan/review-findings/review-architecture/workspace` |
| `packages/control` | Hosted control plane: migrations, roles, storage, publications, GitHub budget |
| `apps/api`, `apps/worker`, `apps/web` | Hosted HTTP API; coordinator and sandboxes; React/Three.js viewer |
| `deploy/` | Sandbox and API images, development stack; `production/` reference kit and validation tooling |
| `scripts/` | Benchmarks, corpus validation, packaging, contract generation, release guard, demo site |
| `.github/` | CI, release, security, Scorecard and demo-site workflows; Dependabot; issue forms ([release process](docs/release/release-process.md)) |
| `.atlas-tmp/` | Ignored scratch: corpus, fixtures, reports. Never commit it |

`packages/schema` is shared with the browser. Don't add static `node:` imports there.
Node-only behaviour must be detected at runtime (see `canonical.ts`).

## 4. Commands

```sh
pnpm install --frozen-lockfile && pnpm build && pnpm build:web
pnpm verify                     # typecheck, viewer build, deps, contracts, tests: run before every commit
pnpm coverage                   # informational Node-process coverage; docs/coverage.md explains its limits
pnpm contracts:generate         # after changing runtime schemas; contracts:check must pass
pnpm verify:distribution        # portable CLI archive, tested outside the checkout
node scripts/validate-real-repositories.mjs [--acquire]   # 6 pinned real repos × 5 offline repeats
node scripts/check-repository-baseline.mjs                # exact committed corpus bytes
pnpm atlas analyze <repo> --out <dir> && pnpm atlas serve <dir> --repo <repo>
```

Tests run against package **sources** (Vitest aliases), but sandboxes, scripts and the CLI
run compiled `dist/`. Rebuild before benchmarks or container tests.

**Service-gated tests** skip unless enabled: PostgreSQL, S3, Docker sandboxes, Chromium
and live GitHub. The variables and setup are in [hosted development → Test gates](docs/hosted-development.md#test-gates).
With physical gates enabled, Vitest runs one file at a time (`vitest.config.ts`) because
fault tests deliberately exhaust memory and PIDs.
Required browser verification (`ATLAS_REQUIRE_BROWSER_TESTS=1`) also runs one file
at a time, so renderer/audit work does not overlap capacity fixtures or the Python
oracle (ADR-092). Keep every audit, assertion and deadline intact.

**Changes land through pull requests.** `main` requires a pull request and nine named
checks, with no bypass ([ADR-046](docs/adr/ADR-046-security-triage-and-enforced-checks.md)).
Work on a branch, push it and open a pull request; it merges once the checks pass.

**CI** (`.github/workflows/ci.yml`):
- `verify` and the pinned corpus each run on Ubuntu, Windows and macOS (ADR-068);
- the determinism job compares all three corpus reports;
- every viewer journey also runs in Firefox and WebKit on Ubuntu (`ATLAS_E2E_BROWSER`,
  ADR-069);
- hosted gates, live GitHub and the render spike.

`verify` names CPython 3.15.0 for the parser oracle (`ATLAS_ORACLE_PYTHON`). All jobs
must be green before a change counts as verified.

## 5. Recording work

- Update `docs/implementation-status.md` (task, evidence, exact counts) and the release
  audit when a gate's evidence changes. Use absolute dates.
- Benchmarks write reports to `docs/benchmarks/`. The capacity runner
  (`scripts/bench-history-container.mjs`) requires an image labelled
  `org.opencontainers.image.revision=<commit>` and records the working-tree state. Run
  acceptance measurements from a clean working tree; each sample uses a fresh process
  (ADR-037).
- New decisions get the next ADR number and the existing format: Date/Status,
  Evidence and cause, Decision, Verification.
  ADR-090/091 record the architecture viewer and local workspace formats.
  ADR-092 records browser test isolation. ADR-093 pins the corrected Debian image
  packages. ADR-094 adds workspace import in the city and ADR-095 adds local draft
  decisions and explicit download. ADR-096 adds ESLint JSON import for JavaScript
  and TypeScript. ADR-097 connects Compare dependency rows to their snapshot
  evidence and adds selected-file filtering. ADR-098 traces observed internal
  consumer paths in either snapshot. ADR-099 adds the downloadable change
  brief. ADR-100 defines city model pools by name. Use the
  [city model guide](docs/guides/city-models.md) when editing the renderer or its
  catalog. ADR-101 records the realism pass: parkland and parked cars on the
  repository block's open ground, terrain scenery, sky, light and tower service
  floors. Decoration must keep clear of `CityData.rootPlots`. ADR-102 adds road marks, moving traffic, park paths and
  pools, boats and glazing with depth. ADR-103 bakes the wall materials in Blender
  (`scripts/facade-textures`); the viewer only loads the image. ADR-104 adds rooms behind
  the windows (interior mapping) from a room atlas rendered the same way. ADR-105 moves
  every Node image pin to 24.22.3 after seven High Node CVEs blocked the image gate.
  ADR-106 replaces the viewer's native selects with one Radix UI `Select`; e2e tests pick
  and read dropdowns with `chooseOption` and `valueOf`. ADR-107 moves the city menus to a
  Radix popover (`CityMenu`; tests open them with `.city-menu-trigger`), adds `Tip` tooltips,
  Kenney cars (`scripts/vehicle-models`), half as many finer trees (`TREE_KEEP`) whose tint
  spares the bark, and
  baked ground and roof surfaces, and makes the
  rehearsal's nft check real. ADR-108 pins Debian 13.7's fixed glibc in every image's
  `patched` stage and PostgreSQL client 17.12 in the backup tools. When Debian withdraws a
  pinned version, read the current one with `apt-cache policy` inside the pinned base.
  ADR-109 reorders the first screen around *Where to look first*. ADR-110 remodels the city:
  build new shapes with the `Sculpt` kit (`city/sculpt.ts`), keep a part's fine and light
  models to one outline (`parts.ts`), and let a roof cover the wall top or stand inside it.
  ADR-111 adds landmarks modelled in Sculta (`scripts/city-models`): a GPL build tool that must
  never ship or become a dependency. `city/scatter.ts` draws only the trees and landmarks on
  screen, near ones in full.
  ADR-112 moves every image to Node 24.24.0, glibc 2.41-12+deb13u6 and OpenSSL 3.5.10.
  Allocate ADR-113 next.
- Commit messages explain why. Never skip hooks.

## 6. Known pitfalls

- **Windows:** in Git Bash, heredocs can mangle backslash escapes and have injected NUL
  bytes. Use an editor tool or a script file for edits that contain `\x..`/`\u....`.
  A Python `open(p, 'w')` that fails mid-write truncates the file; check `git diff` after
  scripted edits. Normalize line endings (`.gitattributes`).
- **Intermittent Windows Vitest native worker exit** (`0xC0000409`/`3221226505`): confirm it
  by rerunning the failed job. Don't change tests to hide it, and don't assume it if the
  same test fails twice.
- **GitHub anonymous API quota** is 60/hour; live tests exhaust it quickly. The service
  fails closed. Wait for the reset rather than using someone's personal token.
- **One Docker engine per ATLAS database/coordinator** (ADR-034). Never remove containers
  or networks you didn't create; sandboxes are labelled `atlas.job`.
- **Production firewall:** the reference rules default-deny host output/forwarding.
  Never apply them on the developer/CI host; use the isolated container packet probe.
  Only an operator installs the reviewed site copy on a dedicated worker host.
- **Memory:** a hosted analysis job has 2 GiB total (parent heap 1536 MiB plus parser
  children). Large-history export is the tightest phase. Profile before optimizing, and
  prove optimizations byte-identical (ADR-036, ADR-037).
- **Generated files** (`packages/schema/generated/`, `docs/api/openapi.json`) come from
  `pnpm contracts:generate`; never hand-edit them.
