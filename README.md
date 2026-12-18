# DeepSeek Harness 安全边界复核

[中文](README.md) | [English](README.en.md)

学习 DeepSeek Harness 的架构设计时，我注意到 `workspace-write` 沙箱只限制文件写入。沙箱里的进程仍然能读文件、访问本机服务。我顺着这个权限边界往下查，确认了 5 个可以复现的问题。

这次复核针对的是攻击者已经能以同一用户的身份在沙箱里跑命令的场景。影响最直接的是 DSH-P2。如果还能读到 DSH 的数据目录，就能用里面的凭据调用只有 Owner 才能用的只读 RPC。其他问题涉及插件审批、卸载 auto-review 时的清理、撤销 CUA 授权等环节。

课程中的相关内容见[《DeepSeek Harness 架构学习文档》第 12 章](https://cybermaxluo.github.io/deepseek-harness-course/#ch12)。

上游讨论见 [DeepSeek Harness Discussions #15987](https://github.com/deepseek-ai/deepseek-harness/discussions/15987)（2026-12-18，General）。

课程的开源仓库：[cybermaxluo/deepseek-harness-course](https://github.com/cybermaxluo/deepseek-harness-course)。

## 五个发现

| 编号 | 问题 | 验证层级 |
|---|---|---|
| [DSH-P1](src/DSH-P1.md) | `workspace-write` 只限制写入，凭据仍可读，回环网络仍可达 | Seatbelt 沙箱级 |
| [DSH-P2](src/DSH-P2.md) | 可读的 browser-session 密钥可伪造 Owner Cookie，调用 Owner RPC | 真实源码 DSH Web、HTTP/RPC 级 |
| [DSH-P3](src/DSH-P3.md) | `danger-full-access` 下的 `plugin_manager` 变更动作没有新审批 | 工具级 |
| [DSH-P4](src/DSH-P4.md) | `auto-review` 活跃根清理把会话写成 `danger-full-access` / `never` | 集成测试级 |
| [DSH-P5](src/DSH-P5.md) | CUA `revoke()` 不中止当前活跃句柄；输入原文进入 `operation-prepare` | 组件级 |

P2 在隔离实例中实际调用了只读 Owner RPC，并收到了 HTTP 200。P1 验证的是这条路径依赖的沙箱读取边界。P3–P5 的验证止于表中各自的层级。

## 阅读顺序

- [ANALYSIS.md](ANALYSIS.md)：从源码出发的完整复核过程。
- [SECURITY-REPORT.md](SECURITY-REPORT.md)：合并版技术报告，含源码位置、复现命令、原始输出和验证边界。
- [src/](src/)：按“一漏洞一单”写的五份提交稿。
- [PATCHES.md](PATCHES.md)：v6 补丁的应用、复验和回滚步骤。
- [DISCLOSURE.md](DISCLOSURE.md)：披露时间线与当前状态。

## 候选修复

[patches/](patches/) 里有五份可独立应用到 `d87fa15e` 的 v6 补丁，包含代码、测试与配套文档。它们只是在本地验证过的候选修复，**不是**上游已经接受的修改。

在干净基线仓库根目录：

```bash
git apply --check --whitespace=error-all ../deepseek-harness-security-review/patches/*.patch
git apply --whitespace=error-all ../deepseek-harness-security-review/patches/*.patch
```

然后运行 `pnpm install --frozen-lockfile && pnpm run build:artifacts`。完整的前置条件、测试命令和回滚方式见 [PATCHES.md](PATCHES.md)；每份补丁的改动范围见 [patches/README.md](patches/README.md)。

我独立复跑了 typecheck、全仓 lint、构建门禁、受影响测试和 macOS Seatbelt e2e；结果和没跑的项目都记在 [patches/INDEPENDENT-VERIFICATION-2026-12-18.md](patches/INDEPENDENT-VERIFICATION-2026-12-18.md)。

## 威胁模型与检查边界

复核范围仅限同用户、本地隔离环境，不涉及远程未认证入口。P1 使用与生产相同的 Seatbelt 规则，但没有走完整 Agent 工具调用链；P2 只调用了只读端点；P3–P5 使用仓库测试夹具。

这不是 DeepSeek 官方项目。上游仓库在 `d87fa15e` 时没有 `SECURITY.md`，README 和 CONTRIBUTING 都写明 bug 通过 GitHub Discussions 提交。

## 许可

本仓库的原创文档与脚本采用 MIT 许可。补丁中来自 DeepSeek Harness 的代码沿用其 MIT 许可，见 [LICENSE-DSH](LICENSE-DSH)。引用或再发布时请保留原仓库与上游项目的链接。
