# DeepSeek Harness security boundary review

[中文](README.md) | [English](README.en.md)

In December 2026, while writing the security chapter of the [DeepSeek Harness Architecture Learning Document](https://cybermaxluo.github.io/deepseek-harness-course/), I came across the `workspace-write` sandbox boundary: it only limits file writes, not reads or local networking. I followed the related permission paths in the same-user setting and confirmed five reproducible issues.

None of these is a remote unauthenticated vulnerability. The attacker first needs to run commands in a same-user sandbox process; DSH-P2 also needs the DSH data directory to be readable. DSH-P2 has the most direct impact: starting from a credential file, it reaches an RPC that only the owner may call. The other three sit in plugin approval, auto-review unload cleanup and CUA revocation.

Checks ran in isolated environments. No real credentials, API keys or desktop input were used. Severity values follow the suggested levels in the course's risk table; they are not official ratings.

Official discussion: [DeepSeek Harness Discussions #15987](https://github.com/deepseek-ai/deepseek-harness/discussions/15987) (2026-12-18, General).

Course repository: [cybermaxluo/deepseek-harness-course](https://github.com/cybermaxluo/deepseek-harness-course).

## Findings

| ID | Finding | Evidence level |
|---|---|---|
| [DSH-P1](src/DSH-P1.md) | `workspace-write` blocks writes only; credentials remain readable and loopback networking remains open | Seatbelt sandbox |
| [DSH-P2](src/DSH-P2.md) | The readable browser-session key forges an owner cookie and reaches an owner RPC | Real source-built DSH Web, HTTP/RPC |
| [DSH-P3](src/DSH-P3.md) | Mutating `plugin_manager` actions get no fresh approval in `danger-full-access` | Tool level |
| [DSH-P4](src/DSH-P4.md) | `auto-review` live-root cleanup writes `danger-full-access` / `never` into the session | Integration level |
| [DSH-P5](src/DSH-P5.md) | CUA `revoke()` leaves active handles running; typed text enters `operation-prepare` | Component level |

Only P2 goes from reading a real credential file to an actual HTTP 200. P1 is the prerequisite that exposes the key. P3, P4 and P5 sit in approval, lifecycle and revocation logic respectively; they do not complete an end-to-end exploit chain from a sandbox command to a malicious action.

## Where to read

- [ANALYSIS.md](ANALYSIS.md) — the full review, starting from the source.
- [SECURITY-REPORT.md](SECURITY-REPORT.md) — combined technical report with source lines, commands, raw output and limits.
- [src/](src/) — one report per finding.
- [PATCHES.md](PATCHES.md) — how to apply, verify and roll back the v6 patches.
- [DISCLOSURE.md](DISCLOSURE.md) — disclosure timeline and current status.

The detailed reports, analysis and patch guide are currently written in Chinese. This file and the main README are the English entry points.

## Candidate fixes

[patches/](patches/) contains five v6 patches that apply independently to `d87fa15e`, including code, tests and related docs. They are candidate fixes tested locally. They have not been accepted upstream.

From the root of a clean baseline checkout:

```bash
git apply --check --whitespace=error-all ../deepseek-harness-security-review/patches/*.patch
git apply --whitespace=error-all ../deepseek-harness-security-review/patches/*.patch
```

Then run `pnpm install --frozen-lockfile && pnpm run build:artifacts`. See [PATCHES.md](PATCHES.md) for prerequisites, test commands and rollback; [patches/README.md](patches/README.md) lists what each patch changes. I ran the typecheck, repo-wide lint, build gates, affected tests and macOS Seatbelt e2e myself. Results and gaps are in [patches/INDEPENDENT-VERIFICATION-2026-12-18.md](patches/INDEPENDENT-VERIFICATION-2026-12-18.md).

## Threat model and verification scope

The scope is limited to a same-user, local isolated environment; no unauthenticated remote entry point is included. P1 uses the same Seatbelt rule as production but not a complete agent call path. P2 calls only a read-only endpoint. P3–P5 use repository test fixtures.

This is not a DeepSeek project. At `d87fa15e` the upstream repository had no `SECURITY.md`, and its Issues were disabled. README and CONTRIBUTING direct bug reports to GitHub Discussions.

## License

Original documents and scripts are MIT licensed. Code taken from DeepSeek Harness in the patches remains under its MIT license; see [LICENSE-DSH](LICENSE-DSH).
