# MCP State Machine Maker

Web 端描述状态机，导出 JSON Contract，再由 MCP/Codex 根据 JSON 生成目标运行时代码。

当前最小落地范围：

```text
Web JSON 编辑器 -> StateMachine JSON -> MCP Prompt Builder -> Unity C# Core + Generated 边界
```

## 关键边界

- `unity/Assets/Scripts/AI/Core`：人工维护的稳定接口和运行器，默认不允许 Codex 修改。
- `unity/Assets/Scripts/AI/Generated`：Codex 生成目录，可删除、覆盖、重建。
- 动作和条件由额外 MonoBehaviour 脚本挂在生物对象上，通过 `IAiAction` / `IAiCondition` 接口注册。
- 状态机只负责编排状态、动作、条件和转换，不直接写寻路、动画、攻击等具体业务逻辑。

## 快速入口

1. 打开 `apps/web-editor/index.html`，编辑并导出状态机 JSON。
2. 查看示例：`schemas/examples/wolf-ai.json`。
3. 生成 Codex 任务提示词：

```bash
node mcp-orchestrator/src/build-codex-prompt.mjs schemas/examples/wolf-ai.json
```

4. Unity 最小底座在 `unity/Assets/Scripts/AI/Core`。
5. 示例生成定义在 `unity/Assets/Scripts/AI/Generated/WolfAiStateMachineDefinition.cs`。

## Unity 使用方式

在生物 GameObject 上挂：

- `StateMachineRunner`
- `WolfAiStateMachineDefinition`
- 若干实现 `IAiAction` 的动作组件
- 若干实现 `IAiCondition` 的条件组件

然后在 `StateMachineRunner` 的 `Definition Provider` 字段里拖入 `WolfAiStateMachineDefinition` 组件。
