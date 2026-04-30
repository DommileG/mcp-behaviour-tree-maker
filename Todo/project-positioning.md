# 项目定位：MCP State Machine Maker

## 一句话

用 Web 描述状态机，用 JSON 约束语义，用 MCP 编排 Codex 生成目标运行时代码。

## 它是什么

这是一个状态机代码生成工具链。

用户在 Web 页面里描述：

- 有哪些状态。
- 每个状态进入时做什么。
- 每个状态更新时做什么。
- 每个状态退出时做什么。
- 状态之间如何切换。
- 生成代码时必须遵守哪些约束。

系统把这些信息保存成稳定 JSON，再交给 MCP/Codex 生成代码。

## 它暂时不是什么

第一版暂时不是：

- Unity Editor 插件。
- 行为树编辑器。
- 通用游戏 AI 框架。
- 自动发布平台。
- 让模型自由改项目的自动程序员。

## 第一版目标

```text
Web 状态机描述 -> JSON Contract -> MCP/Codex -> Unity C# Generated Code
```

第一版成功标准：

- 能用 Web 页面描述一个怪物 AI 状态机。
- 能导出符合 schema 的 JSON。
- Codex 能根据 JSON 生成 Unity C# 状态机代码。
- 生成代码只进入允许目录。
- Unity Core 代码由人维护，Generated 代码可重复生成。

## 技术边界

### Web 端

负责编辑和导出 JSON。

不负责最终业务代码生成。

### JSON Schema

负责稳定表达状态机语义。

它是 Web、MCP、Codex、Unity 之间的共同协议。

### MCP 编排层

负责校验 JSON、构建 Codex 任务、限制输出目录、收集生成结果。

### Codex

负责根据 JSON 生成目标代码。

不能自由修改 Core 目录。

### Unity

第一阶段只作为目标运行时。

不做 Unity 内图形编辑器。

## 推荐命名

项目名：`mcp-state-machine-maker`

当前仓库名仍可保留为：`mcp-behaviour-tree-maker`

原因：仓库名后续可以改，但当前阶段先把核心链路跑通更重要。
