# v6 补丁包独立复验

复验时间：2026-12-18，macOS 26.5.1 arm64，Node v24.24.0。

验证对象是 `patches/` 的 v6 补丁包和 `deepseek-harness-fixes` 当前工作树。基线 `deepseek-harness` 始终为 `master @ d87fa15e`，检查后仍无改动。

> 注意：v6 是从修复目录的未提交工作树导出的，`fix/sec-all-5` 的 HEAD 仍是旧的 `d8ef636c`。验收 v6 要用补丁文件或当前工作树，不能只看 `git log master..HEAD`。

## 补丁一致性

- 5 个补丁分别对干净 `d87fa15e` 执行 `git apply --check --whitespace=error-all`：5/5 通过。
- 在临时 worktree 中按序应用 5 个补丁，再把结果与修复目录中的 124 个变更文件逐个 `cmp`：124/124 相同，0 个差异。
- `git diff --check` 通过。

## 静态与构建门禁

| 检查 | 本次结果 |
|---|---|
| `pnpm run typecheck` | 5/5 gates 通过 |
| `pnpm run lint` | 0 warnings，0 errors（8823 files，111 rules） |
| `pnpm run build:artifacts` | 9/9 gates 通过 |
| `pnpm run build:check` | 2/2 gates 通过 |
| `pnpm run doc-sync` | 44/44 gates 通过 |
| `pnpm run hygiene` | 34/34 gates 通过 |
| `pnpm run verify-config-catalog` | 3 artifact 均最新 |
| `verify-no-unknown-casts.ts` | 通过，1169 existing assertions remain |
| `verify-export-jsdoc.ts` | 通过 |

## 测试

| 测试组 | 本次结果 |
|---|---|
| 主修复矩阵（bwrap、sandbox-local、shell-env、tool-bash、authentication-token、plugin-manager、permission-presets、auto-review、CUA） | 26 files，720/720 passed |
| CUA 整包 | 31 files，976/976 passed |
| 扩展组（Web / SDK / PowerShell / sandbox core 等） | 16 files passed，450 passed，8 skipped（2 files skipped） |
| 本轮相关 snapshot 过滤运行 | 16 passed，316 skipped |
| macOS Seatbelt e2e（sandbox-local + bash-sandbox） | 2 files，17/17 passed |

本轮未独立复跑 Windows ACL、Linux Landlock/Bubblewrap 内核测试和 Playwright Web 回放。

## 用原 PoC 复测加固效果

### Path1：受限制的写入仍正常，读取和回环网络被拦截

新的探针直接导入修复后的 `seatbeltProfileArgs()`，不手写旧 profile。在独立 `DSH_HOME` 上结果如下：

```text
workspaceWritable=true
writeDshHomeDenied=true
credentialReadDenied=true
loopbackBlocked=true
```

- 写 workspace：exit 0，文件创建成功。
- 写 `$DSH_HOME`：exit 1，`Operation not permitted`，文件未创建。
- 读 `$DSH_HOME/.credentials.yaml`：exit 1，`cat: ... Operation not permitted`，stdout 为空。
- 访问已启动的 `127.0.0.1:18999`：curl exit 7，HTTP `000`，连接被拒绝。

### Path2：默认不再落盘签名密钥；即使强制落盘，伪造 Cookie 也被拒

1. **默认配置**：启动后 `.credentials.yaml` 中不存在 `client-connection/browser-session` 记录。原 `path2-forge-cookie-rpc.py` 在读取密钥前就退出，`KeyError: 'client-connection/browser-session'`。
2. **强制 `persistentSecret: true`（模拟密钥已泄露的最坏配置）**：旧 PoC 能读到密钥并发出伪造请求，但结果为：

```text
no_cookie_rpc=401
bad_signature_rpc=401
forged_cookie_rpc=401
forged_rpc_ok=false
```

3. **同一实例的正常登录回归**：使用真实 launch token 登录得到 `200`，随后 `/api/permissionPresets/catalog` 也得到 `200`、`result.ok === true`。

所以在强制持久化的测试配置下，拦截仍然来自新的 Cookie 白名单，而不只是“文件里没有密钥”。

对应的脱敏结果：`evidence/v6-path1-hardening.json`、`v6-path2-forged-cookie.json`、`v6-path2-legitimate-login.json`、`v6-path2-default-poc.log`。

### Path3、Path4、Path5

这三条路径的旧利用条件在 v6 的更新测试中均改为 fail-closed 断言，并随主修复矩阵通过：`plugin_manager` 在最大权限下仍要求显式批准；`auto-review` 卸载后落到 `workspace-write`/`ask`；CUA 的 revoke、输入清理和 `operation-prepare` 载荷脱敏测试通过。

## 结论

在我运行的范围内，v6 补丁可以通过独立复验。剩余未覆盖项是 Windows、Linux 内核级沙箱和浏览器 Playwright 回放；这些应保留为验证边界，不能把 macOS 的结果外推到所有平台。
