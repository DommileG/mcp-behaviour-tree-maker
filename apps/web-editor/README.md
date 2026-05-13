# Web Editor

React + Vite 前端画布，用来编辑 Unity AI 状态图并导出 project/spec/prompt。

推荐从仓库根目录启动：

```bash
./run-dev.sh
```

功能：

- 编辑 Unity AI 任务目标。
- 在二维画布上创建、拖动和连接状态卡片。
- 管理外部触点和内部触点。
- 保存完整 project JSON。
- 导出不含 UI 的 AI spec JSON。
- 导出 Codex / Claude Code prompt。

前端会优先调用本地 API。API 不可用时，会使用前端内置 fallback 生成导出内容；后续核心规格调整应优先改 `state_graph_core`，再同步前端 fallback。

当前导出的 `codegen.userFiles` 会按状态卡片拆分 user partial 文件：每个状态一个 `.cs`，包含该状态的 Enter/Tick/Exit 和从该状态出发的转换判断。
