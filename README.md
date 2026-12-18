# DeepSeek Harness 安全边界复核

2026-12-17，我在 DeepSeek Harness（DSH）`v0.3.0-rc.3`（`d87fa15e`）上做了一次本地安全复核。起点是一个普通的 `workspace-write` 会话：它可以写工作区，却写不了 `$DSH_HOME`。但同一进程仍然能读 `$DSH_HOME/.credentials.yaml`，也能访问 `127.0.0.1`。

继续沿这条线，可以读到 `client-connection/browser-session` 的 32 字节 HMAC 签发密钥，用随机 nonce 造一枚此前不存在的 `v1` Cookie，再以 `principal.kind = owner` 的身份调用 Owner-only 的只读 RPC。无 Cookie 与错误签名都是 `401`，伪造 Cookie 得到 `200`。

这里记录了这次复核的五条风险路径、可重复的 PoC、真实终端与浏览器窗口截图，以及针对同一基线的 v6 修复补丁。五条路径的严重度是课程风险表中的建议分级，不是厂商的正式评级。

官方沟通帖：[DeepSeek Harness Discussions #15987](https://github.com/deepseek-ai/deepseek-harness/discussions/15987)（2026-12-18，General）。

配套课程：[DeepSeek Harness 架构学习文档](https://cybermaxluo.github.io/deepseek-harness-course/)（[源码仓库](https://github.com/cybermaxluo/deepseek-harness-course)）。

## 五个问题

| 编号 | 问题 | 原始验证 |
|---|---|---|
| [DSH-P1](src/DSH-P1.md) | `workspace-write` 只限制写入，凭据仍可读，回环网络仍可达 | Seatbelt 沙箱级 |
| [DSH-P2](src/DSH-P2.md) | 可读的 browser-session 密钥可伪造 Owner Cookie，调用 Owner RPC | 真实源码 DSH Web、HTTP/RPC 级 |
| [DSH-P3](src/DSH-P3.md) | `danger-full-access` 下的 `plugin_manager` 变更动作没有新审批 | 工具级 |
| [DSH-P4](src/DSH-P4.md) | `auto-review` 活跃根清理把会话写成 `danger-full-access` / `never` | 集成测试级 |
| [DSH-P5](src/DSH-P5.md) | CUA `revoke()` 不中止当前活跃句柄；输入原文进入 `operation-prepare` | 组件级 |

只有 P2 从真实凭据读取走完了 HTTP 200。P1 是它拿到密钥的前提。P3、P4、P5 分别落在审批、生命周期和授权撤销上，没有完成从沙箱命令到最终恶意操作的端到端攻击。所有验证都在一次性 `DSH_HOME`、一次性 workspace 与 `127.0.0.1` 回环端口上完成。

## 阅读顺序

- [ANALYSIS.md](ANALYSIS.md)：从源码出发的完整叙事，先看这篇。
- [SECURITY-REPORT.md](SECURITY-REPORT.md)：合并版技术报告，含源码行号、复现命令、原始输出和验证边界。
- [src/](src/)：按“一漏洞一单”拆开的五份提交稿。
- [PATCHES.md](PATCHES.md)：v6 补丁的安装、复验与回滚步骤。
- [DISCLOSURE.md](DISCLOSURE.md)：披露时间线与当前状态。

## 修复补丁

[patches/](patches/) 里有五份可独立应用到 `d87fa15e` 的 v6 补丁，包含代码、测试与配套文档。它们只是在本地验证过的候选修复，**不是**上游已经接受的修改。

在干净基线仓库根目录：

```bash
git apply --check --whitespace=error-all ../deepseek-harness-security-review/patches/*.patch
git apply --whitespace=error-all ../deepseek-harness-security-review/patches/*.patch
```

然后运行 `pnpm install --frozen-lockfile && pnpm run build:artifacts`。完整的前置条件、测试命令和回滚方式见 [PATCHES.md](PATCHES.md)；每份补丁的改动范围见 [patches/README.md](patches/README.md)。

本轮独立复核主要覆盖 typecheck、全仓 lint、构建门禁、受影响测试和 macOS Seatbelt e2e。结果和没跑的项目都记在 [patches/INDEPENDENT-VERIFICATION-2026-12-18.md](patches/INDEPENDENT-VERIFICATION-2026-12-18.md)。

## 验证边界

这是同用户、本地隔离环境中的复核，不是远程未认证攻击。P1 使用与生产相同的 Seatbelt 规则，但没有走完整 Agent 工具调用链；P2 只调用了只读端点；P3–P5 使用仓库测试夹具。没有使用真实用户凭据、真实 API Key，也没有向真实桌面发送输入。

这不是 DeepSeek 官方项目。上游仓库在 `d87fa15e` 时没有 `SECURITY.md`，README 和 CONTRIBUTING 都写明 bug 通过 GitHub Discussions 提交。

## 许可

本仓库的原创文档与脚本采用 MIT 许可。补丁中来自 DeepSeek Harness 的代码沿用其 MIT 许可，见 [LICENSE-DSH](LICENSE-DSH)。引用或再发布时请保留原仓库与上游项目的链接。
