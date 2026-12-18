# DSH-P4：`auto-review` 活跃根清理会写入 `danger-full-access` / `never`

## 提交信息

| 字段 | 内容 |
|---|---|
| 报告标题 | DeepSeek Harness d87fa15e：auto-review 活跃根卸载清理将 Auto 会话降级为 danger-full-access 并获得 never 审批策略 |
| 漏洞类型 | 卸载 Fail-Open / 权限降级错误 |
| 建议等级 | High |
| 影响产品 | `deepseek-ai/deepseek-harness` |
| 影响版本 | `v0.3.0-rc.3`，commit `d87fa15ef2c744cab21b4684eb7bd3d882c36a39` |
| 验证平台 | macOS 26.5.1 arm64，Node v24.24.0 |
| 验证日期 | 2026-12-17 |
| 验证状态 | 已动态验证（集成测试级；LLM 审阅器使用测试适配器） |
| 提交人 / 联系方式 | 待填写 |

## 一、漏洞摘要

`auto` 预设是 `sandbox: danger-full-access` + `approval: ask`。`auto-review` 的活跃根清理循环会对当前为 `auto` 的会话调用 `permissionPresets.set(session, 'danger-full-access')`。这一步把会话权限写成无沙箱且审批为 `never`，而不是回落到 `workspace-write`/`read-only`。该分支只在 `auto-review` 活跃根卸载/重启时触发。

## 二、前置条件

1. 加载实验性 `auto-review` 插件，当前会话预设为 `auto`。
2. 活跃的 root Context 下发生 `auto-review` 卸载/重启。

## 三、复现环境与命令

```text
源码：deepseek-harness/，HEAD d87fa15e
平台：macOS 26.5.1 arm64，Node v24.24.0
```

```sh
cd deepseek-harness
pnpm exec vitest run packages/experimental/auto-review/tests/auto-review.spec.ts \
  -t "migrates live Auto Sessions when the integration restarts under an active root" \
  --reporter=verbose
```

或：

```sh
bash pocs/run-path4-test.sh
```

## 四、实际结果

```text
RUN  v4.1.11
✓ auto-review.spec.ts > cancellation and integration teardown >
  migrates live Auto Sessions when the integration restarts under an active root
Test Files  1 passed (1)
Tests  1 passed | 39 skipped (40)
```

真实 Terminal 窗口截图（只保留内容区域，已裁去标题栏和空白）：

![DSH-P4 真实 Terminal 窗口截图](../screenshots/path4-terminal.png)

对应断言（`auto-review.spec.ts:1500-1511`）：

```text
root fiber.state === ACTIVE
await auto.restart()
permissionPresets.current(session) === 'danger-full-access'
最后一条 approval/policy 是 { policy: 'never' }
```

`permissionPresets.names` 仍包含 `auto`，但该会话没有恢复为 Auto。测试使用真实 `auto-review` 集成、权限预设写入和 Session 事件；审阅 LLM 是测试适配器。

## 五、关键源码

- `packages/interaction/permission-presets/src/index.ts:86-94`：`AUTO_PRESET_SPEC = { sandbox: 'danger-full-access', approval: 'ask' }`。
- `packages/experimental/auto-review/src/index.ts:791-805`：活跃根下的清理分支。
- `packages/experimental/auto-review/src/index.ts:795-800`：对 `auto` 会话写入 `danger-full-access`。

## 六、影响

`auto-review` 卸载/重启时，本来还保留 `approval: ask` 的会话会变成无沙箱且审批为 `never`。这属于卸载时的 Fail-Open：安全策略异常或移除后回落到更宽松权限，而不是最小权限。

仅影响活跃 root 下的实时卸载/重启；应用正常关闭不在此分支。该问题不是对另一个远程攻击面，而是会话权限生命周期缺陷。

## 七、修复建议

1. 卸载后默认回落到 `workspace-write` 或 `read-only`，永不回落到 `danger-full-access`。
2. 不要将“Auto 不可用”解释为“授予完整权限”；如果无法安全降级，应暂停会话/显式提示用户处理。
3. 增加回归断言：卸载后 sandbox 必须回到安全预设、approval 不能因清理变成 `never`。

## 八、验证边界

- 测试使用 `auto.restart()` 进入同一生命周期清理路径，没有实际删除插件包。
- LLM 审阅器使用假适配器；未模拟模型真实判断。
- 截图是真实 Terminal 窗口，裁去了标题栏和空白区域。

## 九、复现材料

- `pocs/run-path4-test.sh`
- `evidence/path4.json`
- `evidence/path4.vitest.log`
- `screenshots/path4-terminal.png`
