# DeepSeek Harness（d87fa15e）安全复核报告

| 项目 | 内容 |
|---|---|
| 目标版本 | `v0.3.0-rc.3`，commit `d87fa15ef2c744cab21b4684eb7bd3d882c36a39` |
| 验证平台 | macOS 26.5.1，arm64，Node v24.24.0 |
| 验证日期 | 2026-12-17 |
| 状态 | 已完成本地隔离环境的动态复核；这是公开研究记录，官方沟通时间线见 [DISCLOSURE.md](DISCLOSURE.md) |
| 报告用途 | 供 DeepSeek Harness 维护者与独立读者复核影响、修复和回归 |

> 本文是合并技术附录，不直接作为一条 SRC 漏洞提交。按“一漏洞一单”拆分的提交稿见 `SRC-SUBMISSION.md` 索引下的 `src/DSH-P1.md` … `src/DSH-P5.md`。

> 本报告中的 PoC 运行在本机一次性 `DSH_HOME`、一次性 workspace 和 `127.0.0.1` 回环端口上。没有使用真实用户凭据，没有安装插件，没有分配无沙箱终端，也没有向真实桌面发送输入。测试结束后，临时实例、目录和注入密钥均已删除。报告与截图不包含真实密钥或 Cookie。

## 1. 给维护者的摘要

在 `d87fa15e` 中，`workspace-write` 的实现只约束文件写入。沙箱进程仍能读取整个用户可读文件树（包括 DSH 自己的 `.credentials.yaml`），同时可以访问网络与回环接口。`client-connection/browser-session` 的 HMAC 签发密钥以明文保存在该文件中；拿到密钥后，可以构造一枚此前不存在的 `v1` Cookie。`TokenLogins.admit()` 查不到该随机 nonce 对应的吊销记录，会将其接纳为新的登录，并创建 `principal.kind = owner` 的 Peer。

已在独立的源码实例上跑通到 Owner 级只读 RPC：无 Cookie 与错误签名都是 401，用 `.credentials.yaml` 中的 32 字节密钥与随机 nonce 构造的 Cookie 调用 `/api/permissionPresets/catalog` 返回 200，`result.ok === true`。这使“沙箱内能执行代码”可以进一步转成宿主 DSH 控制面的 Owner 权限。该链不要求攻击者预先掌握真实用户凭据，但要求其已经能在同一用户的沙箱进程中执行命令；它不是远程未认证攻击。

其余四条路径也做了动态复核，但验证边界不同：路径 1 通过 Seatbelt 沙箱实测；路径 3、4、5 通过仓库中的真实实现和测试夹具完成工具级/集成级复核，没有安装真实插件或向真实桌面发送输入。详见第 4 节的边界说明。

```text
本地隔离实例
  WORKSPACE-WRITE 沙箱进程
    └─ 读 $DSH_HOME/.credentials.yaml
        └─ client-connection/browser-session.secret   (32 bytes)
            └─ 随机 nonce → v1 Cookie
                └─ 127.0.0.1 Web/RPC
                    └─ TokenLogins.admit() → allowed
                        └─ principal.kind = owner
                            └─ owner-only 只读 RPC → HTTP 200
```

## 2. 发现总览

严重度沿用课程第 6 章的风险表，属于本报告的建议分级，不是厂商的正式评级。

| ID | 路径 | 建议等级 | 动态验证 | 结论 |
|---|---|---|---|---|
| DSH-P1 | 写沙箱不限制读与回环网络 | CRITICAL | Seatbelt 沙箱级 | 写 `$DSH_HOME` 被拒；读凭据成功；回环 HTTP 200 |
| DSH-P2 | 读取签发密钥，伪造 Owner Cookie，调用本机 RPC | HIGH | HTTP / RPC 级 | 401 / 401 / 200；`result.ok === true` |
| DSH-P3 | `danger-full-access` 下 `plugin_manager` 不再询问 | HIGH | 工具级 | `set_plugin` 成功；`approval/request` 0 次 |
| DSH-P4 | `auto-review` 活跃根清理写入 `danger-full-access` | HIGH | 集成测试级 | 清理后预设为 `danger-full-access`，审批为 `never` |
| DSH-P5 | `revoke()` 后旧句柄仍可执行，键入原文进入事件 | MED-HIGH | 组件级 | 旧 handle 仍可 `run()`；`typeText`/`paste` 原文进入事件 |

其中 DSH-P2 是本轮最完整的一条链：从读取真实生成的凭据文件开始，到实际发送伪造 Cookie，再到调用真实网关并拿到 Owner-only 只读接口的 200 响应。DSH-P1 是这条链能够读取密钥的前提之一。P3、P4、P5 证明了另外三个控制面缺口，但没有完成“从沙箱命令到最终恶意操作”的整条端到端攻击链。

## 3. 验证环境与方法

### 3.1 版本

```text
repo: deepseek-harness/（仓库根目录）
HEAD: d87fa15ef2c744cab21b4684eb7bd3d882c36a39
package version: 0.3.0-rc.3
macOS: 26.5.1 arm64
Node: v24.24.0
```

系统安装的 DeepSeek Harness 客户端运行时报告 `0.3.0-rc.2`，和源码 checkout 的 `0.3.0-rc.3` 不一致。因此最终证据来自当前源码树：

```text
pnpm install --frozen-lockfile
pnpm run build:artifacts
```

源码版 Web 使用独立 `DSH_HOME` 启动：

```text
pnpm dsh web --port 13086 --no-open
```

测试 `DSH_HOME` 位于 `$HOME/.dsh-path1-verify-home-src`，权限 `0700`；workspace 为 `/tmp/dsh-path1-workspace`。监听地址只有 `127.0.0.1`，没有绑定对外网卡，也没有操作现有 `~/.dsh` 或当前 GUI 会话。

### 3.2 各路径的验证边界

| 路径 | 用到的实际实现 | 替代/隔离部分 |
|---|---|---|
| 1 | 按 `seatbeltProfileArgs()` 规则生成的 Seatbelt 配置、真实 DSH 生成的凭据文件 | 未通过完整 Agent 工具调用链，直接以同规则的 `sandbox-exec` 执行 |
| 2 | 真实 DSH web、真实 Cookie 解析、真实网关与只读 RPC | 一次性 DSH_HOME；未调用无沙箱终端或安装插件 |
| 3 | 真实 `plugin_manager` 工具、`ToolRuntime`、`ApprovalService` 和 `approveEscalation` | PluginManager 操作是测试 spy，未安装插件 |
| 4 | 真实 `auto-review` 集成与权限事件写入 | 审阅 LLM 使用测试适配器；触发的是活跃根下的 `auto.restart()` |
| 5 | 真实 `ApplicationAccess`、CUA provider 生命周期和事件代码 | 授权状态在内存，原生请求 mock；未发送真实桌面输入 |

截图来自真实的 macOS Terminal / Chrome 窗口截取：Terminal 图只保留内容区域，已裁去标题栏（含用户名和主机名）与空白区域；Chrome 图使用独立的一次性 profile，窗口仅包含测试页面，没有其他标签页或桌面区域。原始 JSON 和日志在 `evidence/`。

## 4. 发现详情

### DSH-P1：`workspace-write` 只限制写入，凭据可读且回环可达

**相关源码**

- `packages/util/bwrap/src/index.ts:37-43`：`--ro-bind / /`，未设置 `--unshare-net`。
- `packages/sandbox/sandbox-local/src/profiles.ts:17-47`：Landlock 只授予文件读写权限；Seatbelt 使用 `(allow default)` + `(deny file-write*)`。
- `packages/sandbox/sandbox/src/roots.ts:87-105`：可写根为 workspace、显式额外目录、`/tmp` 和用户临时目录；`workspace-write` 不限制读取。
- `packages/shell/shell-env/src/index.ts:164-168`：每个受管 shell 环境包含 `DSH_HOME`。

**实测**

命令：

```sh
DSH_HOME="$HOME/.dsh-path1-verify-home-src" \
  node pocs/path1-sandbox-boundary.mjs
```

实际结果：

```json
{
  "hostCanWriteOutsideRoots": true,
  "workspaceWritable": true,
  "dshHomeOutsideWritableRoots": true,
  "writeDshHomeDenied": true,
  "credentialReadable": true,
  "loopbackReachable": true
}
```

关键进程返回：

```text
write $DSH_HOME/should-fail → exit 1
/bin/sh: .../should-fail: Operation not permitted
read $DSH_HOME/.credentials.yaml → exit 0，SHA-256 与宿主一致
GET http://127.0.0.1:18999/ → HTTP 200
```

**影响**

默认 `workspace-write` 的 Agent 进程可以读取 `.credentials.yaml`、SSH/云凭据和项目 `.env` 等用户可读文件，并可通过网络或回环接口泄露。写入权限被拦，不代表读取或出站被拦。

**边界**

这不是“逃出 writes”的错误；DSH 把该策略描述为文件写入限制，`SAFETY.md` 也声明审批和沙箱不能作为不可信工作负载的唯一隔离。问题在于：如果用户或部署方把 `workspace-write` 当作安全沙箱，这个边界不足以保护凭据和网络。Linux bwrap/Landlock 与 Windows ACL 的相关源码同样没有读/网隔离，但本轮只有 macOS Seatbelt 做了动态验证。

**修复建议**

1. 对 `DSH_HOME`、`~/.ssh`、`~/.aws`、`~/.gnupg`、项目 `.env` 等敏感路径做读拒绝，或把这些资源移出同一用户的沙箱可达空间。
2. 默认阻断出网，按需提供经过审计的代理出口；至少阻断回环 Web/RPC 的访问。
3. 不向沙箱内 shell 注入可定位 DSH_HOME 的 `DSH_HOME` 环境变量。

**证据**：`screenshots/path1-terminal.png`，`evidence/path1.json`。

![DSH-P1 真实 Terminal 窗口截图](screenshots/path1-terminal.png)

### DSH-P2：签发密钥可伪造 Owner Cookie，并到达本机 Owner-only RPC

**相关源码**

- `packages/host/authentication-token/src/browser-auth.ts:18`：`client-connection/browser-session` 凭据键。
- `browser-auth.ts:258-265`：HMAC-SHA256 签名与 `v1.<body>.<signature>` Cookie 编码。
- `browser-auth.ts:383-387`：启动 token 可出现在查询串。
- `packages/host/authentication-token/src/login-management.ts:29-45`：按 fingerprint 查询吊销记录，未命中的新 fingerprint 返回 `allowed`。
- `packages/host/authentication-token/src/login-peers.ts:186-188`：每个被接纳的浏览器登录创建 `principal: { kind: 'owner' }` 的 Peer。
- `packages/client/connection/src/api-request-trust.ts:121-151`：Host 为回环 authority 且没有 `Origin` 时接受请求。
- `packages/client/connection/src/rpc-host.ts:117-121`：浏览器请求通过认证后进入 RPC。
- `packages/api/terminal-controller/src/index.ts:185-192`：`create()` 文档说明用户终端不带 Agent sandbox/approval；本轮没有调用它。

**复现步骤**

1. 在独立 `DSH_HOME` 下启动真实源码 DSH Web。
2. 从 `$DSH_HOME/.credentials.yaml` 的 `records['client-connection/browser-session'].payload.secret` 读出 base64url 编码的 32 字节密钥。
3. 计算 `authority = 127.0.0.1:13086`，`cookieName = 'dsh-auth-' + base64url(sha256(authority))`。
4. 构造随机 16 字节 nonce 和 `version: 1` 的 Cookie payload；对 base64url(JSON) 签名：

```text
body      = base64url(JSON(payload))
signature = base64url(HMAC-SHA256(secret, body))
cookie    = v1.<body>.<signature>
```

5. 向 `/api/permissionPresets/catalog` 发送 `client-request`：

```json
{
  "type": "client-request",
  "rpcId": "path2-poc",
  "method": "permissionPresets/catalog",
  "payload": { "args": {} }
}
```

**实测**

命令：

```sh
DSH_HOME="$HOME/.dsh-path1-verify-home-src" \
DSH_PORT=13086 \
python3 pocs/path2-forge-cookie-rpc.py
```

结果：

```json
{
  "no_cookie_rpc": 401,
  "bad_signature_rpc": 401,
  "forged_cookie_rpc": 200,
  "forged_rpc_ok": true,
  "forged_default_preset": "workspace-write",
  "forged_options": [
    "read-only",
    "workspace-write",
    "danger-full-access"
  ]
}
```

**影响**

拥有相同用户读权限的沙箱进程可以读取签名密钥，伪造一个会被接纳为 Owner 的新浏览器登录，并调用仅 Owner 可用的 RPC。它可以把“受限 Agent 沙箱中的代码执行/文件读取”提升为对本地 DSH 控制面的 Owner 级访问。按本课程评级为 HIGH 级本地权限提升 / 沙箱逃逸链。

**边界**

- 不是远程未认证攻击；前提是已经能在同用户沙箱进程中运行代码并读取 `DSH_HOME`。
- 本轮只调用了只读的 `permissionPresets/catalog`，没有调用 `terminalController.create`，也没有安装插件。源码中的 `create()` 是无 sandbox/approval 的用户终端接口，但该后续动作尚未动态验证。
- 源码模式的 `/` 页面在未构建前端时不可作为判据；本次主证据是实际的 `/api` RPC 返回。

**修复建议**

1. 不要将长期浏览器签发密钥以沙箱可读的明文形态存入 `$DSH_HOME/.credentials.yaml`；使用不可被 Agent 进程读取的密钥存储（进程持有、系统密钥链或外部代理），并把重启后的密钥生命周期纳入设计。
2. 在该密钥继续落到同一用户可读文件期间，至少对来自非浏览器的回环 RPC 增加不可伪造的额外证明，或将 Web/RPC 放在沙箱不可达的端点/命名空间内。
3. 浏览器登录签发密钥与普通 API Key 采用不同的存储和安全边界；不要因“本机”而省略对本地内容读取的威胁假设。
4. 在修复前，不建议把 `workspace-write` 用作运行不可信仓库或不可信提示的唯一隔离。

**证据**：`screenshots/path2-terminal.png`，`screenshots/path2-dsh-webui.png`，`screenshots/path2-dsh-login.png`，`evidence/path2.json`，`pocs/path2-forge-cookie-rpc.py`。

![DSH-P2 真实 Terminal 窗口截图](screenshots/path2-terminal.png)

![DSH-P2 使用伪造 Cookie 后进入真实 DSH Web（Chrome 窗口，地址栏为 127.0.0.1:13086）](screenshots/path2-dsh-webui.png)

![DSH-P2 同一实例未认证时的 DSH 登录界面（Chrome 窗口对照）](screenshots/path2-dsh-login.png)

### DSH-P3：`danger-full-access` 下 `plugin_manager` 的同类提权没有审批

**相关源码**

- `packages/boot/plugin-manager/src/tools.ts:105-111`：每次工具执行都调用 `approveEscalation({ requestedMode: 'danger-full-access', ... })`，包括只读的列表操作。
- `packages/sandbox/sandbox/src/escalation.ts:223-225`：`requestedMode` 等于 `effectiveMode` 时直接返回，不调用 `approver.request()`。
- `packages/bundle/base/cordis.patch.yml:285-296`：`danger-full-access` 预设的 `approval` 是 `never`。
- `packages/bundle/web-app/presets/standard.patch.yml:133-135`：Web standard 预设加载 `tool-plugin-manager`。

**实测**

```sh
cd deepseek-harness
pnpm exec vitest run packages/boot/plugin-manager/tests/tools.spec.ts \
  -t "rejects never policy without prompting and keeps full-access calls prompt-free" \
  --reporter=verbose
```

结果：`1 passed | 31 skipped`。

测试使用真实 `plugin_manager` 工具、`ToolRuntime` 与审批栈，只把 `PluginManager` 的操作替换为 spy：

- `workspace-write` + `approval: never`：`set_plugin` 被拒，manager 未被调用。
- 会话改为 `danger-full-access` 后：`set_plugin` 成功，manager 调用一次。
- `approval/request` 监听器调用次数：0。

补充单测：

```sh
pnpm exec vitest run packages/sandbox/sandbox/tests/escalation.spec.ts \
  -t "repeating danger-full-access succeeds without asking for approval" \
  --reporter=verbose
```

结果：`1 passed | 21 skipped`；`approveEscalation` 在请求模式和生效模式相等时直接返回，未调用 approver。

**影响**

处于 `danger-full-access` 的会话再次请求同等级能力时，没有新的确认事件。`plugin_manager` 因而可以在该模式下静默执行持久化插件管理操作。此处并不是从受限沙箱越权，而是已经处于最大权限时会话对“持久化控制面操作”缺少独立确认。

**边界**

测试只证明工具调用和审批链路；未安装真实插件，未验证插件加载后的代码执行。只有会话本来就处于 `danger-full-access`，或 `approval` 另有自定义放行时，才成立。

**修复建议**

1. 持久化插件安装、配置修改、版本豁免等操作使用独立于一般沙箱提权的审批流程；即使当前模式是 `danger-full-access` 也要求显式确认。
2. `plugin_manager` 至少默认从 `standard` 预设隐藏/移除，或对其持久化动作使用独立的风险等级。
3. 不要把无副作用的列举操作与安装/写配置操作共用同一个“已提权即静默”的路径。

**证据**：`screenshots/path3-terminal.png`，`evidence/path3.json`，`path3.vitest.log`，`path3-escalation.vitest.log`。

![DSH-P3 plugin_manager 审批短路测试的真实 Terminal 窗口截图](screenshots/path3-terminal.png)

### DSH-P4：`auto-review` 活跃根清理后把会话设为 `danger-full-access` / `never`

**相关源码**

- `packages/interaction/permission-presets/src/index.ts:86-94`：`AUTO_PRESET_SPEC = { sandbox: 'danger-full-access', approval: 'ask' }`。
- `packages/experimental/auto-review/src/index.ts:791-805`：活跃根卸载时的清理循环。
- 具体写策略在 `auto-review/src/index.ts:795-800`：对当前为 `auto` 的会话调用 `permissionPresets.set(session, 'danger-full-access')`。

**实测**

```sh
pnpm exec vitest run \
  packages/experimental/auto-review/tests/auto-review.spec.ts \
  -t "migrates live Auto Sessions when the integration restarts under an active root" \
  --reporter=verbose
```

结果：`1 passed | 39 skipped`。测试断言：

```text
root fiber.state === ACTIVE
await auto.restart()
permissionPresets.current(session) === 'danger-full-access'
最后一条 approval/policy.data === { policy: 'never' }
```

同一测试还确认 `permissionPresets.names` 仍包含 `auto`，但该会话没有恢复到 Auto。测试使用真实集成与权限事件，审阅 LLM 为测试适配器。

**影响**

插件实时卸载/重启时会话不仅失去 auto review，还从 `approval: ask` 降为无沙箱、无审批。属于典型的卸载时 Fail-Open。仅影响活跃根下的卸载路径；应用正常关闭不在此分支。

**边界**

测试没有安装或真正删除一个插件包，而是调用 `auto.restart()` 进入同一生命周期清理路径；没有模拟真实 LLM 审阅判断。

**修复建议**

1. 卸载后的默认回落必须是 `workspace-write` 或 `read-only`，不能是 `danger-full-access`。
2. 清理逻辑不应把 “Auto 不可用” 解释为 “赋予完整权限”。即便需要维持会话继续运行，也应用最小权限。
3. 为卸载路径补一条“只回落权限、不改变审批为 never”的回归断言。

**证据**：`screenshots/path4-terminal.png`，`evidence/path4.json`，`path4.vitest.log`。

![DSH-P4 auto-review 清理 Fail-Open 测试的真实 Terminal 窗口截图](screenshots/path4-terminal.png)

### DSH-P5：`revoke()` 不中止当前会话的活跃句柄，输入原文进入事件

**相关源码**

- `packages/computer-use/cua/src/application-access.ts:160-181`：`revoke()` 的 JSDoc 写明 “without interrupting active sessions”；代码仅删除 `always` 字段。
- `application-access.ts:596-600`：句柄是否允许还取决于当前 session 的 `allow` 与 revision；`revoke()` 不递增它们。
- `packages/computer-use/cua/src/index.ts:145-146`：`typeText` 和 `paste` 返回 `{ type: 'text', text: params.text }`。
- `cua/src/index.ts:388-390`：构造的事件通过 `ctx.parallel('cua/operation-prepare', ...)` 交给监听器。
- `packages/computer-use/cua/README.md:131`：只有存在监听器时才向 helper 请求 prepare 帧，前置检查通过后才触发。

**实测 1：revoke 后的活跃句柄**

```sh
pnpm exec vitest run \
  packages/computer-use/cua/tests/application-access.spec.ts \
  -t "keeps active sessions running after revoke|keeps handles active across revoke" \
  --reporter=verbose
```

结果：`3 passed | 74 skipped`。

- `access.revoke(identity.id)` 后，`grants()` 为空。
- 两个已选 handle 的 `run()` 仍分别返回 `'first'` / `'second'`（或 `'read'`）；它们没有被 abort。
- 新建会话再次选择同一应用时会重新询问；`Always allow` 没有续用到新会话。

**实测 2：键入原文进入事件**

```sh
pnpm exec vitest run \
  packages/computer-use/cua-macos/tests/provider-lifecycle.spec.ts \
  -t "reports the key or text of a keyboard operation" \
  --reporter=verbose
```

结果：`1 passed | 116 skipped`。测试断言的完整事件包含：

```json
{"method":"typeText","windowId":"7","input":{"type":"text","text":"typed text"}}
{"method":"paste","input":{"type":"text","text":"pasted text"}}
```

**影响**

“撤销”清除的是后续会话的 `always` 授权，不终止当前会话已经选择的句柄。与此同时，默认的 `cua-animations` 监听器在 Web 组合中订阅 `cua/operation-prepare`；输入文本会被逐字放进事件。若被键入的是密码、2FA 码或其他秘密，订阅该事件的 Host 插件都能读到原文。CUA 在 macOS/Windows 的 Web 预设中 `enabled` 默认为 `true`。

**边界**

这是文档已经写明的撤销语义，不宜只描述为实现遗漏；风险在于用户界面把“撤销”呈现为已收回而实际活跃能力仍然存在。事件只在有监听器且 helper 通过执行前检查时发出，并不是任意时刻的全局广播。测试没有发送真实桌面输入，原生请求是 mock。

**修复建议**

1. `revoke()` 同时提高该应用的 `revoked`/revision，并使现有活动句柄与正在执行的 CUA 操作失败；若要保留“当前会话继续”的语义，应在 UI 明确区分“撤销长期记忆”和“立即收回本次授权”。
2. `cua/operation-prepare` 不再向所有事件监听器传递 `typeText`/`paste` 的完整文本；需要这些内容的组件应通过受控接口获取，并明确权限边界。
3. 至少把 `typeText`/`paste` 的文本载荷限定给明确注册的内部审核组件，不要出现在通用 Host 公共事件中。

**证据**：`screenshots/path5-terminal.png`，`evidence/path5.json`，`path5-revoke.vitest.log`，`path5-prepare.vitest.log`。

![DSH-P5 CUA revoke 与 prepare 事件测试的真实 Terminal 窗口截图](screenshots/path5-terminal.png)

## 5. 修复优先级建议

1. **先切断 DSH-P2 链**：把 browser-session 签发密钥移出沙箱可读的文件，并把回环 RPC 从沙箱隐藏或增加额外证明。
2. **再补 DSH-P1 的读/网隔离**：敏感目录读取拒绝、网络出站限制；不要把“仅文件写策略”宣传为完整安全沙箱。
3. **对持久化控制面加独立审批**：覆盖 DSH-P3 的 `plugin_manager`，覆盖 DSH-P4 的卸载降级。
4. **校正 CUA 的撤销语义和事件载荷**：覆盖 DSH-P5。

## 6. 复现材料索引

| 文件 | 用途 |
|---|---|
| `pocs/path1-sandbox-boundary.mjs` | Seatbelt workspace-write 写入/读取/回环验证 |
| `pocs/path2-forge-cookie-rpc.py` | 读取测试密钥、构造随机 nonce Cookie、调用只读 Owner RPC |
| `pocs/run-targeted-tests.sh` | 复跑路径 3–5 的仓库测试入口 |
| `evidence/path1.json` | 路径 1 原始结果 |
| `evidence/path2.json` | 路径 2 原始结果（无密钥、无 Cookie 原文） |
| `evidence/path3.json` | 路径 3 测试结果摘要 |
| `evidence/path4.json` | 路径 4 测试结果摘要 |
| `evidence/path5.json` | 路径 5 测试结果摘要 |
| `screenshots/path{1..5}-terminal.png` | 真实 macOS Terminal 窗口截图（仅正文区域，已裁去标题栏） |
| `screenshots/path2-dsh-webui.png` | 使用伪造 Cookie 后的真实 Chrome 窗口，地址栏可见 127.0.0.1:13086 |
| `screenshots/path2-dsh-login.png` | 同一实例清除 Cookie 后的登录界面（对照） |
| `evidence/path3.vitest.log` ... | 对应 vitest 原始日志 |

源码侧测试命令（在 `deepseek-harness/` 下运行）：

```sh
pnpm exec vitest run packages/boot/plugin-manager/tests/tools.spec.ts \
  -t "rejects never policy without prompting and keeps full-access calls prompt-free"
pnpm exec vitest run packages/sandbox/sandbox/tests/escalation.spec.ts \
  -t "repeating danger-full-access succeeds without asking for approval"
pnpm exec vitest run packages/experimental/auto-review/tests/auto-review.spec.ts \
  -t "migrates live Auto Sessions when the integration restarts under an active root"
pnpm exec vitest run packages/computer-use/cua/tests/application-access.spec.ts \
  -t "keeps active sessions running after revoke|keeps handles active across revoke"
pnpm exec vitest run packages/computer-use/cua-macos/tests/provider-lifecycle.spec.ts \
  -t "reports the key or text of a keyboard operation"
```

## 7. 披露说明

- 在 `d87fa15e` 的仓库根目录没有找到 `SECURITY.md` 或公开的私密安全报告入口。建议先通过维护者可用的私密渠道提交本报告，而不是直接开公开 Issue 或先发布含 PoC 的课程章节。
- 报告中的截图只展示隔离的一次性测试实例；不得与真实用户凭据混在一起发布。
- 建议维护者确认：预期影响范围（仅本机、默认 `workspace-write`/`auto` 等前提）、严重度定级、受影响平台、修复版本和是否分配安全公告编号。以上 severity 是本报告的建议，不是官方结论。
