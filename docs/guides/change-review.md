# Review what a pull request can affect

A diff shows the lines that changed. ATLAS shows what those files hold up: who imports them,
and which import cycles, dependencies and rule breaks are new. The GitHub Action posts this as
one comment on the pull request and keeps it up to date.

```md
### ATLAS change review

**9 files outside this change import something it touches.** Following imports further,
16 of 409 other code files can be affected.

6 changed source files are not imported by any test file, directly or indirectly.

| File                 | Imported by | Reached from | Highest complexity | Imported by a test |
|----------------------|------------:|-------------:|-------------------:|--------------------|
| components/Icon.tsx  |           7 |           16 |                  3 | no                 |
| components/City.tsx  |           0 |            2 |          110 → 113 | no                 |
```

These are ATLAS's own numbers for its pull request #75, shortened.

## Add it to a repository

Create `.github/workflows/change-review.yml`:

```yaml
name: change review
on: pull_request

permissions:
  contents: read

jobs:
  review:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      pull-requests: write   # for the comment
    steps:
      - uses: actions/checkout@v7
        with:
          fetch-depth: 3     # the merge commit, the base and the base's parent
      - uses: urveesh09/project-atlas@FULL_COMMIT_ID
```

Replace `FULL_COMMIT_ID` with a commit of this repository that you have reviewed. Give the
action its own job: it installs its own Node.js version. The first steps build ATLAS from that
commit, because there is no published package yet; this adds about a minute.

It works for TypeScript, JavaScript and Python. Files in other languages count as changed, but
ATLAS knows nothing about their imports.

| Input | Default | Meaning |
|---|---|---|
| `fail-on` | `none` | `new` fails the check when the change adds an import cycle or breaks a rule |
| `policy` | `atlas.architecture.json`, if it exists | Your [architecture rules](architecture-review.md#define-a-policy) |
| `comment` | `true` | `false` writes the job summary only |
| `github-token` | the job's token | Used by the comment step only |

The outputs are `report` (a path), `changed-files`, `importers`, `reached-from`, `new-cycles`
and `new-rule-breaks`.

## What it reports

- **Who can be affected.** *Imported by* counts files outside the change that import the file.
  *Reached from* follows imports any number of steps. Type-only imports are not counted.
- **Changed files no test imports.** No chain of imports leads from any test file to them. A
  test that starts the application or opens a browser does not import the file, so read this
  as a question for the author, not as missing coverage.
- **New or larger import cycles**, with the import that closes each one. A cycle that shrinks
  is never reported as new.
- **Local imports that no longer match a committed file**, such as a file deleted while
  another still imports it.
- **New dependencies** between your packages, and new third-party packages. Imports from test
  files are left out.
- **Broken architecture rules**, when you have a policy. The rules are read from the base
  branch, so a pull request cannot loosen the rules it is checked against. New rules apply
  after they are merged.

Lists are capped at 5 entries and the table at 10 files; the report says how many more there
are.

## What it does not say

- It uses static imports. Calls over a network, dependency injection and computed import paths
  are invisible to it.
- *Can be affected* is not *is broken*. The report gives no approval and no score.
- If some imports could not be resolved, or files did not parse, the last line says so.

## Safety

- The action reads committed files. It never installs, builds or runs your repository, and
  the analysis uses no network.
- Only the comment step gets the token.
- Use the `pull_request` event. On pull requests from forks GitHub gives a read-only token, so
  there is no comment; the report is in the job summary. Don't switch to
  `pull_request_target` to get one.

## Run it on your machine

Analyze two snapshots, then review them. This compares the last commit on a branch with the one
before it:

```sh
atlas analyze . --history-commits 2 --snapshots 2 --out ../atlas-change
atlas review-change ../atlas-change --out ../change-review.md
```

For a branch of 6 commits on top of `main`, use `--history-commits 7`: the first and last
commits become the two snapshots. `--policy rules.json` adds your rules and `--fail-on new`
exits with 3 on a new cycle or rule break. The [CLI reference](../contracts/cli.md) has every
option.

The base must be at most 90 days older than the change, which is the longest history ATLAS
analyzes. An older base is refused with a message, not compared with something else.

Decision record: [ADR-113](../adr/ADR-113-change-review-for-pull-requests.md).
