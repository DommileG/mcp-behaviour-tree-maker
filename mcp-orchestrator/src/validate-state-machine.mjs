import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

export function readJsonFile(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isId(value) {
  return typeof value === 'string' && /^[a-z][a-z0-9_]*$/.test(value);
}

function addDuplicateErrors(items, label, errors) {
  const seen = new Set();
  for (const item of items) {
    if (!item || !item.id) continue;
    if (seen.has(item.id)) {
      errors.push(`${label} id 重复：${item.id}`);
    }
    seen.add(item.id);
  }
}

function collectIds(items) {
  const ids = new Set();
  for (const item of items || []) {
    if (item && typeof item.id === 'string') {
      ids.add(item.id);
    }
  }
  return ids;
}

function validateRoot(machine, errors) {
  if (!isObject(machine)) {
    errors.push('根对象必须是 JSON object');
    return;
  }

  const required = [
    'schemaVersion',
    'machineId',
    'title',
    'description',
    'startState',
    'actions',
    'conditions',
    'states',
    'transitions',
    'generation',
    'constraints'
  ];

  for (const key of required) {
    if (!(key in machine)) {
      errors.push(`缺少必填字段：${key}`);
    }
  }

  if (machine.schemaVersion !== '0.1.0') {
    errors.push(`schemaVersion 当前只接受 0.1.0，实际为：${machine.schemaVersion}`);
  }

  if (!isId(machine.machineId)) {
    errors.push(`machineId 必须是小写 snake_case id：${machine.machineId}`);
  }

  if (!isId(machine.startState)) {
    errors.push(`startState 必须是小写 snake_case id：${machine.startState}`);
  }

  for (const key of ['actions', 'conditions', 'states', 'transitions']) {
    if (!Array.isArray(machine[key])) {
      errors.push(`${key} 必须是数组`);
    }
  }
}

function validateCatalog(machine, errors) {
  for (const action of machine.actions || []) {
    if (!isId(action.id)) errors.push(`action.id 非法：${action.id}`);
    if (!action.unityComponent) errors.push(`action 缺少 unityComponent：${action.id}`);
  }

  for (const condition of machine.conditions || []) {
    if (!isId(condition.id)) errors.push(`condition.id 非法：${condition.id}`);
    if (!condition.unityComponent) errors.push(`condition 缺少 unityComponent：${condition.id}`);
  }

  addDuplicateErrors(machine.actions || [], 'action', errors);
  addDuplicateErrors(machine.conditions || [], 'condition', errors);
}

function validateStates(machine, errors, warnings) {
  const actionIds = collectIds(machine.actions);
  const stateIds = collectIds(machine.states);

  addDuplicateErrors(machine.states || [], 'state', errors);

  if (!stateIds.has(machine.startState)) {
    errors.push(`startState 不存在于 states：${machine.startState}`);
  }

  for (const state of machine.states || []) {
    if (!isId(state.id)) errors.push(`state.id 非法：${state.id}`);

    for (const key of ['onEnterActions', 'onUpdateActions', 'onExitActions']) {
      if (!Array.isArray(state[key])) {
        errors.push(`state ${state.id} 的 ${key} 必须是数组`);
        continue;
      }

      for (const actionId of state[key]) {
        if (!actionIds.has(actionId)) {
          errors.push(`state ${state.id} 引用了不存在的 action：${actionId}`);
        }
      }
    }

    if ((state.onEnterActions || []).length === 0 && (state.onUpdateActions || []).length === 0) {
      warnings.push(`state ${state.id} 没有 onEnterActions 或 onUpdateActions`);
    }
  }
}

function validateTransitions(machine, errors, warnings) {
  const stateIds = collectIds(machine.states);
  const conditionIds = collectIds(machine.conditions);

  addDuplicateErrors(machine.transitions || [], 'transition', errors);

  for (const transition of machine.transitions || []) {
    if (!isId(transition.id)) errors.push(`transition.id 非法：${transition.id}`);
    if (!stateIds.has(transition.from)) errors.push(`transition ${transition.id} 的 from 不存在：${transition.from}`);
    if (!stateIds.has(transition.to)) errors.push(`transition ${transition.id} 的 to 不存在：${transition.to}`);
    if (transition.from === transition.to) warnings.push(`transition ${transition.id} 是自循环`);
    if (!['all', 'any'].includes(transition.conditionMode)) {
      errors.push(`transition ${transition.id} 的 conditionMode 必须是 all 或 any`);
    }
    if (!Array.isArray(transition.conditions)) {
      errors.push(`transition ${transition.id} 的 conditions 必须是数组`);
      continue;
    }
    if (transition.conditions.length === 0) {
      warnings.push(`transition ${transition.id} 没有条件，会在当前状态立即触发`);
    }
    for (const condition of transition.conditions) {
      if (!conditionIds.has(condition.conditionId)) {
        errors.push(`transition ${transition.id} 引用了不存在的 condition：${condition.conditionId}`);
      }
      if (typeof condition.expected !== 'boolean') {
        errors.push(`transition ${transition.id} 的 condition.expected 必须是 boolean：${condition.conditionId}`);
      }
    }
  }
}

function validateGeneration(machine, errors) {
  const generation = machine.generation || {};
  const constraints = machine.constraints || {};
  const allowed = constraints.allowedOutputDirectories || [];
  const blocked = constraints.doNotModify || [];

  if (generation.target !== 'unity-csharp') {
    errors.push(`generation.target 当前只支持 unity-csharp：${generation.target}`);
  }

  if (!generation.outputDirectory) {
    errors.push('generation.outputDirectory 不能为空');
  }

  if (allowed.length > 0 && !allowed.includes(generation.outputDirectory)) {
    errors.push(`generation.outputDirectory 不在 allowedOutputDirectories 中：${generation.outputDirectory}`);
  }

  if (blocked.includes(generation.outputDirectory)) {
    errors.push(`generation.outputDirectory 不能指向 doNotModify 目录：${generation.outputDirectory}`);
  }

  if (!/^[A-Z][A-Za-z0-9]*$/.test(generation.generatedClassName || '')) {
    errors.push(`generation.generatedClassName 必须是 C# PascalCase 类型名：${generation.generatedClassName}`);
  }
}

export function validateStateMachine(machine) {
  const errors = [];
  const warnings = [];

  validateRoot(machine, errors);

  if (errors.length === 0) {
    validateCatalog(machine, errors);
    validateStates(machine, errors, warnings);
    validateTransitions(machine, errors, warnings);
    validateGeneration(machine, errors);
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings
  };
}

function main() {
  const filePath = process.argv[2];
  if (!filePath) {
    console.error('用法：node validate-state-machine.mjs <state-machine.json>');
    process.exit(2);
  }

  const machine = readJsonFile(filePath);
  const result = validateStateMachine(machine);
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.ok ? 0 : 1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
