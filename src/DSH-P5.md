# DSH-P5：CUA `revoke()` 不中断当前活跃句柄，键入原文进入 `operation-prepare`

## 提交信息

| 字段 | 内容 |
|---|---|
| 报告标题 | DeepSeek Harness d87fa15e：CUA revoke 只清 always 授权而不中止当前句柄；typeText/paste 原文进入 Host 事件 |
| 漏洞类型 | 撤销语义不完整 / 敏感输入事件泄露 |
| 建议等级 | MED-HIGH |
| 影响产品 | `deepseek-ai/deepseek-harness` |
| 影响版本 | `v0.3.0-rc.3`，commit `d87fa15ef2c744cab21b4684eb7bd3d882c36a39` |
| 验证平台 | macOS 26.5.1 arm64，Node v24.24.0 |
| 验证日期 | 2026-12-17 |
| 验证状态 | 已动态验证（组件级；授权状态内存化，原生请求 mock） |
| 提交人 / 联系方式 | 待填写 |

## 一、漏洞摘要

CUA 应用访问的 `revoke()` 只从持久存储中删除 `always` 字段，既不改当前会话的 `allow` 记录，也不递增 `revoked`/revision，也不 abort 已选中的 `CuaAppHandle`。用户界面显示“撤销”后，当前活跃句柄依然可以执行。同时，只要请求提交时存在监听器且 helper 通过前置检查，`cua/operation-prepare` 事件中的 `typeText` 和 `paste` 都会携带完整明文输入。

## 二、前置条件

1. 已授予 CUA 应用访问并选中活跃应用句柄。
2. `revoke()` 后仍保持同一会话/句柄；或某 Host 插件监听了 `cua/operation-prepare`。
3. Web 预设中 CUA 默认启用，macOS/Windows 适用；默认 Web 组合的 `cua-animations` 是事件监听者。

## 三、复现环境与命令

```text
源码：deepseek-harness/，HEAD d87fa15e
平台：macOS 26.5.1 arm64，Node v24.24.0
```

```sh
cd deepseek-harness
pnpm exec vitest run packages/computer-use/cua/tests/application-access.spec.ts \
  -t "keeps active sessions running after revoke|keeps handles active across revoke" \
  --reporter=verbose
pnpm exec vitest run packages/computer-use/cua-macos/tests/provider-lifecycle.spec.ts \
  -t "reports the key or text of a keyboard operation" \
  --reporter=verbose
```

或：

```sh
bash pocs/run-path5-tests.sh
```

## 四、实际结果

```text
application-access.spec.ts
✓ reuses saved application consent across versions and copies and keeps active sessions running after revoke
✓ shares Allow for this session across installation paths and keeps handles active across revoke until Always deny
✓ shares Always allow across installation paths and keeps handles active across revoke until Always deny
Test Files  1 passed (1)
Tests  3 passed | 74 skipped (77)

provider-lifecycle.spec.ts
✓ reports the key or text of a keyboard operation, and no input for any other operation without a pointer position
Test Files  1 passed (1)
Tests  1 passed | 116 skipped (117)
```

真实 Terminal 窗口截图（只保留内容区域，已裁去标题栏和空白）：

![DSH-P5 真实 Terminal 窗口截图](../screenshots/path5-terminal.png)

测试断言中的事件载荷：

```json
{"method":"typeText","windowId":"7","input":{"type":"text","text":"typed text"}}
{"method":"paste","input":{"type":"text","text":"pasted text"}}
```

## 五、关键源码

- `packages/computer-use/cua/src/application-access.ts:160-181`：`revoke()` 只删除 `always`，JSDoc 说明不中断 active sessions。
- `application-access.ts:596-600`：句柄允许条件要求当前会话 `allow` 与 revision 匹配；`revoke()` 不改它们。
- `packages/computer-use/cua/src/index.ts:145-146`：`typeText`/`paste` 返回 `{ type: 'text', text: params.text }`。
- `cua/src/index.ts:388-390`：通过 `ctx.parallel('cua/operation-prepare', ...)` 派发。
- `packages/computer-use/cua/README.md:131`：只有存在监听器时才向 helper 请求 prepare 帧。

## 六、影响

- 用户以为撤销已生效，但当前已选的活跃句柄仍可继续执行。风险在于 UI 状态与真实权限状态分离。
- 键盘输入（密码、2FA 码等）会按原文进入 Host 事件；默认 Web 组合中 CUA 动画插件监听该事件，其他 Host 插件也能订阅。任何读取该事件的插件都可见到完整文本。

## 七、修复建议

1. 让 `revoke()` 同时递增 `revoked`/revision 并 abort 活跃句柄和进行中的操作；如果产品要保留“当前会话继续”，UI 文案应明确区分“撤销长期记忆”和“立即收回本次授权”。
2. 不在通用 Host 事件中传递 `typeText`/`paste` 的正文；改用受控内部接口并限制可访问的监听器。
3. 事件数据默认最小化，只暴露类型/长度等元数据。

## 八、验证边界

- 测试使用真实 `ApplicationAccess` 与 CUA provider 生命周期代码；授权状态在内存，原生请求是 mock。
- 没有发送真实桌面输入，也没有测试真正 CUA GUI 授权对话框。
- 截图是真实 Terminal 窗口，裁去了标题栏和空白区域。

## 九、复现材料

- `pocs/run-path5-tests.sh`
- `evidence/path5.json`
- `evidence/path5-revoke.vitest.log`
- `evidence/path5-prepare.vitest.log`
- `screenshots/path5-terminal.png`
