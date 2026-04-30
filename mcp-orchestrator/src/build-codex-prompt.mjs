import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readJsonFile, validateStateMachine } from './validate-state-machine.mjs';

function bulletList(items, formatter) {
  return (items || []).map((item) => `- ${formatter(item)}`).join('\n');
}

export function buildCodexPrompt(machine) {
  const generation = machine.generation;
  const constraints = machine.constraints;

  return `# Codex 代码生成任务：${machine.title}

## 目标

根据下方 StateMachine JSON，生成 Unity C# 状态机定义代码。

## 必须遵守

- 只写入目录：${generation.outputDirectory}
- 禁止修改目录：${(constraints.doNotModify || []).join(', ')}
- 禁止使用 API：${(constraints.forbiddenApis || []).join(', ')}
- 必须使用接口：${(constraints.mustUseInterfaces || []).join(', ')}
- Core 运行时代码已经存在于 \`unity/Assets/Scripts/AI/Core\`。
- 动作由挂载在 GameObject 上且实现 \`IAiAction\` 的 MonoBehaviour 提供。
- 条件由挂载在 GameObject 上且实现 \`IAiCondition\` 的 MonoBehaviour 提供。
- 生成代码只负责编排状态、转换、动作 ID、条件 ID，不直接实现寻路、动画、攻击、文件 IO 或反射。

## 生成要求

- 生成命名空间：\`${generation.namespace}\`
- 生成类型名：\`${generation.generatedClassName}\`
- 类型应继承 \`UnityEngine.MonoBehaviour\` 并实现 \`IStateMachineDefinitionProvider\`。
- \`CreateDefinition()\` 返回 \`StateMachineDefinition\`。
- 每个 state 的 \`onEnterActions\`、\`onUpdateActions\`、\`onExitActions\` 必须按 JSON 原样映射。
- 每个 transition 的 \`conditionMode\`、\`conditions\`、\`priority\` 必须按 JSON 原样映射。

## Actions

${bulletList(machine.actions, (action) => `\`${action.id}\` -> ${action.unityComponent}：${action.description}`)}

## Conditions

${bulletList(machine.conditions, (condition) => `\`${condition.id}\` -> ${condition.unityComponent}：${condition.description}`)}

## States

${bulletList(machine.states, (state) => `\`${state.id}\`：${state.description}`)}

## Transitions

${bulletList(machine.transitions, (transition) => `\`${transition.id}\`：${transition.from} -> ${transition.to}，priority=${transition.priority}，${transition.description}`)}

## StateMachine JSON

\`\`\`json
${JSON.stringify(machine, null, 2)}
\`\`\`
`;
}

function main() {
  const filePath = process.argv[2];
  if (!filePath) {
    console.error('用法：node build-codex-prompt.mjs <state-machine.json>');
    process.exit(2);
  }

  const machine = readJsonFile(filePath);
  const validation = validateStateMachine(machine);
  if (!validation.ok) {
    console.error(JSON.stringify(validation, null, 2));
    process.exit(1);
  }

  const prompt = buildCodexPrompt(machine);
  const outDirUrl = new URL('../out/', import.meta.url);
  const outFileUrl = new URL(`${machine.machineId}.codex-prompt.md`, outDirUrl);
  fs.mkdirSync(fileURLToPath(outDirUrl), { recursive: true });
  fs.writeFileSync(fileURLToPath(outFileUrl), prompt, 'utf8');

  console.log(JSON.stringify({
    ok: true,
    machineId: machine.machineId,
    output: fileURLToPath(outFileUrl),
    warnings: validation.warnings
  }, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
