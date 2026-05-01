# Web Editor

当前是无构建依赖的第一版 Codex prompt 规格生成器。

直接打开：

```text
apps/web-editor/index.html
```

功能：

- 编辑 Unity AI 任务目标。
- 在二维画布上查看和拖动状态方格。
- 用卡片之间的连线表达自然语言转换条件。
- 生成 Codex Markdown prompt。
- 同步输出机器可读 JSON。
- 下载 JSON 文件。
- 下载 Prompt 文件。

第一版不接 MCP。后续如果要做图形化拖拽，可以升级为 `Vite + React + React Flow`。
