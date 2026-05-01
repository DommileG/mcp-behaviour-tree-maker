# MCP Orchestrator

当前不是第一版主入口。

第一版已经收敛为：

```text
WebUI -> Codex Prompt + JSON Spec
```

这个目录保留给第二版 MCP 化使用。到那时它负责读取项目上下文、运行工具、收集错误日志，并把 WebUI 生成的规格交给 Codex。

旧脚本仍可作为历史参考：

```text
StateMachine JSON -> structural validation -> Codex task prompt
```

## 命令

```bash
node mcp-orchestrator/src/validate-state-machine.mjs schemas/examples/wolf-ai.json
node mcp-orchestrator/src/build-codex-prompt.mjs schemas/examples/wolf-ai.json
```

生成的 prompt 会写入：

```text
mcp-orchestrator/out/<machineId>.codex-prompt.md
```

## 设计边界

- 这里不直接调用 Codex API。
- 这里负责把 JSON 收敛成明确的代码生成任务。
- 后续可以把这层包装成 MCP tools：`validate_state_machine`、`build_generation_prompt`、`apply_generated_files`。
