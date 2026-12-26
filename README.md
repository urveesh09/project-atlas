# ATLAS: your codebase as a city

[![ci](https://github.com/urveesh09/project-atlas/actions/workflows/ci.yml/badge.svg)](https://github.com/urveesh09/project-atlas/actions/workflows/ci.yml)
[![security](https://github.com/urveesh09/project-atlas/actions/workflows/security.yml/badge.svg)](https://github.com/urveesh09/project-atlas/actions/workflows/security.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/urveesh09/project-atlas/badge)](https://scorecard.dev/viewer/?uri=github.com/urveesh09/project-atlas)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**See how a codebase fits together before you change it.** ATLAS turns a TypeScript,
JavaScript or Python repository into a city you can walk through: every file is a building,
every package a district. Pick a file to see what depends on it, how it changed and where the
risk sits.

### [Open the live demo →](https://urveesh09.github.io/project-atlas/)

Nothing to install: it opens [vuejs/core](https://github.com/vuejs/core), 702 files with
history, in your browser.

![vuejs/core as an ATLAS city, with package districts labelled](docs/images/readme-city.jpg)

## What it answers

| Question | In ATLAS |
|---|---|
| **Where do I start?** | *Where to look first* names up to three files and says why |
| **What depends on this file?** | Every import in and out, with its line, and the files further away that rely on it |
| **Where is the risk?** | Hotspots combine complexity, dependents and recent change, and show each factor |
| **What changed?** | Compare two points in time: files, dependencies, cycles and complexity. The city keeps its layout |
| **Are we keeping our own rules?** | Declare which packages may import which, and let CI [report or block](docs/guides/architecture-review.md) a new break |

![A file selected in the city, with its dependencies and evidence beside it](docs/images/readme-evidence.jpg)

Every number names its rule and links to its evidence. What ATLAS could not analyze is listed,
never hidden.

## Try it on your own code

You need [Node.js](https://nodejs.org/en/download) 24.22.1 or a newer 24.x, Git 2.38 or newer
and pnpm 10.34.6. There is no published package yet, so this builds ATLAS from source; it takes
about five minutes.

```sh
git clone https://github.com/urveesh09/project-atlas.git atlas && cd atlas
corepack enable
pnpm install --frozen-lockfile && pnpm build && pnpm build:web

pnpm atlas analyze /path/to/your/repo --out ./atlas-output
pnpm atlas serve ./atlas-output --repo /path/to/your/repo
```

The [step-by-step guide](docs/guides/analyze-your-repository.md) covers the options and what to
ask the city first.

## Your code stays yours

- **Nothing is uploaded.** Analysis runs on your machine and uses no network.
- **Your code never runs.** ATLAS reads committed Git objects. It never checks out, installs or
  builds the repository, and never runs its hooks, scripts or configuration. A
  [test suite of traps](docs/adr/ADR-016-safe-git-acquisition-spike-results.md) checks this.
- **Results contain no source text.** They hold paths, names, metrics and relationships, no
  code, author emails or commit messages. You can share one without sharing the code.

## What it covers today

- **Languages:** TypeScript, JavaScript and Python, including mixed repositories and monorepo
  workspaces. Other files appear as plain buildings without dependency or complexity claims.
- **Size:** up to 10,000 files. History covers up to 90 days, 200 commits and 12 snapshots.
- **Views:** a 3D city in three styles, a 2D map and an accessible table, by keyboard, mouse or
  touch.
- **Tested** on Windows, macOS and Linux, and in Chromium, Firefox and WebKit. Six
  [public repositories](docs/release/real-repositories.md) are reproduced byte for byte.
- **Limits:** relationships come from static imports. Runtime behaviour, dependency injection
  and computed import paths are not visible. See the [exact limits](docs/contracts/capabilities.md).

ATLAS is in beta. The [backlog](docs/backlog.md) lists every open item, including the
checks that still need people and reference hardware.

## More you can do

- [Review architecture rules](docs/guides/architecture-review.md) offline or in CI, and
  [open the report in the city](docs/guides/architecture-city.md).
- [Import Ruff or ESLint findings](docs/guides/external-findings.md) and see them on the map.
- [Follow a finding across commits](docs/guides/finding-review.md), and keep
  [review decisions](docs/guides/local-review-workspace.md) in a local workspace.
- Share saved views, notes, images and a 3D-printable model from the city's menus.
- Compare ATLAS [with CodeCharta](docs/product/editions-and-comparison.md), feature by feature.

A hosted service that analyzes public GitHub repositories in sandboxes is implemented but not
deployed. See [hosted development](docs/hosted-development.md) and
[operations](docs/hosted-operations.md).

## Using ATLAS with a team?

We would like to hear how it went:
[tell us about your pilot](https://github.com/urveesh09/project-atlas/issues/new?template=pilot.yml).
It takes a few minutes. Please leave out source code and private repository names.

## Developing

Prerequisites: Node.js 24.22.1, pnpm 10.34.6 and Git 2.38 or newer ([toolchain](docs/toolchain.md)).

```sh
pnpm install
pnpm --filter @atlas/web exec playwright install --with-deps chromium
pnpm verify              # typecheck + viewer build + dependency direction + contracts + tests
pnpm --filter @atlas/web dev
```

| Path | Contents |
|---|---|
| `packages/schema`, `artifact` | Contracts, IDs, validation and the analysis file format |
| `packages/ingest` | Safe Git reading and GitHub acquisition |
| `packages/analyzer-ts`, `analyzer-py`, `analyzer-core` | Facts, import resolution and orchestration |
| `packages/graph`, `history`, `layout` | Queries and reports, lineage and churn, the city plan |
| `packages/cli` | The `atlas` command ([reference](docs/contracts/cli.md)) |
| `apps/web` | The viewer (React and Three.js) |
| `apps/api`, `apps/worker`, `packages/control`, `deploy/` | The hosted service |

CI enforces the dependency direction: `schema` is the foundation, analyzers never depend on the
viewer or the API, and the viewer never imports analyzer or ingestion code.

- **People:** [Start here](docs/START_HERE.md) covers every way to run ATLAS.
  **Coding agents:** [AGENTS.md](AGENTS.md).
- **Specification and evidence:** the [master plan](docs/plan/PROJECT_ATLAS_V0.1_MASTER_PLAN.md),
  [implementation status](docs/implementation-status.md), [release audit](docs/release/release-audit.md),
  [benchmarks](docs/benchmarks/) and [decision records](docs/adr/).
- **Contracts:** [identity](docs/contracts/identity.md), [metrics](docs/contracts/metrics.md),
  [capabilities](docs/contracts/capabilities.md), [CLI](docs/contracts/cli.md),
  [OpenAPI](docs/api/openapi.json) and [JSON Schemas](packages/schema/generated/).
- **Project:** [contributing](CONTRIBUTING.md), [security](SECURITY.md) and the
  [release process](docs/release/release-process.md).

## License

[MIT](LICENSE)
