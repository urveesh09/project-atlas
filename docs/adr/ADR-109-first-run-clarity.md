# ADR-109: First-run clarity: where to look first, plainer words, a working own-repository path

Date: 2026-12-02. Status: accepted for the viewer and the own-repository guide.

## Evidence and cause

On 2026-12-02 the owner asked for an honest product audit of the live demo
(vuejs/core, viewer 0.1.0-beta.2). It was driven in headless Chromium at 1440×900 and
390×844 through first load, tracing a file, the expanded city, compare and findings.
There were no console errors. These faults were found, in order of severity:

1. **The main call to action ended in a dead end.** *Analyze your repository* opens
   [the guide](../guides/analyze-your-repository.md), which said to download the CLI from
   the latest release. The only release, `v0.1.0-beta.2`, is a draft that the public
   cannot see, so a visitor could not try ATLAS on their own code.
2. **The first screen did not answer "what should I look at?".**
   - On a 1440 px desktop the header wrapped to two rows.
   - The tree took about 22 % of the width and began with `LICENSE` and `README.md`.
   - The overview opened with file and import coverage statistics. Findings, hotspot
     candidates and the most-used files were several screens down.
   - At 1280 px the overview dropped below the city, even with the tree hidden.
3. **Engineering text where a sentence would do.**
   - The overlay note read "Overlay: 0 of 0 relationships drawn (one per connected pair
     and kind, never one per import statement); 0 omitted (0 without visible
     plots/terminals)…", even with nothing selected.
   - The Dependencies tab opened with a "Reading the counts" paragraph.
   - The dependency direction choices read "Imports → targets" and
     "Consumers → selected file".
4. **Compare was noisy.** "× unknown 175" sat in the change legend. In vuejs/core all 175
   are files ATLAS does not parse (Markdown, JSON, configuration), so "unknown" read as a
   fault.
5. **Phones were cramped.** The header took three rows, and the guided-start cards ran
   off the right edge.

## Decision

The data, the rules and the evidence do not change. Only the order, the wording and the
layout change, and every exact statement stays one click away. The analyzer, artifact
schema and baseline are unchanged.

- **Where to look first.** The overview opens with at most three plain pointers. Each
  selects its file:
  - the strongest hotspot candidate (structure attention when history is unavailable);
  - the most depended-on file, if it is not already listed;
  - the first finding on a file not already listed.

  Each pointer leads with the file name, then its folder, and says in one sentence why it
  is listed. The pointers come from the same leader lists and findings as before. Next
  come Findings and the leader tables. File and import coverage move below them, above
  History coverage and Packages.
- **Plain words, exact details on request.**
  - The overlay note now gives its count and policy, for example "Overlay: 181 of 181
    dependency lines drawn. …". With nothing to draw, it says to select a file. The full
    meaning (one line per pair and kind, arrows, rings, colours, why some lines are not
    drawn) is under *What the lines mean*.
  - The Dependencies tab opens with "Imports N files in this repository. Used by M
    files." The exact sentence, with units and policy, is under *How these are counted*.
  - The direction choice moves below the city, beside *Include type-only*, and is now
    named *Dependency lines*. Its choices read *What the selection imports*, *What imports
    the selection* and *Both directions*. Its accessible name stays *Dependencies* and
    its values are unchanged, so saved views and links still apply.
  - The lens and change legends say "× no data" instead of "× unknown". The change note
    explains the colours and gives non-parsed files as an example of no data.
  - Findings, Files and Imports have plainer one-line descriptions.
- **Layout.**
  - Below 1600 px the header's four panel toggles show only their icon, with a tooltip
    and an accessible name, so the header keeps one row on desktops. The ADR-058 limit
    was 1180 px.
  - On phones the icons stay and *Open artifact…* also shows only its icon, so the
    actions fit on one row at 390 px.
  - *Architecture review* gets its own layers icon, so it no longer shares the file icon
    with *External findings*.
  - A first demo visit starts with the tree hidden. A choice already stored is kept, and
    `atlas serve` still shows the tree.
  - From 1100 px to 1350 px, the evidence panel stays beside the city whenever the tree
    is hidden.
  - On phones the guided-start tasks stack, so none is cut off.
- **A working own-repository path.** The guide offers two routes:
  - **2a:** download a release, when one exists;
  - **2b:** run from source (clone, `pnpm install --frozen-lockfile`, build, then
    `pnpm atlas`).

  Publishing the release itself is the owner's decision.

## Verification

- The web typecheck and the viewer build pass.
- The demo site was built from the pinned demo artifact; `check-demo-site` reports no
  problems.
- Screenshots of the local demo at 1440×900, 1280×860 and 390×844 show the outcomes
  described above:
  - one header row on desktop and one row of actions on a phone;
  - the tree hidden on first visit;
  - *Where to look first* at the top of the overview, beside the city at both desktop
    widths;
  - stacked tasks on the phone;
  - the plain overlay and count notes, with no console errors.
- The guided-start journey test now also checks the plain summary
  (`Imports N files in this repository. Used by M files.`). It opens *How these are
  counted* before making the unchanged assertions on the exact sentence.
- Results of the full checks are recorded in
  [implementation status](../implementation-status.md).
