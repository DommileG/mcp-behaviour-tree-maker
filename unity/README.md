# Unity Runtime Reference

这个目录保留旧版 `IAiAction` / `IAiCondition` runtime 作为参考样例。

当前 WebUI/API/MCP 的主导出契约是 `two-layer-partial`：generated partial 负责流程，user partial 负责状态行为和转换判断。后续真正生成 Unity 文件时，以当前精简 spec 为准，再决定是否继续保留、改造或删除这里的旧 runtime。

## 旧 runtime 规则

- `Core` 目录由人工维护。
- `Generated` 目录由 Codex 生成，可重复覆盖。
- 具体动作和条件通过 MonoBehaviour 组件挂载在生物 GameObject 上。
- 状态机运行器只通过 `IAiAction` 和 `IAiCondition` 调用这些组件。

## 最小挂载方式

在同一个 GameObject 上挂：

- `StateMachineRunner`
- 一个实现 `IStateMachineDefinitionProvider` 的 generated definition，例如 `WolfAiStateMachineDefinition`
- 若干实现 `IAiAction` 的组件
- 若干实现 `IAiCondition` 的组件

`StateMachineRunner` 启动时会扫描同一个 GameObject 上的 MonoBehaviour，按 `Id` 注册 action 和 condition。
