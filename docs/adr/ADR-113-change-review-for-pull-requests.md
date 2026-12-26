# ADR-113: A change review for pull requests, as a command and a GitHub Action

Date: 2026-12-26. Status: accepted for the graph package, the CLI and the action.
Builds on [ADR-089](ADR-089-offline-architecture-review.md) (architecture policies),
[ADR-097](ADR-097-compare-dependency-evidence.md) to
[ADR-099](ADR-099-snapshot-change-brief.md) (compare, consumer paths and the change brief).
Changes no analyzer output, artifact byte or schema.

## Evidence and cause

On 2026-12-26 the owner asked which improvements would make ATLAS easier to sell, then told us
to go ahead with them. The review of the product found:

- People open the city once. Nothing brings a team back each week, and
  [ADR-048](ADR-048-editions-and-free-parity.md) makes repeated team use the condition for any
  paid edition.
- What a reviewer needs was already computed but spread over the viewer: consumer paths
  (ADR-098), the change brief (ADR-099) and `review-architecture` (ADR-089). None of it reached
  the place where changes are reviewed.
- `review-architecture` counts any cycle whose membership changed as newly observed. A pull
  request that removes a file from a cycle would fail `--fail-on new`.

## Decision

### `atlas review-change`

- It compares two snapshots of one artifact, by default the selected commit and the one before,
  and writes a bounded Markdown report. It reads the artifact only.
- **Impact** follows the fan-in policy (value imports, re-exports, `require` and literal dynamic
  imports) and counts files *outside* the change, directly and transitively.
- **Cycles** match by lineage. A cycle is new when it shares no file with a base cycle, larger
  when it shares some and has others, and not reported when a base cycle already held all its
  files. Each names the added import on the shortest closed path, found among the first 50
  added imports inside the cycle.
- **New unresolved imports and parse errors** match findings by their fingerprint, which was
  designed for matching across snapshots.
- **Rules** reuse `review-architecture` for dependency rules. A cycle rule in the policy uses
  the cycle decision above, so untangling never blocks.
- `--fail-on new` exits 3 on a new or larger cycle, or a newly observed rule break. With a
  policy that has no cycle rule, cycles are reported and do not block. Exit 2 means some imports
  or files could not be analyzed.
- Paths and names come from the reviewed repository and are untrusted: they appear only as
  inline code with control and bidirectional characters made visible, or escaped when they hold
  a backtick or a pipe. The report stays under GitHub's 65,536-character comment limit; it drops
  its links first.

### The action (`action.yml`)

- GitHub checks out a pull request as a merge commit whose first parent is the base branch, so
  two commits and two snapshots compare exactly the whole pull request. A checkout that is not
  that merge commit is refused, because it would show only part of the change.
- The policy is read from the base commit, so a pull request cannot loosen its own rules.
- Only the comment step receives the token. The comment is found by a marker and updated only
  if a bot wrote it, since anyone can paste the marker. Without permission to comment, the
  report stays in the job summary and the check passes.
- The action builds ATLAS from its own pinned commit, with package scripts off, because no
  package is published. It can use a release archive once there is one.
- `.github/workflows/change-review.yml` runs the action on ATLAS's own pull requests. It only
  reports; it is not a required check.

### Not included

No score or approval, no comments on single lines, and no coverage data. Test reach is static:
it says whether any test imports a file, and the guide says what that misses.

## Verification

- `packages/cli/test/change-review.test.ts` reviews a merge of a two-commit branch, with
  expected numbers worked out by hand from the fixture: a new cycle, one that grew, one that
  shrank, one that disappeared, a deleted file still imported, a rename, a package dependency, a
  third-party package and a rule the branch both breaks and deletes. It runs the action's
  script on a `--depth 3` clone and tests the comment step against a stub of GitHub's API.
- On pull request #75 the report says 7 files outside it import `Icon.tsx`. A text search of the
  same commit finds the same 7.
- Reviewing ATLAS's own pull requests #73 and #75 took 7 to 8 seconds each on the development
  PC, analysis included. In a clean clone, the action's install and build took 36 seconds.
- Worst case tried: a change adding 60,000 imports that tie 4,999 of 5,000 files into one
  cycle. The analysis took 20 seconds and the review 8.
- The first run in GitHub Actions, on the pull request that adds this record (#80), passed and
  posted its comment.
- CodeQL flagged that first version (`js/file-access-to-http`, medium): the comment step read the
  pull request number from GitHub's event file and used it in the request's address. The
  workflow now passes the number, and only digits are accepted. Sending the report itself to
  GitHub is the step's purpose and is unchanged.
