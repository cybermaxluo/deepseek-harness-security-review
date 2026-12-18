# 应用并复验 v6 补丁

v6 是针对 `deepseek-harness` `d87fa15e` 的候选修复，包含五个可以单独应用的邮件补丁。补丁从修复目录的未提交工作树导出，因此邮件首部是占位 hash；它们不是上游 commit。

## 1. 准备干净基线

准备一份 `d87fa15e` 的干净 clone 或 worktree。不要在已有未提交修改的目录里执行。

```sh
git clone https://github.com/deepseek-ai/deepseek-harness.git
cd deepseek-harness
git checkout --detach d87fa15ef2c744cab21b4684eb7bd3d882c36a39
git status --porcelain   # 应为空
```

本仓库假设位于它的同级目录：

```text
deepseek-harness/
deepseek-harness-security-review/
```

要求 Node v24.24.0、pnpm 11.28.5。不同平台的依赖按仓库 `CONTRIBUTING` 准备。

## 2. 应用补丁

先检查，再应用：

```sh
git apply --check --whitespace=error-all ../deepseek-harness-security-review/patches/*.patch
git apply --whitespace=error-all ../deepseek-harness-security-review/patches/*.patch
```

五份补丁按编号依次是：

1. `0001-fix-sandbox-isolate-network-and-sensitive-read-roots.patch`（`DSH-P1`）
2. `0002-fix-auth-enforce-strict-browser-cookie-allowlist-and.patch`（`DSH-P2`）
3. `0003-fix-plugin-manager-require-unconditional-approval-fo.patch`（`DSH-P3`）
4. `0004-fix-auto-review-fail-closed-to-confined-preset-on-li.patch`（`DSH-P4`）
5. `0005-fix-cua-default-ui-cua.enabled-to-false-abort-active.patch`（`DSH-P5`）

也可以只应用一份。每份都能单独通过 `git apply --check`：

```sh
git apply ../deepseek-harness-security-review/patches/0002-fix-auth-enforce-strict-browser-cookie-allowlist-and.patch
```

改动范围较大（v6 合计 124 个文件，包含测试、快照、升级说明和目录）。`patches/README.md` 记录了每项改了什么，以及 v2–v6 的复审过程。旧版本 v2–v5 不在此目录，请不要叠加。

## 3. 安装与构建

```sh
pnpm install --frozen-lockfile
pnpm run build:artifacts
```

v6 同时改了客户端产物与文档目录。若要在本地启动 Web：

```sh
DSH_HOME="$HOME/.dsh-review-home" pnpm dsh web --port 13086 --no-open
```

`DSH_HOME` 请使用一次性目录，并在开始时确认它不存在。`pnpm dsh web` 需要先完成 `build:artifacts`，否则会遇到缺少 client bundle 的启动错误。

## 4. 快速检查

```sh
pnpm run typecheck
pnpm run lint
pnpm run build:check
pnpm run doc-sync
pnpm run hygiene
pnpm run verify-config-catalog
pnpm exec tsx scripts/verify-no-unknown-casts.ts
pnpm exec tsx scripts/verify-export-jsdoc.ts
git diff --check
```

## 5. 跑测试

受影响包的完整入口见 [patches/README.md](patches/README.md)。最小集可以这样跑：

```sh
pnpm exec vitest run \
  packages/sandbox/sandbox-local/tests/local.spec.ts \
  packages/util/bwrap/tests/bwrap.spec.ts \
  packages/shell/shell-env/tests/shell-env.spec.ts \
  packages/host/authentication-token/tests/ \
  packages/boot/plugin-manager/tests/tools.spec.ts \
  packages/interaction/permission-presets/tests/ \
  packages/experimental/auto-review/tests/auto-review.spec.ts \
  packages/computer-use/cua/tests/application-access.spec.ts \
  packages/computer-use/cua-macos/tests/provider-lifecycle.spec.ts

pnpm exec vitest run --config vitest.e2e.config.ts --retry=0 \
  packages/sandbox/sandbox-local/tests/seatbelt.e2e.ts \
  packages/shell/bash-sandbox/tests/seatbelt.e2e.ts
```

macOS 上跑的是 Seatbelt 内核测试。Linux 的 Landlock 与 Bubblewrap、Windows ACL 需要各自平台的环境，不能拿 macOS 的结果代替。

## 6. 已经验证的结果

2026-12-18 的独立复验：

| 检查 | 结果 |
|---|---|
| 补丁 | 5/5 可独立应用到 `d87fa15e`；按序应用 124 个文件与修复目录逐字节一致 |
| typecheck | 5/5 gates |
| 全仓 lint | 0 warnings，0 errors（8823 files，111 rules） |
| build:artifacts / build:check | 9/9 / 2/2 |
| doc-sync / hygiene | 44/44 / 34/34 |
| 主测试矩阵 | 26 files，720/720 |
| CUA 整包 | 31 files，976/976 |
| 扩展组 | 16 files passed，450 passed，8 skipped |
| macOS Seatbelt e2e | 17/17 |
| 配置目录、类型断言、JSDoc | 通过 |

补丁后的 PoC 复测：

- Path1：`workspaceWritable=true`、`writeDshHomeDenied=true`、`credentialReadDenied=true`、`loopbackBlocked=true`。
- Path2：默认情况下 `.credentials.yaml` 不再保存 browser-session 密钥。强制 `persistentSecret: true` 模拟密钥泄露时，伪造 Cookie 仍是 `401`，真实 launch token 登录仍是 `200`。
- Path3–Path5：更新后的 fail-closed 断言全部通过。

原始记录见 [patches/INDEPENDENT-VERIFICATION-2026-12-18.md](patches/INDEPENDENT-VERIFICATION-2026-12-18.md) 和 `evidence/v6-*`。

本轮没有复跑 Windows、Linux Landlock/Bubblewrap 和 Playwright Web 回放。这些仍是验证边界。

## 7. 回滚

在临时 clone 中验证时，直接丢弃修改：

```sh
git checkout -- .
```

如果要在已有仓库里撤销，先确认不会覆盖你自己的改动；或者使用 `git apply -R` 按相反顺序卸载这五份补丁。
