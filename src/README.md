# 独立 SRC 提交稿

按“一漏洞一单”拆分：

| 文件 | 问题 |
|---|---|
| `DSH-P1.md` | `workspace-write` 只限制写入，凭据可读、回环可达 |
| `DSH-P2.md` | 可读 browser-session 密钥伪造 Owner Cookie，调用本机 Owner RPC |
| `DSH-P3.md` | `danger-full-access` 下 `plugin_manager` 不触发新审批 |
| `DSH-P4.md` | `auto-review` 活跃根清理写入 `danger-full-access` / `never` |
| `DSH-P5.md` | CUA `revoke()` 不中止活跃句柄，键入原文进入 `operation-prepare` |

建议先提交 `DSH-P2.md`，其余按索引顺序分开提交。每份文稿的“提交人 / 联系方式”在提交前填写。

图片位于 `../screenshots/`，PoC 与原始证据位于 `../pocs/`、`../evidence/`。
完整技术依据和验证边界见 `../SECURITY-REPORT.md`。
