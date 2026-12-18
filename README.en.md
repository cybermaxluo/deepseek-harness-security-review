# DeepSeek Harness security boundary review

[中文](README.md) | [English](README.en.md)

I ran into these issues while studying the DSH architecture. I was writing chapter 6 of the [DeepSeek Harness Architecture Learning Document](https://cybermaxluo.github.io/deepseek-harness-course/) and wanted to pin down what `workspace-write` actually confines. After reading `seatbeltProfileArgs()`, I tried the rule against a disposable `DSH_HOME`: writes to `$DSH_HOME` were denied, but `.credentials.yaml` was still readable and `127.0.0.1` was reachable.

`browser-auth.ts` then led me to the 32-byte HMAC key. With that key and a random nonce I signed a `v1` cookie that had never been issued before. DSH accepted it as a new owner login. No cookie and a bad signature both returned 401; this cookie returned 200. That completed a path from a confined sandbox to an owner-only read RPC.

This repository collects all five findings, the raw output, terminal and browser screenshots, and the v6 patch set I wrote for the same baseline. Severity values follow the suggested levels in the course's risk table; they are not official ratings.

Official discussion: [DeepSeek Harness Discussions #15987](https://github.com/deepseek-ai/deepseek-harness/discussions/15987) (2026-12-18, General).

Course repository: [cybermaxluo/deepseek-harness-course](https://github.com/cybermaxluo/deepseek-harness-course).

## The five findings

| ID | Finding | Evidence level |
|---|---|---|
| [DSH-P1](src/DSH-P1.md) | `workspace-write` blocks writes only; credentials remain readable and loopback networking remains open | Seatbelt sandbox |
| [DSH-P2](src/DSH-P2.md) | The readable browser-session key forges an owner cookie and reaches an owner RPC | Real source-built DSH Web, HTTP/RPC |
| [DSH-P3](src/DSH-P3.md) | Mutating `plugin_manager` actions get no fresh approval in `danger-full-access` | Tool level |
| [DSH-P4](src/DSH-P4.md) | `auto-review` live-root cleanup writes `danger-full-access` / `never` into the session | Integration level |
| [DSH-P5](src/DSH-P5.md) | CUA `revoke()` leaves active handles running; typed text enters `operation-prepare` | Component level |

Only P2 goes from reading a real credential file to an actual HTTP 200. P1 is the prerequisite that exposes the key. P3, P4 and P5 sit in approval, lifecycle and revocation logic respectively; they do not complete an end-to-end exploit chain from a sandbox command to a malicious action. All checks used a disposable `DSH_HOME`, a disposable workspace and loopback ports on `127.0.0.1`.

## Where to read

- [ANALYSIS.md](ANALYSIS.md) — the long-form account, starting from the source.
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

Then run `pnpm install --frozen-lockfile && pnpm run build:artifacts`. See [PATCHES.md](PATCHES.md) for prerequisites, test commands and rollback; [patches/README.md](patches/README.md) lists what each patch changes. My independent verification is in [patches/INDEPENDENT-VERIFICATION-2026-12-18.md](patches/INDEPENDENT-VERIFICATION-2026-12-18.md).

## Scope and limits

This is a same-user, local review. It is not an unauthenticated remote attack. P1 uses the same Seatbelt rule as production but not a complete agent call path. P2 calls only a read-only endpoint. P3–P5 use repository test fixtures. No real user credentials, real API keys or real desktop input were used.

This is not a DeepSeek project. At `d87fa15e` the upstream repository had no `SECURITY.md`, and its Issues were disabled. README and CONTRIBUTING direct bug reports to GitHub Discussions.

## License

Original documents and scripts are MIT licensed. Code taken from DeepSeek Harness in the patches remains under its MIT license; see [LICENSE-DSH](LICENSE-DSH).
