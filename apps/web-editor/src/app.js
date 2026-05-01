const storageKey = 'unity-ai-prompt-graph:v1';

const defaultSpec = {
  schemaVersion: '1.0.0',
  documentType: 'unity-ai-codex-spec',
  task: {
    title: 'EnemyCreature AI 状态机',
    targetObject: 'EnemyCreature',
    targetModule: 'Unity AI',
    goal: '创建一个可维护的敌人状态机，包含 Idle、Patrol、Chase、Attack、Dead。Codex 需要先扫描项目里已有的 Enemy、Health、Animator、Movement 相关脚本，再提出文件修改计划。',
    projectScanHints: [
      '搜索 Enemy、Creature、StateMachine、Animator、Movement、Health 相关脚本。',
      '检查是否已有状态机基类、移动组件、攻击组件和动画参数封装。',
      '如果已有接口或服务，优先复用项目现有结构。'
    ],
    implementationRequirements: [
      '先输出计划修改的文件和原因，等待确认后再改代码。',
      '不要直接重构全项目。',
      '状态逻辑和 MonoBehaviour 生命周期保持分离。',
      '不要每帧硬编码查找 Player。',
      '优先使用已有组件和接口。'
    ]
  },
  states: [
    {
      id: 'idle',
      name: 'Idle',
      purpose: '敌人静止等待，周期性检查附近是否有玩家。',
      enterAction: '停止移动，播放待机动画。',
      behavior: [
        '保持原地不动。',
        '每 2 秒检查一次玩家是否进入检测范围。'
      ],
      exitAction: '清理待机计时器。',
      requiredData: ['playerDistance', 'detectRange'],
      codexNotes: '如果项目已有感知组件，复用它，不要新写重复检测。'
    },
    {
      id: 'patrol',
      name: 'Patrol',
      purpose: '敌人在出生点附近巡逻，同时寻找玩家。',
      enterAction: '选择一个巡逻点。',
      behavior: [
        '向当前巡逻点移动。',
        '到达后等待短暂时间并选择下一个巡逻点。',
        '持续检查玩家是否进入检测范围。'
      ],
      exitAction: '保留最后巡逻点，不销毁共享数据。',
      requiredData: ['patrolPoints', 'playerDistance', 'detectRange'],
      codexNotes: '移动逻辑应调用已有 Movement/NavMesh 组件。'
    },
    {
      id: 'chase',
      name: 'Chase',
      purpose: '敌人发现玩家后持续追击。',
      enterAction: '锁定当前玩家目标。',
      behavior: [
        '朝玩家移动。',
        '持续更新目标位置。',
        '如果目标丢失，累计丢失时间。'
      ],
      exitAction: '停止追击速度加成。',
      requiredData: ['playerTarget', 'playerDistance', 'lostTargetSeconds'],
      codexNotes: '不要在状态内部每帧 FindGameObjectWithTag。'
    },
    {
      id: 'attack',
      name: 'Attack',
      purpose: '玩家进入攻击距离后执行攻击。',
      enterAction: '停止移动并面向玩家。',
      behavior: [
        '播放攻击动画。',
        '在动画命中帧造成伤害。',
        '攻击冷却未结束时保持攻击状态。'
      ],
      exitAction: '重置攻击触发器或清理临时标记。',
      requiredData: ['attackRange', 'attackCooldown', 'playerTarget'],
      codexNotes: '伤害结算优先接入已有 Health/Damage 系统。'
    },
    {
      id: 'dead',
      name: 'Dead',
      purpose: '敌人死亡后停止所有 AI 行为。',
      enterAction: '禁用移动，播放死亡动画。',
      behavior: [
        '不再执行感知、追击或攻击。',
        '等待销毁或掉落逻辑。'
      ],
      exitAction: '无。',
      requiredData: ['health'],
      codexNotes: 'Dead 状态通常是终止状态，不应再返回其他状态。'
    }
  ],
  ui: {
    statePositions: {
      idle: { x: 48, y: 42 },
      patrol: { x: 48, y: 340 },
      chase: { x: 404, y: 164 },
      attack: { x: 760, y: 164 },
      dead: { x: 760, y: 458 }
    }
  },
  transitions: [
    {
      id: 'idle_to_patrol',
      from: 'idle',
      to: 'patrol',
      condition: '待机超过 2 秒，并且没有发现玩家。',
      requiredData: ['idleSeconds', 'playerDistance'],
      priority: 10,
      codexNotes: ''
    },
    {
      id: 'idle_to_chase',
      from: 'idle',
      to: 'chase',
      condition: '玩家距离小于等于 8 米。',
      requiredData: ['playerDistance'],
      priority: 50,
      codexNotes: ''
    },
    {
      id: 'patrol_to_chase',
      from: 'patrol',
      to: 'chase',
      condition: '玩家距离小于等于 8 米。',
      requiredData: ['playerDistance'],
      priority: 50,
      codexNotes: ''
    },
    {
      id: 'chase_to_attack',
      from: 'chase',
      to: 'attack',
      condition: '玩家距离小于等于 1.8 米。',
      requiredData: ['playerDistance'],
      priority: 80,
      codexNotes: ''
    },
    {
      id: 'chase_to_patrol',
      from: 'chase',
      to: 'patrol',
      condition: '玩家距离大于 12 米并持续超过 3 秒。',
      requiredData: ['playerDistance', 'lostTargetSeconds'],
      priority: 30,
      codexNotes: ''
    },
    {
      id: 'attack_to_chase',
      from: 'attack',
      to: 'chase',
      condition: '玩家距离大于 2.5 米，并且玩家仍然有效。',
      requiredData: ['playerDistance', 'playerTarget'],
      priority: 60,
      codexNotes: ''
    },
    {
      id: 'any_to_dead',
      from: '*',
      to: 'dead',
      condition: '敌人生命值小于等于 0。',
      requiredData: ['health'],
      priority: 100,
      codexNotes: '这是全局高优先级转换。'
    }
  ]
};

let spec = loadSpec();
let outputMode = 'prompt';
let dragState = null;

const $ = (id) => document.getElementById(id);

function loadSpec() {
  const saved = localStorage.getItem(storageKey);
  if (!saved) {
    return structuredClone(defaultSpec);
  }

  try {
    return JSON.parse(saved);
  } catch {
    return structuredClone(defaultSpec);
  }
}

function persist() {
  ensureUi();
  localStorage.setItem(storageKey, JSON.stringify(spec));
}

function ensureUi() {
  if (!spec.ui) {
    spec.ui = {};
  }

  if (!spec.ui.statePositions) {
    spec.ui.statePositions = {};
  }

  spec.states.forEach((state, index) => {
    if (!spec.ui.statePositions[state.id]) {
      spec.ui.statePositions[state.id] = {
        x: 48 + (index % 3) * 340,
        y: 42 + Math.floor(index / 3) * 250
      };
    }
  });
}

function splitLines(value) {
  return value.split('\n').map((line) => line.trim()).filter(Boolean);
}

function splitCsv(value) {
  return value.split(',').map((item) => item.trim()).filter(Boolean);
}

function textList(items) {
  return (items || []).map((item) => `- ${item}`).join('\n') || '- 无';
}

function upsertState(state) {
  const index = spec.states.findIndex((item) => item.id === state.id);
  if (index >= 0) {
    spec.states[index] = state;
  } else {
    spec.states.push(state);
  }
}

function syncTaskForm() {
  $('documentTitle').textContent = spec.task.title || 'Untitled AI Spec';
  $('taskTitle').value = spec.task.title || '';
  $('targetObject').value = spec.task.targetObject || '';
  $('targetModule').value = spec.task.targetModule || '';
  $('goal').value = spec.task.goal || '';
  $('scanHints').value = (spec.task.projectScanHints || []).join('\n');
  $('requirements').value = (spec.task.implementationRequirements || []).join('\n');
}

function buildPrompt() {
  const stateSections = spec.states.map((state) => {
    const transitions = spec.transitions.filter((transition) => transition.from === state.id || transition.from === '*');
    const transitionText = transitions.length
      ? transitions.map((transition) => `- To ${transition.to}: ${transition.condition} (priority: ${transition.priority})`).join('\n')
      : '- 无';

    return `### ${state.name} (\`${state.id}\`)

Purpose:
${state.purpose || '未填写'}

Enter Action:
${state.enterAction || '无'}

Behavior:
${textList(state.behavior)}

Exit Action:
${state.exitAction || '无'}

Required Data:
${textList(state.requiredData)}

Transitions:
${transitionText}

Codex Notes:
${state.codexNotes || '无'}`;
  }).join('\n\n');

  const transitionSections = spec.transitions.map((transition) => `- \`${transition.id}\`: ${transition.from} -> ${transition.to}; condition: ${transition.condition}; required data: ${(transition.requiredData || []).join(', ') || 'none'}; priority: ${transition.priority}${transition.codexNotes ? `; note: ${transition.codexNotes}` : ''}`).join('\n');

  return `# Unity AI State Machine Specification

## Target

- Task: ${spec.task.title}
- Target object: ${spec.task.targetObject}
- Target module: ${spec.task.targetModule}

## Goal

${spec.task.goal}

## Required Project Scan

${textList(spec.task.projectScanHints)}

## States

${stateSections}

## Transition Index

${transitionSections}

## Implementation Requirements

${textList(spec.task.implementationRequirements)}

## Execution Instructions For Codex

- Before editing, inspect the existing Unity project structure and report planned file changes.
- Prefer existing project conventions and interfaces over new abstractions.
- Keep state behavior readable and isolated.
- Do not make broad unrelated refactors.
- If the project already has an AI/state machine framework, adapt this specification to it.
- Ignore the \`ui\` section in JSON. It only stores WebUI card positions.

## Machine Readable JSON

\`\`\`json
${JSON.stringify(spec, null, 2)}
\`\`\`
`;
}

function renderBoard() {
  ensureUi();
  $('stateBoard').innerHTML = spec.states.map((state) => {
    const outgoing = spec.transitions.filter((transition) => transition.from === state.id || transition.from === '*');
    const transitionHtml = outgoing.map((transition) => `
      <li>
        <span>${transition.from === '*' ? 'Any' : state.name}</span>
        <b>-> ${transition.to}</b>
        <small>${transition.condition}</small>
      </li>
    `).join('');
    const position = spec.ui.statePositions[state.id] || { x: 48, y: 42 };

    return `
      <article class="stateCard" data-state-id="${state.id}" style="transform: translate(${position.x}px, ${position.y}px);">
        <header>
          <span>${state.id}</span>
          <strong>${state.name}</strong>
          <em></em>
        </header>
        <p>${state.purpose || ''}</p>
        <dl>
          <dt>Enter</dt>
          <dd>${state.enterAction || '无'}</dd>
          <dt>Behavior</dt>
          <dd>${(state.behavior || []).join(' / ') || '无'}</dd>
          <dt>Data</dt>
          <dd>${(state.requiredData || []).join(', ') || '无'}</dd>
        </dl>
        <ul>${transitionHtml || '<li><small>无转换</small></li>'}</ul>
      </article>
    `;
  }).join('');

  bindNodeDragging();
  renderEdges();
}

function renderEdges() {
  const svg = $('edgeLayer');
  const canvas = $('canvas');
  const canvasRect = canvas.getBoundingClientRect();
  const nodes = new Map();

  document.querySelectorAll('.stateCard').forEach((node) => {
    const rect = node.getBoundingClientRect();
    nodes.set(node.dataset.stateId, {
      x: rect.left - canvasRect.left,
      y: rect.top - canvasRect.top,
      width: rect.width,
      height: rect.height
    });
  });

  const width = Math.max(canvas.clientWidth, ...Array.from(nodes.values()).map((node) => node.x + node.width + 120), 960);
  const height = Math.max(canvas.clientHeight, ...Array.from(nodes.values()).map((node) => node.y + node.height + 120), 720);
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.style.width = `${width}px`;
  svg.style.height = `${height}px`;

  const edges = spec.transitions.map((transition) => {
    const fromNode = transition.from === '*' ? findNearestGlobalSource(nodes, transition.to) : nodes.get(transition.from);
    const toNode = nodes.get(transition.to);
    if (!fromNode || !toNode) {
      return '';
    }

    const start = {
      x: fromNode.x + fromNode.width,
      y: fromNode.y + fromNode.height / 2
    };
    const end = {
      x: toNode.x,
      y: toNode.y + toNode.height / 2
    };
    const dx = Math.max(80, Math.abs(end.x - start.x) * 0.42);
    const path = `M ${start.x} ${start.y} C ${start.x + dx} ${start.y}, ${end.x - dx} ${end.y}, ${end.x} ${end.y}`;
    const labelX = (start.x + end.x) / 2;
    const labelY = (start.y + end.y) / 2 - 10;

    return `
      <g class="edge ${transition.from === '*' ? 'global' : ''}">
        <path d="${path}"></path>
        <foreignObject x="${labelX - 110}" y="${labelY - 18}" width="220" height="44">
          <div class="edgeLabel">${transition.condition}</div>
        </foreignObject>
      </g>
    `;
  }).join('');

  svg.innerHTML = `
    <defs>
      <marker id="arrowHead" markerWidth="12" markerHeight="12" refX="10" refY="6" orient="auto">
        <path d="M 0 0 L 12 6 L 0 12 z"></path>
      </marker>
    </defs>
    ${edges}
  `;
}

function findNearestGlobalSource(nodes, toId) {
  const target = nodes.get(toId);
  if (!target) {
    return null;
  }

  let nearest = null;
  let nearestDistance = Number.POSITIVE_INFINITY;
  nodes.forEach((node, id) => {
    if (id === toId) {
      return;
    }

    const distance = Math.abs(node.x - target.x) + Math.abs(node.y - target.y);
    if (distance < nearestDistance) {
      nearest = node;
      nearestDistance = distance;
    }
  });

  return nearest;
}

function bindNodeDragging() {
  document.querySelectorAll('.stateCard').forEach((card) => {
    const header = card.querySelector('header');
    header.addEventListener('pointerdown', (event) => {
      const id = card.dataset.stateId;
      const position = spec.ui.statePositions[id];
      dragState = {
        id,
        startPointerX: event.clientX,
        startPointerY: event.clientY,
        startX: position.x,
        startY: position.y
      };
      header.setPointerCapture(event.pointerId);
      card.classList.add('dragging');
    });

    header.addEventListener('pointermove', (event) => {
      if (!dragState || dragState.id !== card.dataset.stateId) {
        return;
      }

      const nextX = Math.max(12, dragState.startX + event.clientX - dragState.startPointerX);
      const nextY = Math.max(12, dragState.startY + event.clientY - dragState.startPointerY);
      spec.ui.statePositions[dragState.id] = { x: nextX, y: nextY };
      card.style.transform = `translate(${nextX}px, ${nextY}px)`;
      renderEdges();
    });

    header.addEventListener('pointerup', (event) => {
      if (!dragState) {
        return;
      }

      header.releasePointerCapture(event.pointerId);
      card.classList.remove('dragging');
      dragState = null;
      persist();
      renderOutput();
    });
  });
}

function renderOutput() {
  const output = outputMode === 'json' ? JSON.stringify(spec, null, 2) : buildPrompt();
  $('output').value = output;
  $('outputTitle').textContent = outputMode === 'json' ? 'JSON Spec' : 'Codex Prompt';
  $('applyJson').disabled = outputMode !== 'json';
  $('showPrompt').classList.toggle('active', outputMode === 'prompt');
  $('showJson').classList.toggle('active', outputMode === 'json');
}

function render() {
  persist();
  syncTaskForm();
  renderBoard();
  renderOutput();
}

function saveTask() {
  spec.task.title = $('taskTitle').value.trim();
  spec.task.targetObject = $('targetObject').value.trim();
  spec.task.targetModule = $('targetModule').value.trim();
  spec.task.goal = $('goal').value.trim();
  spec.task.projectScanHints = splitLines($('scanHints').value);
  spec.task.implementationRequirements = splitLines($('requirements').value);
  render();
}

function addState() {
  const id = $('stateId').value.trim();
  if (!id) {
    return;
  }

  upsertState({
    id,
    name: $('stateName').value.trim() || id,
    purpose: $('statePurpose').value.trim(),
    enterAction: $('stateEnter').value.trim(),
    behavior: splitLines($('stateBehavior').value),
    exitAction: $('stateExit').value.trim(),
    requiredData: splitCsv($('stateData').value),
    codexNotes: $('stateNotes').value.trim()
  });

  ensureUi();
  if (!spec.ui.statePositions[id]) {
    const index = spec.states.findIndex((state) => state.id === id);
    spec.ui.statePositions[id] = {
      x: 48 + (index % 3) * 340,
      y: 42 + Math.floor(index / 3) * 250
    };
  }

  render();
}

function addTransition() {
  const from = $('transitionFrom').value.trim();
  const to = $('transitionTo').value.trim();
  const condition = $('transitionCondition').value.trim();
  if (!from || !to || !condition) {
    return;
  }

  spec.transitions.push({
    id: `${from}_to_${to}_${Date.now().toString(36)}`,
    from,
    to,
    condition,
    requiredData: splitCsv($('transitionData').value),
    priority: Number($('transitionPriority').value || 0),
    codexNotes: $('transitionNotes').value.trim()
  });

  render();
}

function applyJson() {
  try {
    spec = JSON.parse($('output').value);
    ensureUi();
    outputMode = 'json';
    render();
  } catch (error) {
    alert(`JSON 解析失败：${error.message}`);
  }
}

function autoLayout() {
  ensureUi();
  const columns = Math.max(2, Math.ceil(Math.sqrt(spec.states.length)));
  spec.states.forEach((state, index) => {
    spec.ui.statePositions[state.id] = {
      x: 48 + (index % columns) * 340,
      y: 42 + Math.floor(index / columns) * 250
    };
  });
  render();
}

function download(name, content, type) {
  const blob = new Blob([content], { type });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}

async function copyOutput() {
  const value = $('output').value;
  if (navigator.clipboard) {
    await navigator.clipboard.writeText(value);
    return;
  }

  $('output').select();
  document.execCommand('copy');
}

$('saveTask').addEventListener('click', saveTask);
$('addState').addEventListener('click', addState);
$('addTransition').addEventListener('click', addTransition);
$('showPrompt').addEventListener('click', () => {
  outputMode = 'prompt';
  renderOutput();
});
$('showJson').addEventListener('click', () => {
  outputMode = 'json';
  renderOutput();
});
$('applyJson').addEventListener('click', applyJson);
$('copyOutput').addEventListener('click', copyOutput);
$('downloadPrompt').addEventListener('click', () => download(`${spec.task.targetObject || 'unity-ai'}-codex-prompt.md`, buildPrompt(), 'text/markdown'));
$('downloadJson').addEventListener('click', () => download(`${spec.task.targetObject || 'unity-ai'}-spec.json`, JSON.stringify(spec, null, 2), 'application/json'));
$('autoLayout').addEventListener('click', autoLayout);
$('resetDemo').addEventListener('click', () => {
  spec = structuredClone(defaultSpec);
  outputMode = 'prompt';
  render();
});

render();
