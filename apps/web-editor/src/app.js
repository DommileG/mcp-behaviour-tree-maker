const defaultMachine = {
  schemaVersion: '0.1.0',
  machineId: 'wolf_ai',
  title: '狼 AI 状态机',
  description: '狼默认巡逻，发现敌人后追击，进入攻击距离后攻击，低血量时逃跑。',
  startState: 'patrol',
  actions: [
    { id: 'select_patrol_point', name: '选择巡逻点', description: '进入巡逻状态时选择新的巡逻点。', unityComponent: 'SelectPatrolPointAction' },
    { id: 'patrol_move', name: '巡逻移动', description: '向当前巡逻点移动。', unityComponent: 'PatrolMoveAction' },
    { id: 'chase_target', name: '追击目标', description: '持续向目标移动。', unityComponent: 'ChaseTargetAction' }
  ],
  conditions: [
    { id: 'enemy_visible', name: '发现敌人', description: '感知范围内存在敌人。', unityComponent: 'EnemyVisibleCondition' },
    { id: 'low_health', name: '低血量', description: '生命值低于安全阈值。', unityComponent: 'LowHealthCondition' }
  ],
  states: [
    { id: 'patrol', name: '巡逻', description: '巡逻并寻找敌人。', onEnterActions: ['select_patrol_point'], onUpdateActions: ['patrol_move'], onExitActions: [] },
    { id: 'chase', name: '追击', description: '追击已发现的敌人。', onEnterActions: [], onUpdateActions: ['chase_target'], onExitActions: [] }
  ],
  transitions: [
    { id: 'patrol_to_chase', from: 'patrol', to: 'chase', description: '发现敌人且血量安全时开始追击。', conditionMode: 'all', conditions: [{ conditionId: 'enemy_visible', expected: true }, { conditionId: 'low_health', expected: false }], priority: 50 }
  ],
  generation: {
    target: 'unity-csharp',
    namespace: 'Game.AI.Generated',
    outputDirectory: 'unity/Assets/Scripts/AI/Generated',
    generatedClassName: 'WolfAiStateMachineDefinition'
  },
  constraints: {
    allowedOutputDirectories: ['unity/Assets/Scripts/AI/Generated'],
    doNotModify: ['unity/Assets/Scripts/AI/Core'],
    forbiddenApis: ['System.IO', 'System.Reflection', 'System.Diagnostics.Process', 'UnityEditor'],
    mustUseInterfaces: ['IStateMachineDefinitionProvider', 'IAiAction', 'IAiCondition']
  },
  ui: { layout: {} }
};

let machine = structuredClone(defaultMachine);

const $ = (id) => document.getElementById(id);

function splitIds(value) {
  return value.split(',').map((item) => item.trim()).filter(Boolean);
}

function parseConditions(value) {
  return value.split(',').map((item) => item.trim()).filter(Boolean).map((item) => {
    const [conditionId, rawExpected = 'true'] = item.split('=').map((part) => part.trim());
    return {
      conditionId,
      expected: rawExpected !== 'false'
    };
  });
}

function upsertById(list, item) {
  const index = list.findIndex((candidate) => candidate.id === item.id);
  if (index >= 0) {
    list[index] = item;
    return;
  }
  list.push(item);
}

function syncBaseForm() {
  $('machineId').value = machine.machineId;
  $('title').value = machine.title;
  $('startState').value = machine.startState;
  $('description').value = machine.description;
}

function syncJson() {
  $('jsonEditor').value = JSON.stringify(machine, null, 2);
}

function renderSummary() {
  $('summary').innerHTML = [
    summaryCard('Actions', machine.actions),
    summaryCard('Conditions', machine.conditions),
    summaryCard('States', machine.states),
    summaryCard('Transitions', machine.transitions)
  ].join('');
}

function summaryCard(title, items) {
  const rows = items.map((item) => `<div><code>${item.id}</code>${item.from ? `：${item.from} -> ${item.to}` : ''}</div>`).join('');
  return `<article class="card"><strong>${title} (${items.length})</strong>${rows || '<span>暂无</span>'}</article>`;
}

function render() {
  syncBaseForm();
  syncJson();
  renderSummary();
}

$('saveBase').addEventListener('click', () => {
  machine.machineId = $('machineId').value.trim() || machine.machineId;
  machine.title = $('title').value.trim() || machine.title;
  machine.startState = $('startState').value.trim() || machine.startState;
  machine.description = $('description').value.trim();
  syncJson();
  renderSummary();
});

$('addAction').addEventListener('click', () => {
  const id = $('actionId').value.trim();
  if (!id) return;
  upsertById(machine.actions, {
    id,
    name: $('actionName').value.trim() || id,
    description: $('actionDescription').value.trim(),
    unityComponent: $('actionComponent').value.trim() || `${id}Action`
  });
  render();
});

$('addCondition').addEventListener('click', () => {
  const id = $('conditionId').value.trim();
  if (!id) return;
  upsertById(machine.conditions, {
    id,
    name: $('conditionName').value.trim() || id,
    description: $('conditionDescription').value.trim(),
    unityComponent: $('conditionComponent').value.trim() || `${id}Condition`
  });
  render();
});

$('addState').addEventListener('click', () => {
  const id = $('stateId').value.trim();
  if (!id) return;
  upsertById(machine.states, {
    id,
    name: $('stateName').value.trim() || id,
    description: $('stateDescription').value.trim(),
    onEnterActions: splitIds($('stateEnter').value),
    onUpdateActions: splitIds($('stateUpdate').value),
    onExitActions: splitIds($('stateExit').value)
  });
  render();
});

$('addTransition').addEventListener('click', () => {
  const id = $('transitionId').value.trim();
  if (!id) return;
  upsertById(machine.transitions, {
    id,
    from: $('transitionFrom').value.trim(),
    to: $('transitionTo').value.trim(),
    description: $('transitionDescription').value.trim(),
    conditionMode: $('transitionMode').value,
    conditions: parseConditions($('transitionConditions').value),
    priority: Number($('transitionPriority').value || 0)
  });
  render();
});

$('applyJson').addEventListener('click', () => {
  try {
    machine = JSON.parse($('jsonEditor').value);
    render();
  } catch (error) {
    alert(`JSON 解析失败：${error.message}`);
  }
});

$('downloadJson').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(machine, null, 2)], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `${machine.machineId || 'state-machine'}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
});

render();
