# Unity AI Prompt Graph

Web 端用类似 ComfyUI 的二维卡片画布，把“状态方格 + 自然语言行为 + 自然语言触发条件”整理成 Codex 可执行规格书。

第一版先不做 MCP。当前目标是：

```text
Web 设计状态图 -> 生成 Markdown 规格书 + JSON 状态图 -> 交给 Codex 修改 Unity 项目
```

## 第一版边界

- WebUI 负责表达设计意图，不直接写 Unity 代码。
- 输出内容包含人类可读 Markdown 和机器可读 JSON。
- Codex 拿到规格书后负责扫描项目、计划文件改动、实现代码。
- MCP 先作为第二阶段工具层，不进入第一版主流程。

## 快速入口

直接打开：

```text
apps/web-editor/index.html
```

或用本地静态服务：

```bash
cd apps/web-editor
python3 -m http.server 8080
```

然后访问：

```text
http://localhost:8080
```

## 当前产物

- `apps/web-editor`：第一版 Web 应用，编辑状态方格和转换条件，生成 Codex prompt。
- 状态方格可以在二维画布里拖动，状态转换会显示为卡片之间的连线。
- `schemas/examples/codex-task-wolf-ai.json`：第一版规格数据示例。
- `schemas/ai-task-graph.schema.json`：第一版 JSON 规格草案。
- `unity`：后续 Unity 运行时资产，第一版不强依赖。
- `mcp-orchestrator`：后续 MCP 化时使用，第一版不作为主入口。

## 推荐用法

1. 在 WebUI 里填写目标对象、状态、状态行为、转换条件。
2. 点击 `Prompt` 查看 Codex 规格书。
3. 把完整 prompt 给 Codex，让它先扫描 Unity 项目并列出计划修改文件。
4. 观察哪些项目上下文经常要手动补充，再决定第二版是否接 MCP。
