# Unity Runtime

Unity 侧第一阶段只保留运行时底座，不做 Unity Editor 图形编辑器。

## 核心规则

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
