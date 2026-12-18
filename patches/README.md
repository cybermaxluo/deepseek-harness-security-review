# DeepSeek Harness 五项修复补丁 v6

2026-12-18 在 `d87fa15e` 上验收。每份邮件补丁都包含对应测试，可独立应用到基线。v6 从未提交的工作目录导出，邮件首行使用全零占位符。旧版 v2、v3、v4、v5 文件仅供对照，请勿叠加应用。

1. [0001-fix-sandbox-isolate-network-and-sensitive-read-roots.patch](0001-fix-sandbox-isolate-network-and-sensitive-read-roots.patch)
2. [0002-fix-auth-enforce-strict-browser-cookie-allowlist-and.patch](0002-fix-auth-enforce-strict-browser-cookie-allowlist-and.patch)
3. [0003-fix-plugin-manager-require-unconditional-approval-fo.patch](0003-fix-plugin-manager-require-unconditional-approval-fo.patch)
4. [0004-fix-auto-review-fail-closed-to-confined-preset-on-li.patch](0004-fix-auto-review-fail-closed-to-confined-preset-on-li.patch)
5. [0005-fix-cua-default-ui-cua.enabled-to-false-abort-active.patch](0005-fix-cua-default-ui-cua.enabled-to-false-abort-active.patch)

## v6 · 程序结束时更新 P5 持有提醒

撤权和程序结束都可能产生持有提醒。顶层程序结束时，当前输入所有者以最后一次原生查询为准，清除两个待处理队列中的旧持有提醒，并让迟到的旧消息失效。已经释放的通知继续保留。P1 至 P4 与 v5 仅邮件版本号不同。

| 同一程序内的操作 | v5 待处理持有提醒 | v6 待处理持有提醒 |
| --- | ---: | ---: |
| 撤销 A，再松开 B 的 z 键 | 1 条过期提醒 | 0 条 |
| 撤销 A，B 继续按住 z 键 | 2 条重复提醒 | 1 条，仅含 B |
| 不撤权，松开 B 的 z 键 | 1 条，仅含 A | 1 条，仅含 A |

使用真实客户端、受控原生通道和会话收件箱。最终 14 项在 v5 上 2 项失败、12 项通过，在 v6 上全部通过。临时去掉程序结束时的提醒清理后，同样两项再次失败。原复审的三项对照独立回放通过。未操作真实桌面。

## v5 · 共享连接撤权与回放验证

- **R1**　应用撤权后立即使句柄失效并取消相关操作。同一连接按顺序释放被撤销句柄的输入，每次都等原生端确认。全部清理完成且没有有效句柄时才关闭空闲连接。不同连接独立处理。确认失败时保留撤权决定，报告 `INPUT_CLEANUP_UNCONFIRMED`，关闭该连接并停止任务后续 CUA 操作。
- **R2**　部分清理后按最终查询结果更新会话提醒。已释放的键鼠不再显示为按下，仍按住的输入继续可见。迟到的旧提醒失效，非会话重新绑定不会沿用上一回合的通知状态。
- **R3**　只更新 P3 回放、断言和夹具。两条 Headless 场景使用 `workspace-write` 和 `ask`，仅在回放中对三个指定调用逐一匹配参数并批准一次。断言审批顺序、变更结果、MCP ping 和持久化。保留拒绝路径和旧代会话。同步 18 份工具描述或提示词，其中 3 份同时反映 Standard 预设停用插件管理工具。生产审批策略未变。

P5 同一组 11 条断言在 v4 上 4 条失败、7 条通过，v5 上全部通过。临时副本移除四处关键行为后，同样 4 条失败。使用真实客户端、受控原生通道和会话收件箱，未操作真实桌面。SDK 与 Headless 定向回放从 11 条失败、5 条通过变为 16/16 通过。后续复审发现程序内撤权与结束查询的交互问题，见 v6 修正。P1、P2、P4 与 v4 仅邮件版本号不同。

另用本机 Chromium 1234 回放 5 个 Web 文件，修正 6 处快照差异后 30/30 通过。项目指定的浏览器构建 1228 未完成下载，该版本未验证。

## v3 四项修正的复验

| 项目 | v2 的失败证据 | 本轮复验结果 |
| --- | --- | --- |
| P1 · Linux Landlock | 旧 E2E 直接比较内核探针值，2 个文件 5 项失败 | 默认策略报告 `partial`。显式关闭网络隔离和路径遮蔽时，当前调用报告实际探针能力。加入两项对照后，后端 8/8、Bash 5/5 通过。 |
| P2 · 登录配置 | `verify-config-catalog` 返回 1，中英文均缺 `persistentSecret` | 重新生成目录，补全两种密钥模式和重启登录的双语说明，生成物校验通过。 |
| P4 · Auto 卸载与恢复 | 无合格受限预设时，事件仍保存 Auto 身份，2 项回归失败 | 先写入只读和询问策略，再记为 `custom`。移除插件后能恢复，原本仍属于 Auto 的会话保持准入检查。4 项定向测试通过。 |
| P5 · 共享连接 | 撤销一个应用时关闭整个连接，2 项回归失败 | 对应应用组的操作被取消，等待确认后返回。其他应用可继续使用同一连接。重新选择已撤销应用需要重新授权。2 项定向测试通过。 |

完整文档检查还发现旧版 SDK 预设和工具目录未与 Web 同步。P3 同步了 Standard 预设及双语说明，审批实现沿用 v2。P1、P4、P5 分别更新共享 API 目录中各自负责的部分，6 种顺序均得到相同结果。

## 原始基线与最终版本

在原始基线归档中仅替换 19 个测试文件和 2 个配套夹具文件，确认生产源码与基线相同。各组有交集，不累计用例数。基线失败包含缺少新接口和旧行为不符合新断言，数量不代表独立问题数。

| 测试组 | 基线失败 | v6 通过 |
| --- | ---: | ---: |
| P1 沙箱与 Shell 环境 | 17 | 79/79 |
| P2 浏览器登录 | 5 | 90/90 |
| P3 插件管理 | 1 | 32/32 |
| P4 Auto 与权限预设 | 12 | 82/82 |
| P5 CUA 与客户端传输 | 30，另有 2 个未处理错误 | 367/367 |
| Seatbelt 后端 | 3 | 12/12 |

## 综合验收

- macOS arm64，Node 24.24.0，pnpm 11.28.5。原验收清单 26 个文件 720/720，CUA 整包 31 个文件 976/976，SDK 及插件管理 35/35。
- 扩展套件 415 项通过。7 项依赖 PowerShell，1 项要求 Windows，沿用原有跳过条件。没有验证 Windows 或 Linux Bubblewrap 的内核行为。
- macOS Seatbelt 后端与 Bash 17/17。OrbStack Linux ARM64 内核上的 Landlock 后端与 Bash 13/13。使用仓库启动器源码编译的静态 musl 二进制，探针返回 `fully enforced`。没有将跳过计为通过。
- `typecheck` 5/5、`build:check` 2/2、`hygiene` 34/34、`doc-sync` 44/44。全仓 lint、类型断言、JSDoc 和差异空白检查通过。
- 每份补丁都通过 `git apply --check`、邮件正文提取再检查、反向检查。组合重放后 124 个文件与修复目录逐字节一致。额外独立验收 7/7，其中 5 个插件管理断言来自单独的验收夹具。没有执行会创建提交的 `git am`。
- 测试输出有 Vite 路径插件提示和 Node 进程监听器数量警告。仅使用暂存配置时，有三条既有的未使用禁用指令警告。全仓 lint 返回 0。

## 复验命令

在干净的基线仓库根目录运行。将 `patch_dir` 指向解压后的补丁文件夹。

```bash
patch_dir="../patches"
for patch in "$patch_dir"/*.patch; do
  git apply --check --whitespace=error-all "$patch" || exit 1
done
git apply --check --whitespace=error-all "$patch_dir"/*.patch
```

在已应用补丁并具备仓库依赖和构建产物的目录内复验。以下逐项对照命令的最后一行要求 macOS。

```bash
pnpm exec vitest run "packages/sandbox/sandbox-local/tests/local.spec.ts" "packages/util/bwrap/tests/bwrap.spec.ts" "packages/shell/shell-env/tests/shell-env.spec.ts"
pnpm exec vitest run "packages/host/authentication-token/tests/"
pnpm exec vitest run "packages/boot/plugin-manager/tests/tools.spec.ts"
pnpm exec vitest run "packages/experimental/auto-review/tests/auto-review.spec.ts" "packages/interaction/permission-presets/tests/permission-presets.spec.ts"
pnpm exec vitest run "packages/computer-use/cua/tests/application-access.spec.ts" "packages/computer-use/cua/tests/system-input.spec.ts" "packages/computer-use/cua-macos/tests/provider-lifecycle.spec.ts" "packages/computer-use/cua-animations/tests/plugin.spec.ts" "packages/computer-use/cua/tests/access.spec.ts" "packages/computer-use/cua/tests/native-client.spec.ts"
pnpm exec vitest run --config "vitest.e2e.config.ts" --retry=0 "packages/sandbox/sandbox-local/tests/seatbelt.e2e.ts"
```

综合检查使用以下命令。文档构建结束后再运行扫描文件的门禁，避免把短暂存在的 VitePress 文件当成源码。

```bash
pnpm exec vitest run --no-cache "packages/computer-use/cua/tests/native-client.spec.ts" -t "shared connection input cleanup"
pnpm exec vitest run "packages/experimental/auto-review/tests/auto-review.spec.ts" "packages/interaction/permission-presets/tests/permission-presets.spec.ts" "packages/computer-use/cua/tests/access.spec.ts" "packages/computer-use/cua/tests/native-client.spec.ts" -t "skips unsafe aliases|restores the direct Auto fallback|rejects persisted Auto|keeps unrelated work|cancels only the revoked"
pnpm exec vitest run \
  "packages/util/bwrap/tests/bwrap.spec.ts" \
  "packages/sandbox/sandbox-local/tests/local.spec.ts" \
  "packages/shell/shell-env/tests/shell-env.spec.ts" \
  "packages/shell/tool-bash/tests/" \
  "packages/host/authentication-token/tests/" \
  "packages/boot/plugin-manager/tests/tools.spec.ts" \
  "packages/interaction/permission-presets/tests/" \
  "packages/experimental/auto-review/tests/auto-review.spec.ts" \
  "packages/computer-use/cua/tests/application-access.spec.ts" \
  "packages/computer-use/cua/tests/system-input.spec.ts" \
  "packages/computer-use/cua-macos/tests/provider-lifecycle.spec.ts" \
  "packages/computer-use/cua-animations/tests/plugin.spec.ts"
pnpm exec vitest run \
  "packages/computer-use/cua/tests/"
pnpm exec vitest run \
  "packages/computer-use/cua/tests/access.spec.ts" \
  "packages/computer-use/cua/tests/session-apps.spec.ts" \
  "packages/computer-use/cua/tests/api.spec.ts" \
  "packages/computer-use/cua/tests/agent-scopes.spec.ts" \
  "packages/bundle/web-app/tests/cua-platform.spec.ts" \
  "packages/bundle/web-app/tests/web-app.spec.ts" \
  "packages/shell/tool-pwsh/tests/" \
  "packages/sandbox/sandbox/tests/"
pnpm exec vitest run "packages/bundle/sdk-preset/tests/" "packages/bundle/sdk-app/tests/sdk-app.spec.ts" "packages/boot/plugin-manager/tests/tools.spec.ts"
pnpm run test:snapshot -t "command-attachments|desktop-context|desktop-ptc-context|manual-compact|mcp-manager|plan-review|preset-session-resume|team-default-enabled|plugin-manager|fresh-round-trip|official-subagent-bundle|optional-string-editor|ptc-round|session-send-message|cua-run-code"
pnpm run build:artifacts
# 额外的 Web 回放需要本机已安装 Playwright 浏览器
pnpm run test:web:built "apps/web/tests/replay-round-trip.e2e.ts" "apps/web/tests/official-subagent-bundle.e2e.ts" "apps/web/tests/standalone-string-editor.e2e.ts" "apps/web/tests/ptc-round.e2e.ts" "apps/web/tests/session-send-message.snapshot.ts"
pnpm run verify-config-catalog
pnpm run doc-sync
pnpm run typecheck
pnpm run lint
pnpm run build:check
pnpm run hygiene
npx tsx "scripts/verify-no-unknown-casts.ts"
npx tsx "scripts/verify-export-jsdoc.ts"
git diff --name-only -z d87fa15e -- "*.ts" | xargs -0 pnpm exec tsx "scripts/run-oxlint.ts" --config ".oxlintrc.staged.json" --no-error-on-unmatched-pattern
git diff --check d87fa15e
```

平台集成测试分别运行。Linux 需要启用 Landlock 并构建本架构的启动器，两个文件都必须实际执行。

```bash
# macOS
pnpm exec vitest run --config "vitest.e2e.config.ts" --retry=0 "packages/sandbox/sandbox-local/tests/seatbelt.e2e.ts" "packages/shell/bash-sandbox/tests/seatbelt.e2e.ts"

# Linux
pnpm --dir "native/system" run build:ts
pnpm --dir "native/system" run build:native
pnpm exec vitest run --config "vitest.e2e.config.ts" --retry=0 "packages/sandbox/sandbox-local/tests/landlock.e2e.ts" "packages/shell/bash-sandbox/tests/landlock.e2e.ts"
```
