# DeepSeek Harness 安全边界复核

[中文](README.md) | [English](README.en.md)

我在写自己的[《DeepSeek Harness 架构学习文档》](https://cybermaxluo.github.io/deepseek-harness-course/)时发现了这些问题。第 6 章要讲 `workspace-write` 沙箱的边界，我去读了 `seatbeltProfileArgs()`，并在一个临时 `DSH_HOME` 里照它的规则试了一遍。写 `$DSH_HOME` 被拒了；可同一个进程还是能读 `$DSH_HOME/.credentials.yaml`，也能连 `127.0.0.1`。

再往后看认证代码，我才发现这份 `.credentials.yaml` 里还有 `client-connection/browser-session` 的 32 字节 HMAC 密钥。用这个密钥给一份带随机 nonce 的 `v1` Cookie 签名，DSH 会把它当成一次新的浏览器登录，有了它就能调用 Owner-only 的只读 RPC。不带 Cookie 或带错误签名时，服务端返回 401；伪造的 Cookie 返回 200。

仓库里放着这次复核的全套材料：五条路径的复现脚本、原始输出、终端和浏览器窗口截图，以及我后来写的 v6 修复补丁。文中的严重级别沿用课程风险表的建议分级，不是厂商的正式结论。

官方讨论帖：[DeepSeek Harness Discussions #15987](https://github.com/deepseek-ai/deepseek-harness/discussions/15987)（2026-12-18，General）。

课程的开源仓库：[cybermaxluo/deepseek-harness-course](https://github.com/cybermaxluo/deepseek-harness-course)。

## 五个问题

| 编号 | 问题 | 验证层级 |
|---|---|---|
| [DSH-P1](src/DSH-P1.md) | `workspace-write` 只限制写入，凭据仍可读，回环网络仍可达 | Seatbelt 沙箱级 |
| [DSH-P2](src/DSH-P2.md) | 可读的 browser-session 密钥可伪造 Owner Cookie，调用 Owner RPC | 真实源码 DSH Web、HTTP/RPC 级 |
| [DSH-P3](src/DSH-P3.md) | `danger-full-access` 下的 `plugin_manager` 变更动作没有新审批 | 工具级 |
| [DSH-P4](src/DSH-P4.md) | `auto-review` 活跃根清理把会话写成 `danger-full-access` / `never` | 集成测试级 |
| [DSH-P5](src/DSH-P5.md) | CUA `revoke()` 不中止当前活跃句柄；输入原文进入 `operation-prepare` | 组件级 |

只有 P2 从读取真实凭据一路走到了 HTTP 200；P1 是它读到密钥的前提。P3、P4、P5 分别涉及审批、生命周期和授权撤销，都没有再往下做到从沙箱命令到恶意操作的端到端攻击。动态验证都使用一次性 `DSH_HOME`、一次性 workspace 和 `127.0.0.1` 回环端口。

## 阅读顺序

- [ANALYSIS.md](ANALYSIS.md)：完整长文，从读源码、试 `workspace-write` 一路写下来。
- [SECURITY-REPORT.md](SECURITY-REPORT.md)：合并版技术报告，含源码位置、复现命令、原始输出和验证边界。
- [src/](src/)：按“一漏洞一单”写的五份提交稿。
- [PATCHES.md](PATCHES.md)：v6 补丁的应用、复验和回滚步骤。
- [DISCLOSURE.md](DISCLOSURE.md)：披露时间线与当前状态。

## 修复补丁

[patches/](patches/) 里有五份可独立应用到 `d87fa15e` 的 v6 补丁，包含代码、测试与配套文档。它们只是在本地验证过的候选修复，**不是**上游已经接受的修改。

在干净基线仓库根目录：

```bash
git apply --check --whitespace=error-all ../deepseek-harness-security-review/patches/*.patch
git apply --whitespace=error-all ../deepseek-harness-security-review/patches/*.patch
```

然后运行 `pnpm install --frozen-lockfile && pnpm run build:artifacts`。完整的前置条件、测试命令和回滚方式见 [PATCHES.md](PATCHES.md)；每份补丁的改动范围见 [patches/README.md](patches/README.md)。

我这轮跑了 typecheck、全仓 lint、构建门禁、受影响测试和 macOS Seatbelt e2e；结果和没跑的项目都记在 [patches/INDEPENDENT-VERIFICATION-2026-12-18.md](patches/INDEPENDENT-VERIFICATION-2026-12-18.md)。

## 范围与限制

这是同用户、本地隔离环境中的复核，不是远程未认证攻击。P1 使用与生产相同的 Seatbelt 规则，但没有走完整 Agent 工具调用链；P2 只调用了只读端点；P3–P5 使用仓库测试夹具。没有使用真实用户凭据、真实 API Key，也没有向真实桌面发送输入。

这不是 DeepSeek 官方项目。上游仓库在 `d87fa15e` 时没有 `SECURITY.md`，README 和 CONTRIBUTING 都写明 bug 通过 GitHub Discussions 提交。

## 许可

本仓库的原创文档与脚本采用 MIT 许可。补丁中来自 DeepSeek Harness 的代码沿用其 MIT 许可，见 [LICENSE-DSH](LICENSE-DSH)。引用或再发布时请保留原仓库与上游项目的链接。
