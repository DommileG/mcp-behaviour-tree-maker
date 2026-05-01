# Unity AI Prompt Graph 第一版工作流

> 当前定位：先不做 MCP。第一版先做 Web 端“二维状态方格 + 连线条件 -> Codex 规格书”的可用工具。

## 1. 核心目标

用户通过 WebUI 把 Unity AI 需求整理成 Codex 可执行规格书。

目标链路：

```text
用户填写状态图
  -> WebUI 生成 Markdown Prompt
  -> WebUI 同步输出 JSON Spec
  -> 用户交给 Codex
  -> Codex 扫描 Unity 项目并提出修改计划
  -> Codex 实现状态机代码
```

## 2. 为什么第一版不做 MCP

WebUI 和 MCP 在“需求表达”这一层会重复。

第一版真正需要解决的是：

- 把脑子里的怪物 AI 设计拆成清晰状态。
- 把每个状态的行为写清楚。
- 把状态切换条件写清楚。
- 把 Codex 需要扫描的项目范围写清楚。
- 把实现要求写清楚。

MCP 更适合作为第二版工具层：

- 自动读取 `Assets/Scripts`。
- 自动搜索类名和方法名。
- 自动读取 `Packages/manifest.json`。
- 自动整理 Unity 编译日志。
- 自动把 WebUI 规格交给 Codex 并应用结果。

## 3. 第一版数据结构

第一版 JSON 是 Codex 任务规格，不是运行时状态机代码。

核心结构：

```json
{
  "schemaVersion": "1.0.0",
  "documentType": "unity-ai-codex-spec",
  "task": {
    "title": "EnemyCreature AI 状态机",
    "targetObject": "EnemyCreature",
    "targetModule": "Unity AI",
    "goal": "创建一个可维护的敌人状态机。",
    "projectScanHints": [
      "搜索 Enemy、Creature、StateMachine、Animator、Movement、Health 相关脚本。"
    ],
    "implementationRequirements": [
      "先输出计划修改的文件和原因，等待确认后再改代码。"
    ]
  },
  "states": [
    {
      "id": "idle",
      "name": "Idle",
      "purpose": "敌人静止等待，周期性检查附近是否有玩家。",
      "enterAction": "停止移动，播放待机动画。",
      "behavior": ["保持原地不动。"],
      "exitAction": "清理待机计时器。",
      "requiredData": ["playerDistance"],
      "codexNotes": "如果项目已有感知组件，复用它。"
    }
  ],
  "transitions": [
    {
      "id": "idle_to_chase",
      "from": "idle",
      "to": "chase",
      "condition": "玩家距离小于等于 8 米。",
      "requiredData": ["playerDistance"],
      "priority": 50,
      "codexNotes": ""
    }
  ]
}
```

## 4. WebUI 第一版功能

- 编辑任务标题。
- 编辑目标对象。
- 编辑整体目标。
- 编辑项目扫描提示。
- 编辑实现要求。
- 添加或覆盖状态方格。
- 在二维画布中拖动状态方格。
- 添加转换条件。
- 用卡片之间的连线显示转换条件。
- 生成 Markdown prompt。
- 输出 JSON spec。
- 下载 prompt。
- 下载 JSON。
- 从 JSON 应用修改。

## 5. Codex Prompt 输出格式

输出应该同时包含：

- `Target`
- `Goal`
- `Required Project Scan`
- `States`
- `Transition Index`
- `Implementation Requirements`
- `Execution Instructions For Codex`
- `Machine Readable JSON`

这样 Codex 既能读自然语言意图，也能用 JSON 避免漏状态和漏条件。

## 6. 目录职责

```text
apps/web-editor/
  第一版 Web 工具入口

schemas/ai-task-graph.schema.json
  第一版 JSON 规格草案

schemas/examples/codex-task-wolf-ai.json
  第一版示例规格

unity/
  后续 Unity 运行时资产，第一版不强依赖

mcp-orchestrator/
  第二版 MCP 化时再使用
```

## 7. 下一阶段判断标准

只有当这些事情反复手动发生时，再做 MCP：

- 每次都要手动告诉 Codex 项目结构。
- 每次都要手动搜索同一批 Unity 脚本。
- 每次都要手动整理编译错误。
- 每次都要手动复制生成文件。
- 每次都要手动确认 Prefab、Scene、Animator 参数。

到那时 MCP 才从“概念”变成真正节省时间的工具层。
