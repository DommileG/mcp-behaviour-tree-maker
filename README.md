# Unity AI Prompt Graph

Unity AI Prompt Graph 是一个面向 Unity AI / 状态机开发的可视化 Prompt 编排器。

它用类似 ComfyUI 的二维卡片画布描述状态、触点和状态转换，然后导出给 Codex / Claude Code 使用的精简 JSON 与 Prompt。项目还提供本地 API 和 MCP，让 AI 编码工具可以读取状态机工程、扫描 Unity 项目上下文，并在用户确认后由 Codex / Claude Code 负责写入 Unity 代码。

## 功能简介

- 可视化编辑 Unity AI 状态机。
- 状态卡片支持自然语言描述状态职责和执行内容。
- 转换标签支持触点选择、拖拽排序和跨卡片移动。
- 导出完整工程文件：包含 UI 布局。
- 导出精简 AI JSON：不包含 UI，只保留给 AI 生成代码所需的信息。
- 本地 FastAPI 后端负责保存、读取、校验和导出 Prompt。
- MCP 支持 Codex 与 Claude Code 读取状态机工程和 Unity 项目上下文。
- MCP 默认不直接修改 Unity 文件，实际代码修改由 Codex / Claude Code 执行。

## 项目结构

```text
apps/web-editor        React + Vite 前端画布
apps/api               FastAPI 本地后端
apps/mcp-state-graph   MCP server
state_graph_core       API 与 MCP 共用的状态图规范处理逻辑
scripts                启动和绑定脚本
schemas                当前 AI spec JSON schema 与示例
unity                  Unity 旧 runtime 参考与示例
projects               本地保存的状态机工程目录，默认不提交工程文件
```

## 当前主契约

当前主路径只维护一套规格：

```text
unity-ai-state-project  WebUI 保存的完整工程，包含 UI 布局
unity-ai-codex-spec     导出给 Codex / Claude Code 的精简规格，不包含 UI
```

API 和 MCP 共用 `state_graph_core` 里的 normalize、validate、export spec、export prompt 逻辑。`unity/` 里的 `IAiAction` / `IAiCondition` runtime 暂时只作为旧方案参考；后续要生成哪种 Unity 代码，会在这个精简契约上继续收敛。

当前 `codegen` 契约约定 generated 层仍是一个可覆盖的流程控制 partial 文件；user 层按状态卡片拆分 partial `.cs` 文件。每个状态文件包含该状态的 `Enter/Tick/Exit` 和从该状态出发的转换判断，Any State / global 转换单独进入 `AnyState` partial 文件。

## 本地启动

在仓库根目录执行：

```zsh
./run-dev.sh
```

启动后访问：

```text
WebUI: http://127.0.0.1:5173
API:   http://127.0.0.1:8787
```

前端会优先调用本地 API 生成 Prompt 和精简 JSON。如果 API 没启动，前端会退回本地导出。

## 基本使用流程

1. 打开 WebUI。
2. 在画布上创建状态卡片。
3. 为每个状态填写 ID、备注、职责和执行内容。
4. 在右侧转换栏添加转换条件。
5. 在触点面板定义外部触点和内部触点。
6. 将转换标签拖线连接到目标状态。
7. 在 `Prompt / JSON` 面板导出 Codex / Claude Code 可读规格。
8. 让 Codex / Claude Code 根据规格扫描 Unity 项目并生成代码。

## 文件类型

```text
*.ai-state-project.json  完整工程文件，包含 UI 布局
*.ai-state-spec.json     给 AI / Codex / Claude Code 的精简规格，不包含 UI
```

`projects/` 目录用于本地保存工程文件。默认忽略生成的工程文件，避免误提交个人项目内容。

## MCP 使用

本项目提供 `unity_ai_state_graph` MCP。它可以：

```text
读取/保存状态机工程 JSON
导出精简 AI spec
导出 Prompt
基础校验状态图
只读扫描 Unity 项目
搜索和读取 Unity C# 脚本
为 Codex / Claude Code 构建上下文包
```

它不会直接修改 Unity 文件。

## 在 Unity 项目中绑定 Codex 和 Claude Code

进入你的 Unity 项目根目录，执行：

```zsh
/path/to/mcp-behaviour-tree-maker/scripts/bind-ai-tools-mcp.zsh
```

该脚本会在 Unity 项目中生成：

```text
.codex/config.toml
.mcp.json
```

之后在该 Unity 项目根目录启动：

```zsh
codex
```

或：

```zsh
claude
```

启动流程：

```text
Codex / Claude Code 启动
-> 自动启动 unity_ai_state_graph MCP
-> MCP 自动启动 WebUI + API
-> AI 客户端退出
-> MCP 退出
-> 如果 WebUI + API 是 MCP 启动的，则自动关闭
```

如果 `5173` 或 `8787` 已经有服务在运行，MCP 不会重复启动，也不会在退出时杀掉已有服务。

Claude Code 第一次读取项目级 `.mcp.json` 时通常会要求批准，批准即可。

## 许可证

本项目使用 GNU General Public License v3.0。详见 [LICENSE](LICENSE)。
