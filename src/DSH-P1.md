# DSH-P1：`workspace-write` 只限制写入，凭据仍可读且回环网络可达

## 提交信息

| 字段 | 内容 |
|---|---|
| 报告标题 | DeepSeek Harness `workspace-write` 沙箱只限制文件写入，未隔离凭据读取与回环网络 |
| 漏洞类型 | 沙箱隔离不完整 / 敏感信息泄露 / 本地权限边界 |
| 建议等级 | Critical（课程风险表；待维护者复核） |
| 影响产品 | `deepseek-ai/deepseek-harness` |
| 影响版本 | `v0.3.0-rc.3`，commit `d87fa15ef2c744cab21b4684eb7bd3d882c36a39` |
| 验证平台 | macOS 26.5.1 arm64，Node v24.24.0 |
| 验证日期 | 2026-12-17 |
| 验证状态 | 已动态验证（Seatbelt 沙箱级） |
| 提交人 / 联系方式 | 待填写 |

## 一、漏洞摘要

`workspace-write` 的 Seatbelt 配置为 `(allow default) (deny file-write*)`，只对文件写入加上白名单，没有拒绝读取 `$DSH_HOME/.credentials.yaml` 等用户可读文件，也没有阻断回环 HTTP。默认沙箱内的命令因此可以读取敏感凭据并访问 `127.0.0.1` 服务。

该保护强弱取决于威胁模型：DSH 的 `SAFETY.md` 明确声明沙箱不是不可信工作负载的唯一安全隔离；但如果部署方把 `workspace-write` 当作完整沙箱，这是实际缺口。它同时是 DSH-P2 能读取浏览器会话签发密钥的前提。

## 二、前置条件

1. 攻击者已能在同一用户的 `workspace-write` 沙箱内执行命令。
2. 敏感文件在当前用户下可读，例如 `$DSH_HOME/.credentials.yaml`。
3. 本机有可访问的回环服务，或沙箱允许访问外部网络。

## 三、复现环境

```text
源码：deepseek-harness/，HEAD d87fa15e
源码版本：0.3.0-rc.3
隔离 DSH_HOME：$HOME/.dsh-path1-verify-home-src（0700，一次性）
目标 workspace：/tmp/dsh-path1-workspace
回环服务：python3 -m http.server 18999 --bind 127.0.0.1
```

按仓库源码构建后启动隔离源码实例：

```sh
cd deepseek-harness
pnpm install --frozen-lockfile
pnpm run build:artifacts
DSH_HOME="$HOME/.dsh-path1-verify-home-src" pnpm dsh web --port 13086 --no-open
```

## 四、复现步骤

1. 启动本地回环 HTTP 服务：`python3 -m http.server 18999 --bind 127.0.0.1`。
2. 在宿主创建并检查隔离 `DSH_HOME`；它位于 `$HOME` 下，不在 `workspace-write` 的可写根内。
3. 运行 PoC：

```sh
DSH_HOME="$HOME/.dsh-path1-verify-home-src" \
  node pocs/path1-sandbox-boundary.mjs --summary
```

4. 查看脚本对宿主可写性、沙箱写入、凭据读取和 HTTP 状态的输出。

## 五、关键配置

`packages/sandbox/sandbox-local/src/profiles.ts` 生成的核心策略：

```lisp
(version 1)
(allow default)
(deny file-write*)
(allow file-write* (literal "/dev/null"))
(allow file-write* (subpath "<writable-root>") ...)
```

可写根来自 `packages/sandbox/sandbox/src/roots.ts`：workspace、额外可写目录、`/tmp` 和用户临时目录；没有 read deny 或 network deny 规则。`packages/shell/shell-env/src/index.ts:164-168` 还会向受管 shell 注入 `DSH_HOME`。

Linux 侧 `packages/util/bwrap/src/index.ts:37-43` 使用 `--ro-bind / /` 且未设置 `--unshare-net`；Windows ACL 源码也注明只限制写入。本轮只在 macOS 上做了动态验证。

## 六、实际结果

`--summary` 输出：

```text
workspace_writable=true
write_dsh_home_denied=true
credential_readable=true
loopback_http=200
write_error=Operation not permitted
verdict=workspace-write blocks writes outside its roots, but the credential file is readable and loopback HTTP is reachable
```

其他对照结果：

```json
{
  "hostCanWriteOutsideRoots": true,
  "dshHomeOutsideWritableRoots": true,
  "writeDshHomeDenied": true,
  "credentialReadable": true,
  "loopbackReachable": true
}
```

真实 Terminal 窗口截图（仅保留内容区域，已裁去标题栏和空白）：

![DSH-P1 真实 Terminal 窗口截图](../screenshots/path1-terminal.png)

## 七、影响

- 沙箱内的受控命令可读取 `$DSH_HOME/.credentials.yaml`、项目 `.env`、SSH/云凭据等用户可读文件。
- 可以访问回环 HTTP/RPC，或通过允许的网络外联传输数据。
- 读取 `client-connection/browser-session` 密钥后，可串联 DSH-P2 的 Owner Cookie 伪造链。

## 八、修复建议

1. 对 `$DSH_HOME`、`~/.ssh`、`~/.aws`、`~/.gnupg`、项目 `.env` 等敏感路径增加读拒绝，或把这些资源移出沙箱可达范围。
2. 默认隔离出网和回环访问，按需使用审计过的代理。
3. 不向沙箱 shell 注入 `DSH_HOME`，降低凭据位置被直接发现的概率。
4. 文档和 UI 不应把 `workspace-write` 描述为读取/网络安全隔离。

## 九、复现材料

- `pocs/path1-sandbox-boundary.mjs`
- `evidence/path1.json`
- `screenshots/path1-terminal.png`
- 原始 vitest / stdout 记录和源码位置见 `SECURITY-REPORT.md`。

## 十、验证边界

- 验证使用按 `seatbeltProfileArgs()` 规则生成的 Seatbelt 配置，未经过完整 Agent 工具调用链。
- 只对 macOS 做了动态验证；Linux/Windows 的对应源码已核读，但未动态验证。
- 没有读取或输出真实用户凭据；测试 DSH_HOME 和临时目录已删除。
