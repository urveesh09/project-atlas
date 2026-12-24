# ADR-112: Node 24.24.0 and current Debian packages in the container images

Date: 2026-12-24. Status: accepted for the image security fix and the tool image builds.
Updates ADR-105's base image and ADR-108's package pins. Preserves ADR-075's scan policy.

## Evidence and cause

[PR #77](https://github.com/urveesh09/project-atlas/pull/77) changes only the viewer, its
tests and documents, yet three checks failed on its first run. `main` has the same pins, so its
next run would fail the same way.

- **Image gate** ([run](https://github.com/urveesh09/project-atlas/actions/runs/51490480418)).
  Grype 0.120.1, with its database built 2026-12-23, blocked both images. It lists 16 High CVEs
  in the API image and seven of the same in the sandbox image, all with a fix:

| Package | Pinned or inherited | CVEs | Fixed in |
|---|---|---|---|
| `node` | 24.22.3 | CVE-2026-143941, -143942, -143943, -143948 | 24.24.0 |
| `libc6`, `libc-bin` | 2.41-12+deb13u5 | CVE-2026-84243, -136270 | 2.41-12+deb13u6 |
| `passwd`, `login.defs` | 1:4.17.4-2 | CVE-2026-150246 | 1:4.17.5-0+deb13u1 |
| `libssl3t64`, `openssl-provider-legacy` (API image) | 3.5.7-1~deb13u3 | CVE-2026-84786, -88823, -95691, -95692, -107493, -107494, -107496, -121482, -124709 | 3.5.10-1~deb13u1 |

- **Hosted service gates**, a required check
  ([run](https://github.com/urveesh09/project-atlas/actions/runs/51490480502)). The validation
  tool image no longer builds: `E: Version '3.5.7-1~deb13u3' for 'openssl' was not found`.
  Debian withdrew that version. The backup tool image pins it too.

Node.js published 24.24.0 as a security release on 2026-12-07.

## Decision

- Use Docker's official multi-platform index for `node:24.24.0-trixie-slim`,
  `sha256:fc3d17e5f2086c620cceb5410af6a7b1e44e6e3079865fbd991101784c896fe6`, read from Docker
  Hub's registry on 2026-12-24. Linux amd64 resolves to manifest
  `sha256:b44e0a7ec392495ac86efbc9de372f1924e45c4921257ff8692af039930cd2bb`, whose image
  configuration sets `NODE_VERSION=24.24.0` (created 2026-12-19).
- Replace the old digest everywhere it appears: the API, sandbox, backup and validation images
  and the scanner cache initializer in `deploy/image-policy.json`.
- Move the glibc pins to 2.41-12+deb13u6 and the `openssl` pins to 3.5.10-1~deb13u1. The new
  base carries the fixed `passwd`, `login.defs` and OpenSSL libraries, so they need no pin.
- Keep every other package pin, the scan threshold, the image policy (no suppression is added),
  the host toolchain minimum, application dependencies and the analyzer and artifact formats
  unchanged. The hosted-gates test fixture image in `ci.yml` is not scanned or shipped and is
  unchanged.

## Verification

- The base image's package list was read from its layers in the registry, each checked against
  its digest: `libc6` 2.41-12+deb13u6, `libssl3t64` 3.5.10-1~deb13u1, `passwd`
  1:4.17.5-0+deb13u1, zlib 1:1.3.dfsg+really1.3.1-1+deb13u1.
- Every package pin in the four Dockerfiles was looked up in Debian's trixie and
  trixie-security indexes on 2026-12-24.
- The images were not built locally: the development host's Docker engine also runs unrelated
  production containers. The unchanged CI image SBOM, provenance, vulnerability and isolated
  registry checks, and the hosted gates on the exact PR head, are the acceptance evidence. The
  failed reports remain attached to the original runs.
- No release, image publication or live deployment follows from this change.
