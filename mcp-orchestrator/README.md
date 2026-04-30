# MCP Orchestrator

第一版先不用真实 MCP Server，使用本地脚本模拟编排流程：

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
