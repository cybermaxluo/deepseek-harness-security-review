# 从 `workspace-write` 到 Owner RPC：DeepSeek Harness d87fa15e 的五条边界实测

| 项目 | 内容 |
|---|---|
| 对象 | DeepSeek Harness `v0.3.0-rc.3`，commit `d87fa15ef2c744cab21b4684eb7bd3d882c36a39` |
| 验证日期 | 2026-12-17 |
| 验证环境 | macOS 26.5.1 arm64，Node v24.24.0 |
| 验证性质 | 同用户、本地隔离环境中的非破坏性动态复核 |
| 披露状态 | 已公开并提交 [官方 Discussions #15987](https://github.com/deepseek-ai/deepseek-harness/discussions/15987)；时间线见 [DISCLOSURE.md](DISCLOSURE.md) |

这篇文章来自我在学 DSH 架构时写的[《DeepSeek Harness 架构学习文档》](https://cybermaxluo.github.io/deepseek-harness-course/)第 6 章。更细的源码行号、原始命令、JSON、测试日志和每条的验证边界在同目录的 [`SECURITY-REPORT.md`](SECURITY-REPORT.md)。下面按阅读顺序重讲一遍，从一个 `workspace-write` 会话能碰到的东西说起。

## 摘要

我先在本地隔离实例上检查了 `workspace-write` 的写边界：往 `$DSH_HOME` 写文件会得到 `Operation not permitted`，但读 `$DSH_HOME/.credentials.yaml` 成功，访问 `127.0.0.1` 也拿到 `200`。

从这份凭据文件里的 32 字节浏览器会话 HMAC 密钥出发，我构造了一枚此前不存在的 `v1` Cookie。登录层把它当成新的浏览器登录，创建 `principal.kind = owner` 的 Peer，随后可以调用 Owner-only 的只读 RPC。三次请求的结果是：无 Cookie `401`，错误签名 `401`，伪造 Cookie `200`，且 `result.ok === true`。

同一版本上还核了三处控制面问题。`danger-full-access` 下的 `plugin_manager` 不再询问；`auto-review` 活跃根清理会把会话写成 `danger-full-access` 和 `never`；CUA 的 `revoke()` 不会打断已经选好的句柄，`typeText`/`paste` 的原文会进入 `cua/operation-prepare` 事件。五条路径的严重度沿用课程风险表，是我给出的建议分级，不是厂商的正式评级。

## 一、这次验证的边界

DSH 的 `SAFETY.md` 把审批、沙箱和权限预设放在纵深防御里，没有承诺它们是隔离不可信工作负载的唯一手段。所以这里讨论的不是“沙箱被绕过”这回事。要确认的是：在这套已经声明的威胁模型下，哪些保护真的生效，哪些没有。

验证从当前源码 checkout 开始。构建用 `pnpm install --frozen-lockfile` 和 `pnpm run build:artifacts`。源码版 DSH 使用独立 `DSH_HOME` 启动，监听 `127.0.0.1:13086`；测试目录是一次性的 workspace，结束后删除。全程没有使用真实用户凭据，没有安装插件，没有分配无沙箱终端，也没有向真实桌面发送输入。

具体做到哪一步，逐条不同：

| 编号 | 路径 | 建议等级 | 本轮做到哪一步 |
|---|---|---|---|
| DSH-P1 | `workspace-write` 不限制读取与回环网络 | Critical | Seatbelt 沙箱级 |
| DSH-P2 | 可读的 browser-session 密钥伪造 Owner Cookie | High | 真实源码 DSH Web、HTTP/RPC 级 |
| DSH-P3 | `danger-full-access` 下 `plugin_manager` 静默执行 | High | 工具级，PluginManager 操作使用 spy |
| DSH-P4 | `auto-review` 活跃根清理写入 `danger-full-access` / `never` | High | 集成测试级 |
| DSH-P5 | CUA `revoke()` 不中止活跃句柄，输入原文进入事件 | MED-HIGH | 组件级，原生请求 mock |

只有 P2 从真实凭据读取走到实际 HTTP 200。P1 是它拿到密钥的前提。P3、P4、P5 分别落在审批、生命周期和授权撤销上，没有完成从沙箱命令到最终恶意操作的端到端攻击。

文中的截图来自真实的 macOS Terminal 窗口和 Chrome 窗口。Terminal 图裁掉了标题栏里的用户名、主机名，以及底部空白；Chrome 使用独立的一次性 profile，窗口里只有这次测试的页面。

## 二、`workspace-write` 的规则只涉及写入

macOS 的 `workspace-write` 沙箱由 `seatbeltProfileArgs()` 生成，核心是 `(allow default)` 加 `(deny file-write*)`，再对 workspace、显式额外目录和临时目录等可写根放行。规则里没有读取拒绝，也没有网络限制。

我用同一套规则启动 `sandbox-exec`，让沙箱进程依次写 `$DSH_HOME`、读 `$DSH_HOME/.credentials.yaml`、写 workspace，再请求本地回环端口：

```text
workspace_writable=true
write_dsh_home_denied=true
credential_readable=true
loopback_http=200
write_error=Operation not permitted
```

宿主对 `$HOME` 的写入成功，说明测试文件确实在可写根之外；沙箱读到的凭据文件 SHA-256 与宿主一致。

![DSH-P1：真实 Terminal 窗口截图](screenshots/path1-terminal.png)

把它叫作“写逃逸”并不准确。如果使用者把 `workspace-write` 当成完整的沙箱，沙箱里的 Agent 仍能读到 `.credentials.yaml`、SSH/云凭据和项目 `.env`，也能通过回环或外网把内容带走。Linux 的 bwrap 配置也是只读挂载根文件系统，没有 `--unshare-net`；Windows 一侧只限制写入。本轮只在 macOS 的 Seatbelt 上做了动态验证。

对应的处理方向是：对 `DSH_HOME`、`~/.ssh`、`~/.aws`、`~/.gnupg`、项目 `.env` 等路径增加读拒绝；默认隔离出网和回环访问，需要时走审计过的代理；沙箱 shell 里也不应该再注入能定位凭据的 `DSH_HOME` 环境变量。

## 三、可读的 browser-session 密钥能换到 Owner 身份

五条路径中，这一条走得最远。

`client-connection/browser-session` 的 HMAC 签发密钥以明文保存在 `$DSH_HOME/.credentials.yaml`。`browser-auth.ts` 用它给浏览器 Cookie 的 payload 做 HMAC-SHA256。`v1` Cookie 的结构是 `v1.<body>.<signature>`，名字则由 authority 的 SHA-256 派生。

拿到 32 字节密钥后，先算：

```text
authority  = 127.0.0.1:13086
cookieName = "dsh-auth-" + base64url(SHA-256(authority))
```

再取 16 字节随机 nonce，写一份 `version: 1`、`deviceKind: "browser"` 的 payload，其中 `authority` 与服务器一致。签名和拼接如下：

```text
body      = base64url(JSON.stringify(payload))
signature = base64url(HMAC-SHA-256(secret, body))
cookie    = "v1." + body + "." + signature
```

请求发给 `/api/permissionPresets/catalog`：

```json
{
  "type": "client-request",
  "rpcId": "path2-poc",
  "method": "permissionPresets/catalog",
  "payload": { "args": {} }
}
```

三个对照分别是：

```text
no_cookie_rpc=401
bad_signature_rpc=401
forged_cookie_rpc=200
forged_rpc_ok=True
forged_default_preset=workspace-write
forged_options=read-only, workspace-write, danger-full-access
```

`TokenLogins.admit()` 会按 fingerprint 查吊销记录。这个随机 nonce 没有旧记录，于是返回 `allowed`；之后它创建的是 `principal: { kind: "owner" }` 的 Peer。认证层没有把“浏览器正常登录”和“能读签发密钥的本机进程”分开。

![DSH-P2：真实 Terminal 窗口截图](screenshots/path2-terminal.png)

我还把这枚 Cookie 设进一个独立的 Chrome profile，打开同一个 13086 实例。地址栏是 `127.0.0.1:13086`，页面左上角显示 `0.3.0-rc.3-d87fa15`。清掉 Cookie 再刷新，同一个地址就回到“连接到此 Host”的登录页。

![DSH-P2：使用伪造 Cookie 后的真实 DSH Web 窗口](screenshots/path2-dsh-webui.png)

![DSH-P2：清除 Cookie 后的真实登录界面](screenshots/path2-dsh-login.png)

这条链有个前提：攻击者已经能在同一用户的沙箱进程里执行代码。它不是远程未认证攻击。本轮也只调用了只读的 `permissionPresets/catalog`，没有动 `terminalController.create()`，也没有安装插件。源码里那个用户终端接口的文档写明不带 Agent sandbox/approval，但这条后续动作没有做动态验证。

要做修复，最直接的是让长期签发密钥离开沙箱可读的文件，放到进程持有、系统密钥链或外部密钥代理里。如果它暂时还要写在同一用户可读的位置，至少应让非浏览器发来的回环 RPC 多一份不可伪造的证明，或者让 Web/RPC 落在沙箱无法到达的端点或命名空间。浏览器登录签发密钥和普通 API Key，本来也不该共用同一套存储边界。

## 四、`danger-full-access` 下的 `plugin_manager`

`plugin_manager` 的每个动作在执行前都会调用 `approveEscalation({ requestedMode: "danger-full-access" })`。原本的意思是，从较低权限升到完全权限时问一次。问题是 `approveEscalation` 在 requested mode 与 effective mode 相等时会直接返回，不调用 approver；而 `danger-full-access` 预设的 approval 正好是 `never`，Web 的 standard 预设又加载了 `tool-plugin-manager`。

我用真实的 `plugin_manager` 工具、`ToolRuntime`、`ApprovalService` 和 `approveEscalation` 跑测试，只把 PluginManager 的操作替换成 spy。`workspace-write` + `approval: never` 时，`set_plugin` 被拒，manager 没被调用；会话切到 `danger-full-access` 后，`set_plugin` 成功，manager 调用一次，`approval/request` 监听器调用 0 次。补充的 `escalation.spec.ts` 也命中了同一条短路。

![DSH-P3：真实 Terminal 窗口截图](screenshots/path3-terminal.png)

这里没有从受限沙箱越权。问题发生在会话已经拥有最大权限以后：插件安装、配置修改、版本豁免这类会跨会话留下的动作，仍然没有单独的确认。只读列举和真正会改东西的操作，也不该共用同一条“已提权就静默”的路径。这一轮没有安装真实插件，所以没有验证插件加载之后的执行行为。

## 五、`auto-review` 清理时把审批改成了 `never`

`auto` 预设的规格是 `sandbox: danger-full-access` 加 `approval: ask`。它把完全访问权限和一次人工确认绑在一起，安全属性来自这个 `ask`。

在 `auto-review` 活跃根卸载或重启的清理循环里，对当前 `auto` 会话执行的却是 `permissionPresets.set(session, "danger-full-access")`。测试断言了完整过程：调用 `auto.restart()` 后，`permissionPresets.current(session)` 是 `danger-full-access`，最后一条 approval/policy 是 `{ policy: "never" }`。`permissionPresets.names` 里仍有 `auto`，只是这个会话没有恢复为 Auto。

![DSH-P4：真实 Terminal 窗口截图](screenshots/path4-terminal.png)

测试通过的是活跃根下的 `auto.restart()` 分支，没有覆盖应用正常退出的路径；审阅 LLM 是测试适配器。

卸载后应当默认回落到 `workspace-write` 或 `read-only`，并补一条回归断言，保证清理不会把 approval 写成 `never`。“Auto 暂时不可用”不该被翻译成“授予完整权限”。

## 六、CUA 的 `revoke()` 和键入事件

`ApplicationAccess.revoke()` 删除的是持久化的 `always` 记录。它的 JSDoc 写明 “without interrupting active sessions”；代码不递增 `revoked` 或 revision，也不中止已选中的 `CuaAppHandle`。测试里，`revoke()` 后 `grants()` 中的 always 记录为空，两个已选句柄仍然能 `run()` 并返回各自的结果。新建会话再次选同一个应用时才会重新询问。

另一处是输入事件。`typeText` 和 `paste` 会把文本以 `text` 类型放进操作，`cua/operation-prepare` 通过 `ctx.parallel` 交给监听器。默认 Web 组合里的 `cua-animations` 就是监听者之一，其他 Host 插件也能订阅。事件测试得到的载荷是：

```json
{"method":"typeText","windowId":"7","input":{"type":"text","text":"typed text"}}
{"method":"paste","input":{"type":"text","text":"pasted text"}}
```

![DSH-P5：真实 Terminal 窗口截图](screenshots/path5-terminal.png)

如果键盘输入的是密码、2FA 码或别的秘密，订阅这个事件的 Host 插件就能看到原文。CUA 在 macOS/Windows 的 Web 预设中默认开启，这一点让它比“必须手工打开的实验功能”更容易碰到。

撤销语义可能是有意保留当前会话，但界面至少要区分“清除长期记忆”和“立即收回当前授权”。如果承诺的是后者，当前实现没有做到。修复上可以让 `revoke()` 同时提高该应用的 revoked/revision 并中止现有句柄和进行中的操作；`cua/operation-prepare` 则只向订阅者暴露类型、长度等元数据，确实需要文本的组件改走受控接口。

这轮的原生请求是 mock，没有发送真实桌面输入。事件只在存在监听器、且 helper 通过执行前检查时发出，并不是随时都在的全局广播。

## 七、三处共同原因

回头看，这五条路径反复说明的是三件事。

一是把“写权限边界”当成了完整沙箱。保密性同样是安全属性，读文件和网络出口不会被 `(deny file-write*)` 挡住。凭据和沙箱进程处在同一个用户可读范围，风险就在这里。

二是把能力撤销和持久授权放进了同一个状态。`revoke()` 清掉 always，当前句柄的 allow/revision 还在，界面上的“已撤销”和实际仍存在的能力就分开了。

三是生命周期变化默认向宽权限回落。最大权限下，重复请求同一等级能力被视为不需要新确认；清理 auto-review 时又直接写入 `danger-full-access` 和 `never`。

它们对修复有一个相同的要求：不要把“安全策略已经看过一次”当成“以后永远通过”。敏感状态不能进入沙箱可读范围；撤销必须让旧能力立刻失效；自动清理和降级步骤不能把权限放大。

## 八、修复顺序

1. 先处理 browser-session 签发密钥和回环 RPC。把密钥移出沙箱可读的文件，把回环 RPC 从沙箱隐藏，或者加上额外证明。
2. 给读和网络补隔离。敏感目录增加读拒绝，限制出网和回环；`workspace-write` 不应该被描述为完整的信任边界。
3. 给持久化控制面单独加确认，覆盖 `plugin_manager` 和 `auto-review` 的卸载回落。
4. 校对 CUA 的撤销语义和事件载荷。撤销对当前的活跃句柄立刻生效，键入内容不再往通用监听器里送原文。

## 九、验证边界与披露

这些结论都来自本地隔离环境。P1 用同规则的 Seatbelt 配置执行，没有走完整 Agent 工具调用链；P2 使用真实源码 DSH Web 和真实 HTTP/RPC，只调用只读端点；P3 是工具级，PluginManager 操作是 spy；P4 通过 `auto.restart()` 进入活跃根清理路径，审阅 LLM 使用测试适配器；P5 的授权状态在内存，原生请求 mock，没有向真实桌面发送输入。

所以这篇不是“远程未认证 RCE”的报告，也没有宣称每条路径都完成了端到端利用。我确认的是上述边界和后续能力是否可达；再往外的真实影响，需要维护者结合部署方式确认。

验证没有使用真实用户凭据、真实 API Key，也没有向商业 SRC 平台提交。源码仓库当前没有 `SECURITY.md`；上游 README 与 CONTRIBUTING 要求通过 GitHub Discussions 提交 bug 报告，提交记录见 [`DISCLOSURE.md`](DISCLOSURE.md)。五份按“一漏洞一单”整理的提交稿在 [`src/`](src/)，逐条证据、源码行号和复现步骤在 [`SECURITY-REPORT.md`](SECURITY-REPORT.md)。

### 材料

- [`src/DSH-P1.md`](src/DSH-P1.md)：`workspace-write` 只限制写入，凭据可读、回环可达
- [`src/DSH-P2.md`](src/DSH-P2.md)：可读 browser-session 密钥伪造 Owner Cookie
- [`src/DSH-P3.md`](src/DSH-P3.md)：`danger-full-access` 下 `plugin_manager` 不触发新审批
- [`src/DSH-P4.md`](src/DSH-P4.md)：`auto-review` 活跃根清理的 Fail-Open
- [`src/DSH-P5.md`](src/DSH-P5.md)：CUA `revoke()` 与 `operation-prepare` 输入事件
- [`pocs/`](pocs/)：三条 PoC 与定向测试入口
- [`evidence/`](evidence/)：原始 JSON 与 vitest 日志
- [`screenshots/`](screenshots/)：真实窗口截图

文风审校参考了 [unslop](https://x.com/heydamir)（Damir Sokolovsky，CC BY 4.0）。
