# MCP 状态机代码生成器架构工作流文档

> 新定位：Web 端描述状态机，导出结构化 JSON，由 MCP 编排 Codex 读取 JSON 并生成目标运行时代码。  
> 第一目标不是 Unity Editor，也不是完整行为树系统，而是跑通“状态机描述 -> JSON 契约 -> Codex 生成代码”的最小闭环。

## 1. 项目定位

项目暂定名：**MCP State Machine Maker**

核心目标：

1. 用户在 Web 页面中描述一个有限状态机（State Machine）。
2. Web 端把状态、转换、条件、动作、约束导出为稳定 JSON。
3. MCP 编排层读取 JSON，校验 schema，并组织 Codex 生成任务。
4. Codex 根据 JSON 和项目约束生成目标代码。
5. 第一目标代码平台为 Unity C#，但 JSON 契约保持平台无关。

一句话定义：

> 这是一个“状态机语义编辑 + MCP/Codex 代码生成”的工具链，而不是 Unity 内置编辑器。

---

## 2. 第一版不做什么

第一阶段明确不做：

- 不做 Unity Editor 图编辑器。
- 不做完整行为树系统。
- 不做复杂服务端协作平台。
- 不做模型自由写整个项目。
- 不做自动发布或远程部署。

第一阶段只追求：

```text
Web 描述状态机 -> 导出 JSON -> MCP/Codex 生成代码 -> 落到目标目录
```

---

## 3. 分层职责

### A. Web 编辑层

职责：让用户用图形化或表单方式描述状态机。

建议技术：

- `Vite`
- `React`
- `React Flow`
- 本地 JSON 导入/导出

核心能力：

- 创建 State。
- 创建 Transition。
- 编辑状态中文描述。
- 编辑进入动作 `onEnter`。
- 编辑更新动作 `onUpdate`。
- 编辑退出动作 `onExit`。
- 编辑转换条件 `condition`。
- 编辑优先级 `priority`。
- 导入/导出状态机 JSON。
- 后续可加“发送到 MCP”按钮。

Web 层原则：

- 只负责描述状态机，不生成最终业务代码。
- 所有输出必须符合 `state-machine.schema.json`。
- UI 坐标可以保留在 JSON 中，但 Codex 生成代码时不得依赖坐标。

### B. JSON Contract 层

职责：定义状态机的稳定语义输入。

核心文件：

- `schemas/state-machine.schema.json`
- `schemas/examples/wolf-ai.json`

JSON 至少包含：

- `schemaVersion`
- `machineId`
- `title`
- `description`
- `states`
- `transitions`
- `generation`
- `constraints`

示例结构：

```json
{
  "schemaVersion": "0.1.0",
  "machineId": "wolf_ai",
  "title": "狼 AI 状态机",
  "description": "狼会巡逻，发现敌人后追击，靠近后攻击，低血量时逃跑。",
  "states": [
    {
      "id": "patrol",
      "name": "巡逻",
      "description": "在出生点附近随机移动，寻找敌人。",
      "onEnter": ["选择一个巡逻点"],
      "onUpdate": ["移动到巡逻点", "检测敌人"],
      "onExit": []
    }
  ],
  "transitions": [
    {
      "id": "patrol_to_chase",
      "from": "patrol",
      "to": "chase",
      "condition": "发现敌人，并且自身血量高于 30%",
      "priority": 10
    }
  ],
  "generation": {
    "target": "unity-csharp",
    "namespace": "Game.AI.Generated",
    "outputDirectory": "Assets/Scripts/AI/Generated",
    "style": "finite-state-machine"
  },
  "constraints": {
    "forbiddenApis": ["System.IO", "System.Reflection", "Process"],
    "mustUseServices": ["CreatureSensorService", "CreatureActionService"],
    "doNotModify": ["Assets/Scripts/AI/Core"]
  }
}
```

### C. MCP 编排层

职责：接收状态机 JSON，校验、构造 Codex 任务、限制输出范围，并返回生成结果。

第一版可以先用本地脚本模拟 MCP 流程，后续再升级为正式 MCP Server。

建议模块：

- `validateStateMachine.ts`
- `buildCodexPrompt.ts`
- `generateCode.ts`
- `applyGeneratedFiles.ts`

建议能力：

- 校验 JSON schema。
- 检查状态 ID、转换边、重复状态、孤立状态。
- 根据 `generation.target` 选择生成模板。
- 组装 Codex prompt。
- 限制 Codex 只能写入允许目录。
- 输出生成文件清单、diff、warning、error。

MCP 工具接口可以设计为：

```text
validate_state_machine(json)
generate_code_from_state_machine(json)
preview_generated_files(machineId)
apply_generated_files(machineId)
```

### D. 目标运行时代码层

第一目标：Unity C#。

原则：

- Core 手写稳定，不让 Codex 改。
- Generated 目录由 Codex 生成，可以覆盖。

建议目录：

```text
unity/Assets/Scripts/AI/Core/
unity/Assets/Scripts/AI/Generated/
```

Core 层建议包含：

- `IState.cs`
- `StateMachineRunner.cs`
- `Blackboard.cs`
- `CreatureSensorService.cs`
- `CreatureActionService.cs`

Generated 层示例：

- `WolfAiStateMachine.cs`
- `WolfAiStateIds.cs`
- `WolfAiTransitions.cs`

---

## 4. 数据流

```text
Web Editor
  -> StateMachine JSON
  -> Schema Validation
  -> MCP Orchestrator
  -> Codex Generation Task
  -> Generated Code Preview
  -> Apply to Target Directory
  -> Unity Runtime Uses Generated Code
```

详细流程：

1. 用户在 Web 页面创建状态和转换。
2. Web 导出状态机 JSON。
3. MCP 层读取 JSON 并校验 schema。
4. MCP 层把 JSON、目标平台、禁止 API、允许目录组装为 Codex 任务。
5. Codex 生成 Unity C# 状态机文件。
6. Validator 检查输出路径、危险 API、命名空间、文件数量。
7. 合规后写入 `Generated` 目录。
8. Unity Runtime 引用生成状态机并运行。

---

## 5. 开发阶段

### 阶段 1：协议和示例

目标：先把 JSON 合约定稳。

任务：

- 创建 `schemas/state-machine.schema.json`。
- 创建 `schemas/examples/wolf-ai.json`。
- 创建 `mcp-orchestrator` 说明文档。
- 创建 `apps/web-editor` 说明文档。
- 创建 `unity` 说明文档。

验收标准：

- 示例 JSON 可以完整表达一个简单怪物 AI 状态机。
- 状态、转换、动作、条件、生成目标、约束都在 JSON 中可追踪。

### 阶段 2：Web 状态机编辑器

目标：能可视化编辑并导出 JSON。

任务：

- 初始化 `apps/web-editor`。
- 实现节点图编辑。
- 实现状态详情面板。
- 实现转换详情面板。
- 实现 JSON 导入/导出。

验收标准：

- 用户不手写 JSON 也能创建状态机。
- 导出的 JSON 符合 schema。

### 阶段 3：MCP/Codex 生成链路

目标：让 JSON 能驱动代码生成。

任务：

- 实现本地 orchestrator。
- 实现 schema 校验。
- 实现 prompt builder。
- 实现生成结果预览格式。
- 实现允许目录写入。

验收标准：

- 输入 `wolf-ai.json` 后，可以生成 Unity C# 文件草案。
- 生成文件只落入 `Generated` 目录。

### 阶段 4：Unity Runtime 最小底座

目标：Unity 能使用生成代码。

任务：

- 手写 Core 状态机运行接口。
- 手写 `CreatureSensorService` 和 `CreatureActionService` 抽象。
- 接入 Generated 状态机。

验收标准：

- Unity 场景中的一个生物可以运行生成状态机。
- 状态切换可通过日志观察。

---

## 6. 建议目录结构

```text
apps/
  web-editor/
    src/
      App.tsx
      graph/
      inspector/
      export/

schemas/
  state-machine.schema.json
  examples/
    wolf-ai.json

mcp-orchestrator/
  src/
    validateStateMachine.ts
    buildCodexPrompt.ts
    generateCode.ts
    applyGeneratedFiles.ts
  README.md

unity/
  Assets/
    Scripts/
      AI/
        Core/
        Generated/

todo/
  mcp-behavior-tree-architecture-workflow.md
  mcp-behavior-tree-architecture.html
```

---

## 7. 关键约束

- Codex 读取的是 JSON contract，不读取 Web UI 内部状态。
- Codex 只能写入 `Generated` 或配置允许的输出目录。
- `Core` 目录由人手写维护，默认禁止模型修改。
- JSON schema 必须版本化。
- 状态 ID 必须稳定，不依赖显示名。
- 中文描述用于语义生成，但生成结果必须落到明确接口和服务调用。
- 禁止生成代码直接使用危险 API。
- 生成结果必须可预览后再应用。

---

## 8. 风险点

### 状态描述太模糊

对策：每个 State 拆成 `description`、`onEnter`、`onUpdate`、`onExit`，每个 Transition 单独写 `condition`。

### Codex 生成过度发挥

对策：固定 Core 接口，只允许生成 `Generated` 目录文件。

### JSON 协议频繁变化

对策：保留 `schemaVersion`，先从 `0.1.0` 开始。

### Unity Runtime 被生成代码污染

对策：Core 和 Generated 分离，Generated 可删可重建。

---

## 9. 当前最小任务清单

1. 定义 `state-machine.schema.json`。
2. 写一个 `wolf-ai.json` 示例。
3. 搭建 `apps/web-editor` 的最小编辑器。
4. 写 `mcp-orchestrator` 的校验和 prompt builder。
5. 写 Unity Core 状态机接口。
6. 让 Codex 只生成 `Generated` 目录代码。
