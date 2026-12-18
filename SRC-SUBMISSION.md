# SRC 提交索引（每漏洞一单）

本目录把五个问题拆成五份独立提交稿，避免一份报告混合多个漏洞。每份文稿都包含：提交信息、摘要、前置条件、复现环境、复现步骤、请求/参数、实际结果、真实截图、影响、修复建议和验证边界。

| 建议提交顺序 | 独立文稿 | 建议等级 | 验证级别 |
|---|---|---|---|
| 1 | [`src/DSH-P2.md`](src/DSH-P2.md)（主报告） | High | 真实源码 DSH Web + HTTP/RPC |
| 2 | [`src/DSH-P1.md`](src/DSH-P1.md) | Critical（课程表） | Seatbelt 沙箱 |
| 3 | [`src/DSH-P3.md`](src/DSH-P3.md) | High | 工具级 |
| 4 | [`src/DSH-P4.md`](src/DSH-P4.md) | High | 集成测试级 |
| 5 | [`src/DSH-P5.md`](src/DSH-P5.md) | MED-HIGH | 组件级 |

建议先提交 DSH-P2，并把 DSH-P1 作为其读链前提在 DSH-P2 中引用；按 SRC 平台要求，也可以把 DSH-P1 单独提交。每份文件顶部的“提交人 / 联系方式”需要在提交前填写。

格式参考 HackerOne 的报告要求（漏洞是什么、复现步骤、攻击者影响、附件证据）和补天平台的报告规范（漏洞归属、完整复现过程、数据包/PoC、验证截图）。这些是按“一漏洞一单”整理的公开稿。

- HackerOne: https://docs.hackerone.com/en/articles/8473994-submitting-reports
- 补天平台报告规范: https://lixiang.butian.net/Article/content/id/691

真实窗口截图在 [`screenshots/`](screenshots/)：Terminal 截图只保留内容区域，裁去了标题栏中的用户名/主机名和空白；DSH Web 截图是真实 Chrome 窗口，使用独立的一次性 profile 和回环地址 `127.0.0.1:13086`，没有其他标签页或桌面区域。

验证边界、所有源码位置和完整证据索引见 [`SECURITY-REPORT.md`](SECURITY-REPORT.md) 与 [`README.md`](README.md)。
把五条路径放在一个叙事里的阅读版见 [`ANALYSIS.md`](ANALYSIS.md)。

> 上游仓库当时没有 `SECURITY.md`，README 和 CONTRIBUTING 都写明 bug 通过 GitHub Discussions 提交。官方沟通状态见 [`DISCLOSURE.md`](DISCLOSURE.md)。
