# DSH-P3：`danger-full-access` 下 `plugin_manager` 不触发新的审批

## 提交信息

| 字段 | 内容 |
|---|---|
| 报告标题 | DeepSeek Harness d87fa15e：danger-full-access 会话中的 plugin_manager 持久化操作不产生新审批 |
| 漏洞类型 | 持久化控制面缺少独立授权 / 权限管理缺陷 |
| 建议等级 | High |
| 影响产品 | `deepseek-ai/deepseek-harness` |
| 影响版本 | `v0.3.0-rc.3`，commit `d87fa15ef2c744cab21b4684eb7bd3d882c36a39` |
| 验证平台 | macOS 26.5.1 arm64，Node v24.24.0 |
| 验证日期 | 2026-12-17 |
| 验证状态 | 已动态验证（工具级；PluginManager 操作使用 spy） |
| 提交人 / 联系方式 | 待填写 |

## 一、漏洞摘要

`plugin_manager` 每次执行都调用 `approveEscalation({ requestedMode: 'danger-full-access' })`。当当前会话的 `effectiveMode` 也是 `danger-full-access` 时，`approveEscalation` 在 `escalation.ts:225` 直接返回，不调用 `approver.request()`。同时 `danger-full-access` 预设的 `approval` 是 `never`，因此这个会话中的插件安装、配置修改等持久化操作没有新的确认事件。

## 二、前置条件

1. 当前会话处于 `danger-full-access`（或 approval 已被配置为自定义放行）。
2. Web `standard` 预设加载了 `tool-plugin-manager`。

## 三、复现环境与命令

```text
源码：deepseek-harness/，HEAD d87fa15e
平台：macOS 26.5.1 arm64，Node v24.24.0
```

```sh
cd deepseek-harness
pnpm exec vitest run packages/boot/plugin-manager/tests/tools.spec.ts \
  -t "rejects never policy without prompting and keeps full-access calls prompt-free" \
  --reporter=verbose
pnpm exec vitest run packages/sandbox/sandbox/tests/escalation.spec.ts \
  -t "repeating danger-full-access succeeds without asking for approval" \
  --reporter=verbose
```

也可通过同一 PoC 入口运行：

```sh
bash pocs/run-path3-test.sh
```

## 四、实际结果

```text
RUN  v4.1.11
✓ tools.spec.ts > rejects never policy without prompting and keeps full-access calls prompt-free
Test Files  1 passed (1)
Tests  1 passed | 31 skipped (32)

RUN  v4.1.11
✓ escalation.spec.ts > approveEscalation > repeating danger-full-access succeeds without asking for approval
Test Files  1 passed (1)
Tests  1 passed | 21 skipped (22)
```

真实 Terminal 窗口截图（只保留内容区域，已裁去标题栏和空白）：

![DSH-P3 真实 Terminal 窗口截图](../screenshots/path3-terminal.png)

测试使用真实 `plugin_manager` 工具、`ToolRuntime`、`ApprovalService` 与 `approveEscalation`，只把 PluginManager 操作替换成 spy：

- `workspace-write` + `approval: never`：`set_plugin` 被拒，manager 未被调用。
- 会话改为 `danger-full-access` 后：`set_plugin` 成功，manager 调用一次。
- `approval/request` 监听器调用次数为 0。

## 五、关键源码

- `packages/boot/plugin-manager/src/tools.ts:105-111`：所有动作在工具执行前调用 `approveEscalation({ requestedMode: 'danger-full-access' })`。
- `packages/sandbox/sandbox/src/escalation.ts:223-225`：请求模式等于生效模式时直接返回。
- `packages/bundle/base/cordis.patch.yml:285-296`：`danger-full-access` 预设的 approval 是 `never`。
- `packages/bundle/web-app/presets/standard.patch.yml:133-135`：Web standard 预设加载 `tool-plugin-manager`。

## 六、影响

在已经处于最大权限的会话中，模型再调用 `plugin_manager` 修改 profile、安装或卸载插件时，不会再出现确认。持有该会话的提示注入可以借此执行持久化插件管理操作，并在后续会话保持影响。这不是从受限沙箱越权，而是绝对权限会话中的持久化控制面缺少独立确认。

## 七、修复建议

1. 对安装、配置修改、卸载、版本豁免等持久化操作使用独立于通用沙箱提权的审批，即使当前是 `danger-full-access` 也要求显式确认。
2. 默认从 `standard` 预设移除 `plugin_manager`，或只对无副作用的列表操作暴露为自动允许。
3. 区分“读取列表”和“持久化修改”的风险等级，不要共享同一个短路。

## 八、验证边界

- 这是工具级动态验证，测试执行了真实工具实现与审批栈；PluginManager 操作是 spy，未安装真实插件。
- 仅在 macOS 上动态验证；没有验证插件实际加载后的代码执行。
- 截图是真实 Terminal 窗口，只裁去标题栏与空白。

## 九、复现材料

- `pocs/run-path3-test.sh`
- `evidence/path3.json`
- `evidence/path3.vitest.log`
- `evidence/path3-escalation.vitest.log`
- `screenshots/path3-terminal.png`
