# 披露记录

- **2026-12-17**：在 macOS 26.5.1 上对 `deepseek-ai/deepseek-harness` 的 `d87fa15e` 完成五条路径的本地动态复核。验证未使用真实用户凭据，也未向真实桌面发送输入。
- **2026-12-18**：完成 v6 候选补丁与独立复验。补丁与验证结果进入本仓库。
- **2026-12-18**：向 DeepSeek Harness 的官方 GitHub Discussions 提交安全复核帖：[Security review: five local boundary failures in 0.3.0-rc.3 (d87fa15e) #15987](https://github.com/deepseek-ai/deepseek-harness/discussions/15987)。

上游仓库在复核时没有 `SECURITY.md`，并且关闭了 Issues。README 和 CONTRIBUTING 要求通过 GitHub Discussions 提交反馈或 bug 报告，所以这里通过 Discussions 提交。帖子不是厂商确认的安全公告；在维护者回复前，不应把五条路径写成已确认漏洞、CVE 或已修复状态。

本仓库是独立研究记录，不是 DeepSeek 官方项目。
