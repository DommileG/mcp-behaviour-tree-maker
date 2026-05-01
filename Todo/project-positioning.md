# 项目定位：Unity AI Prompt Graph

## 一句话

用类似 ComfyUI 的 Web 二维卡片画布，画状态方格、写自然语言行为和触发条件，生成 Codex 可以执行的 Unity AI 规格书。

## 它是什么

这是一个 **可视化 Prompt 编排器 / 低代码 AI 任务图**。

用户在 Web 页面里描述：

- 目标对象是什么。
- 需要 Codex 先扫描哪些项目文件。
- 有哪些 AI 状态，以及它们在二维画布上的布局。
- 每个状态进入时做什么。
- 每个状态持续行为是什么。
- 每个状态退出时做什么。
- 什么时候切换到下一个状态。
- Codex 实现时必须注意什么。

系统输出两份内容：

- 人类可读的 Markdown 规格书。
- 机器可读的 JSON 状态图。

这两份内容一起交给 Codex，帮助它稳定理解需求并修改 Unity 项目。

## 第一版暂时不做

- 不做 MCP。
- 不做 Unity Editor 插件。
- 不做自动写入 Unity 项目。
- 不做复杂后端。
- 不强制 Unity Runtime 架构。

## 第一版目标

```text
拖/填状态方格 -> 写自然语言条件 -> 生成 Codex Prompt -> 交给 Codex 扫描并修改 Unity 项目
```

第一版成功标准：

- Web 页面能编辑状态方格。
- Web 页面能拖动状态方格，并用连线显示状态转换。
- Web 页面能编辑自然语言转换条件。
- Web 页面能生成完整 Codex Markdown prompt。
- Web 页面能同步输出 JSON 状态图。
- 用户可以把 prompt 直接交给 Codex 使用。

## 技术边界

### WebUI

负责把模糊设计整理成结构化规格。

### Codex Prompt

负责告诉 Codex 目标、状态、条件、扫描范围、实现限制。

### JSON Spec

负责防止 Codex 漏状态、漏条件、漏优先级。

### MCP

第二版再考虑。

MCP 的价值是让 AI 自动读取项目、搜索文件、运行编译、收集错误日志。它不是第一版需求表达层的核心。

### Unity

第一版只作为 Codex 的目标项目。

Unity 运行时骨架可以保留，但不作为 WebUI 第一版启动条件。

## 推荐命名

项目名：`unity-ai-prompt-graph`

当前仓库名可以暂时保留为：`mcp-behaviour-tree-maker`

仓库名后续可以改，当前优先把第一版工具跑通。
