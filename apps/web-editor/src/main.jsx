import React, { useCallback, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  applyEdgeChanges,
  applyNodeChanges,
} from '@xyflow/react';
import { Copy, Download, FileJson, LayoutGrid, Plus, RotateCcw, Sparkles } from 'lucide-react';
import '@xyflow/react/dist/style.css';
import './styles.css';

const storageKey = 'unity-ai-prompt-graph:react-v1';
const anyNodeId = '__any__';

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
      '如果已有接口或服务，优先复用项目现有结构。',
    ],
    implementationRequirements: [
      '先输出计划修改的文件和原因，等待确认后再改代码。',
      '不要直接重构全项目。',
      '状态逻辑和 MonoBehaviour 生命周期保持分离。',
      '不要每帧硬编码查找 Player。',
      '优先使用已有组件和接口。',
    ],
  },
  states: [
    {
      id: 'idle',
      name: 'Idle',
      purpose: '敌人静止等待，周期性检查附近是否有玩家。',
      enterAction: '停止移动，播放待机动画。',
      behavior: ['保持原地不动。', '每 2 秒检查一次玩家是否进入检测范围。'],
      exitAction: '清理待机计时器。',
      requiredData: ['playerDistance', 'detectRange'],
      codexNotes: '如果项目已有感知组件，复用它，不要新写重复检测。',
    },
    {
      id: 'patrol',
      name: 'Patrol',
      purpose: '敌人在出生点附近巡逻，同时寻找玩家。',
      enterAction: '选择一个巡逻点。',
      behavior: ['向当前巡逻点移动。', '到达后等待短暂时间并选择下一个巡逻点。', '持续检查玩家是否进入检测范围。'],
      exitAction: '保留最后巡逻点，不销毁共享数据。',
      requiredData: ['patrolPoints', 'playerDistance', 'detectRange'],
      codexNotes: '移动逻辑应调用已有 Movement/NavMesh 组件。',
    },
    {
      id: 'chase',
      name: 'Chase',
      purpose: '敌人发现玩家后持续追击。',
      enterAction: '锁定当前玩家目标。',
      behavior: ['朝玩家移动。', '持续更新目标位置。', '如果目标丢失，累计丢失时间。'],
      exitAction: '停止追击速度加成。',
      requiredData: ['playerTarget', 'playerDistance', 'lostTargetSeconds'],
      codexNotes: '不要在状态内部每帧 FindGameObjectWithTag。',
    },
    {
      id: 'attack',
      name: 'Attack',
      purpose: '玩家进入攻击距离后执行攻击。',
      enterAction: '停止移动并面向玩家。',
      behavior: ['播放攻击动画。', '在动画命中帧造成伤害。', '攻击冷却未结束时保持攻击状态。'],
      exitAction: '重置攻击触发器或清理临时标记。',
      requiredData: ['attackRange', 'attackCooldown', 'playerTarget'],
      codexNotes: '伤害结算优先接入已有 Health/Damage 系统。',
    },
    {
      id: 'dead',
      name: 'Dead',
      purpose: '敌人死亡后停止所有 AI 行为。',
      enterAction: '禁用移动，播放死亡动画。',
      behavior: ['不再执行感知、追击或攻击。', '等待销毁或掉落逻辑。'],
      exitAction: '无。',
      requiredData: ['health'],
      codexNotes: 'Dead 状态通常是终止状态，不应再返回其他状态。',
    },
  ],
  transitions: [
    {
      id: 'idle_to_patrol',
      from: 'idle',
      to: 'patrol',
      condition: '待机超过 2 秒，并且没有发现玩家。',
      requiredData: ['idleSeconds', 'playerDistance'],
      priority: 10,
      codexNotes: '',
    },
    {
      id: 'idle_to_chase',
      from: 'idle',
      to: 'chase',
      condition: '玩家距离小于等于 8 米。',
      requiredData: ['playerDistance'],
      priority: 50,
      codexNotes: '',
    },
    {
      id: 'patrol_to_chase',
      from: 'patrol',
      to: 'chase',
      condition: '玩家距离小于等于 8 米。',
      requiredData: ['playerDistance'],
      priority: 50,
      codexNotes: '',
    },
    {
      id: 'chase_to_attack',
      from: 'chase',
      to: 'attack',
      condition: '玩家距离小于等于 1.8 米。',
      requiredData: ['playerDistance'],
      priority: 80,
      codexNotes: '',
    },
    {
      id: 'chase_to_patrol',
      from: 'chase',
      to: 'patrol',
      condition: '玩家距离大于 12 米并持续超过 3 秒。',
      requiredData: ['playerDistance', 'lostTargetSeconds'],
      priority: 30,
      codexNotes: '',
    },
    {
      id: 'attack_to_chase',
      from: 'attack',
      to: 'chase',
      condition: '玩家距离大于 2.5 米，并且玩家仍然有效。',
      requiredData: ['playerDistance', 'playerTarget'],
      priority: 60,
      codexNotes: '',
    },
    {
      id: 'any_to_dead',
      from: '*',
      to: 'dead',
      condition: '敌人生命值小于等于 0。',
      requiredData: ['health'],
      priority: 100,
      codexNotes: '这是全局高优先级转换。',
    },
  ],
  ui: {
    statePositions: {
      [anyNodeId]: { x: -220, y: 370 },
      idle: { x: 40, y: 52 },
      patrol: { x: 40, y: 360 },
      chase: { x: 410, y: 200 },
      attack: { x: 780, y: 200 },
      dead: { x: 780, y: 520 },
    },
  },
};

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function splitLines(value) {
  return value.split('\n').map((line) => line.trim()).filter(Boolean);
}

function splitCsv(value) {
  return value.split(',').map((item) => item.trim()).filter(Boolean);
}

function listText(items) {
  return items?.length ? items.map((item) => `- ${item}`).join('\n') : '- 无';
}

function normalizeSpec(input) {
  const spec = clone(input || defaultSpec);
  spec.task ||= clone(defaultSpec.task);
  spec.states ||= [];
  spec.transitions ||= [];
  spec.ui ||= {};
  spec.ui.statePositions ||= {};

  spec.states.forEach((state, index) => {
    spec.ui.statePositions[state.id] ||= {
      x: 40 + (index % 3) * 360,
      y: 52 + Math.floor(index / 3) * 280,
    };
  });

  if (spec.transitions.some((transition) => transition.from === '*')) {
    spec.ui.statePositions[anyNodeId] ||= { x: -220, y: 370 };
  }

  return spec;
}

function loadSpec() {
  const saved = localStorage.getItem(storageKey);
  if (!saved) {
    return normalizeSpec(defaultSpec);
  }

  try {
    return normalizeSpec(JSON.parse(saved));
  } catch {
    return normalizeSpec(defaultSpec);
  }
}

function buildPrompt(spec) {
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
${listText(state.behavior)}

Exit Action:
${state.exitAction || '无'}

Required Data:
${listText(state.requiredData)}

Transitions:
${transitionText}

Codex Notes:
${state.codexNotes || '无'}`;
  }).join('\n\n');

  const transitionSections = spec.transitions
    .map((transition) => `- \`${transition.id}\`: ${transition.from} -> ${transition.to}; condition: ${transition.condition}; required data: ${(transition.requiredData || []).join(', ') || 'none'}; priority: ${transition.priority}${transition.codexNotes ? `; note: ${transition.codexNotes}` : ''}`)
    .join('\n');

  return `# Unity AI State Machine Specification

## Target

- Task: ${spec.task.title}
- Target object: ${spec.task.targetObject}
- Target module: ${spec.task.targetModule}

## Goal

${spec.task.goal}

## Required Project Scan

${listText(spec.task.projectScanHints)}

## States

${stateSections}

## Transition Index

${transitionSections}

## Implementation Requirements

${listText(spec.task.implementationRequirements)}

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

function StateNode({ data, selected }) {
  const state = data.state;
  return (
    <div className={`state-node ${selected ? 'selected' : ''}`}>
      <Handle className="flow-handle in" type="target" position={Position.Left} />
      <header>
        <span>{state.id}</span>
        <strong>{state.name}</strong>
      </header>
      <p>{state.purpose}</p>
      <dl>
        <dt>Behavior</dt>
        <dd>{state.behavior?.[0] || '未填写'}</dd>
        <dt>Data</dt>
        <dd>{state.requiredData?.join(', ') || '无'}</dd>
      </dl>
      <Handle className="flow-handle out" type="source" position={Position.Right} />
    </div>
  );
}

function AnyNode({ selected }) {
  return (
    <div className={`any-node ${selected ? 'selected' : ''}`}>
      <Handle className="flow-handle out" type="source" position={Position.Right} />
      <span>GLOBAL</span>
      <strong>Any State</strong>
      <p>全局转换源</p>
    </div>
  );
}

const nodeTypes = {
  state: StateNode,
  any: AnyNode,
};

function specToNodes(spec) {
  const nodes = spec.states.map((state) => ({
    id: state.id,
    type: 'state',
    position: spec.ui.statePositions[state.id] || { x: 0, y: 0 },
    data: { state },
  }));

  if (spec.transitions.some((transition) => transition.from === '*')) {
    nodes.push({
      id: anyNodeId,
      type: 'any',
      position: spec.ui.statePositions[anyNodeId] || { x: -220, y: 370 },
      data: {},
    });
  }

  return nodes;
}

function specToEdges(spec) {
  return spec.transitions.map((transition) => ({
    id: transition.id,
    source: transition.from === '*' ? anyNodeId : transition.from,
    target: transition.to,
    label: transition.condition,
    data: { transition },
    animated: transition.from === '*',
    className: transition.from === '*' ? 'global-edge' : '',
    type: 'smoothstep',
    labelShowBg: true,
    markerEnd: {
      type: MarkerType.ArrowClosed,
      width: 18,
      height: 18,
    },
  }));
}

function Field({ label, value, onChange, textarea = false, rows = 3 }) {
  const props = {
    value,
    onChange: (event) => onChange(event.target.value),
  };

  return (
    <label className="field">
      <span>{label}</span>
      {textarea ? <textarea rows={rows} {...props} /> : <input {...props} />}
    </label>
  );
}

function App() {
  const [spec, setSpec] = useState(loadSpec);
  const [nodes, setNodes] = useState(() => specToNodes(loadSpec()));
  const [edges, setEdges] = useState(() => specToEdges(loadSpec()));
  const [selectedStateId, setSelectedStateId] = useState(spec.states[0]?.id || '');
  const [selectedTransitionId, setSelectedTransitionId] = useState('');
  const [outputMode, setOutputMode] = useState('prompt');
  const [jsonDraft, setJsonDraft] = useState(() => JSON.stringify(loadSpec(), null, 2));

  const selectedState = spec.states.find((state) => state.id === selectedStateId);
  const selectedTransition = spec.transitions.find((transition) => transition.id === selectedTransitionId);
  const promptOutput = useMemo(() => buildPrompt(spec), [spec]);
  const output = outputMode === 'json' ? jsonDraft : promptOutput;

  const commitSpec = useCallback((nextInput) => {
    const next = normalizeSpec(nextInput);
    localStorage.setItem(storageKey, JSON.stringify(next));
    setSpec(next);
    setJsonDraft(JSON.stringify(next, null, 2));
    setNodes(specToNodes(next));
    setEdges(specToEdges(next));
  }, []);

  const updateTask = useCallback((patch) => {
    commitSpec({ ...spec, task: { ...spec.task, ...patch } });
  }, [commitSpec, spec]);

  const updateState = useCallback((patch) => {
    if (!selectedState) {
      return;
    }

    const previousId = selectedState.id;
    const nextState = { ...selectedState, ...patch };
    const nextSpec = clone(spec);
    nextSpec.states = nextSpec.states.map((state) => state.id === previousId ? nextState : state);

    if (patch.id && patch.id !== previousId) {
      nextSpec.transitions = nextSpec.transitions.map((transition) => ({
        ...transition,
        from: transition.from === previousId ? patch.id : transition.from,
        to: transition.to === previousId ? patch.id : transition.to,
      }));
      nextSpec.ui.statePositions[patch.id] = nextSpec.ui.statePositions[previousId];
      delete nextSpec.ui.statePositions[previousId];
      setSelectedStateId(patch.id);
    }

    commitSpec(nextSpec);
  }, [commitSpec, selectedState, spec]);

  const updateTransition = useCallback((patch) => {
    if (!selectedTransition) {
      return;
    }

    const nextTransition = { ...selectedTransition, ...patch };
    const nextSpec = {
      ...spec,
      transitions: spec.transitions.map((transition) => transition.id === selectedTransition.id ? nextTransition : transition),
    };
    commitSpec(nextSpec);
  }, [commitSpec, selectedTransition, spec]);

  const onNodesChange = useCallback((changes) => {
    setNodes((current) => {
      const nextNodes = applyNodeChanges(changes, current);
      const nextSpec = clone(spec);
      nextSpec.ui ||= {};
      nextSpec.ui.statePositions ||= {};

      nextNodes.forEach((node) => {
        nextSpec.ui.statePositions[node.id] = node.position;
      });

      localStorage.setItem(storageKey, JSON.stringify(nextSpec));
      setSpec(nextSpec);
      return nextNodes;
    });
  }, [spec]);

  const onEdgesChange = useCallback((changes) => {
    setEdges((current) => applyEdgeChanges(changes, current));
  }, []);

  const onConnect = useCallback((connection) => {
    if (!connection.source || !connection.target) {
      return;
    }

    const from = connection.source === anyNodeId ? '*' : connection.source;
    const to = connection.target;
    const transition = {
      id: `${from === '*' ? 'any' : from}_to_${to}_${Date.now().toString(36)}`,
      from,
      to,
      condition: '填写转换条件。',
      requiredData: [],
      priority: 10,
      codexNotes: '',
    };
    const nextSpec = { ...spec, transitions: [...spec.transitions, transition] };
    commitSpec(nextSpec);
    setSelectedTransitionId(transition.id);
  }, [commitSpec, spec]);

  const addState = useCallback(() => {
    const index = spec.states.length + 1;
    const id = `state_${index}`;
    const nextSpec = clone(spec);
    nextSpec.states.push({
      id,
      name: `State ${index}`,
      purpose: '填写这个状态的目的。',
      enterAction: '',
      behavior: ['填写持续行为。'],
      exitAction: '',
      requiredData: [],
      codexNotes: '',
    });
    nextSpec.ui.statePositions[id] = { x: 80 + (index % 3) * 320, y: 80 + Math.floor(index / 3) * 240 };
    setSelectedStateId(id);
    commitSpec(nextSpec);
  }, [commitSpec, spec]);

  const addTransition = useCallback(() => {
    if (spec.states.length < 2) {
      return;
    }

    const from = selectedStateId || spec.states[0].id;
    const to = spec.states.find((state) => state.id !== from)?.id || spec.states[0].id;
    const transition = {
      id: `${from}_to_${to}_${Date.now().toString(36)}`,
      from,
      to,
      condition: '填写自然语言触发条件。',
      requiredData: [],
      priority: 10,
      codexNotes: '',
    };
    commitSpec({ ...spec, transitions: [...spec.transitions, transition] });
    setSelectedTransitionId(transition.id);
  }, [commitSpec, selectedStateId, spec]);

  const autoLayout = useCallback(() => {
    const nextSpec = clone(spec);
    const columns = Math.max(2, Math.ceil(Math.sqrt(spec.states.length)));
    nextSpec.states.forEach((state, index) => {
      nextSpec.ui.statePositions[state.id] = {
        x: 80 + (index % columns) * 360,
        y: 80 + Math.floor(index / columns) * 260,
      };
    });
    if (nextSpec.transitions.some((transition) => transition.from === '*')) {
      nextSpec.ui.statePositions[anyNodeId] = { x: -220, y: 340 };
    }
    commitSpec(nextSpec);
  }, [commitSpec, spec]);

  const resetDemo = useCallback(() => {
    const next = normalizeSpec(defaultSpec);
    setSelectedStateId(next.states[0]?.id || '');
    setSelectedTransitionId('');
    setOutputMode('prompt');
    commitSpec(next);
  }, [commitSpec]);

  const applyJson = useCallback(() => {
    try {
      const parsed = JSON.parse(jsonDraft);
      const next = normalizeSpec(parsed);
      setSelectedStateId(next.states[0]?.id || '');
      setSelectedTransitionId('');
      commitSpec(next);
    } catch (error) {
      window.alert(`JSON 解析失败：${error.message}`);
    }
  }, [commitSpec, jsonDraft]);

  const copyOutput = useCallback(async () => {
    await navigator.clipboard.writeText(output);
  }, [output]);

  const download = useCallback((name, content, type) => {
    const blob = new Blob([content], { type });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = name;
    link.click();
    URL.revokeObjectURL(link.href);
  }, []);

  return (
    <main className="app">
      <header className="topbar">
        <div className="title-block">
          <span>Unity AI Prompt Graph</span>
          <strong>{spec.task.title}</strong>
        </div>
        <div className="top-actions">
          <button type="button" onClick={addState}><Plus size={16} />状态</button>
          <button type="button" onClick={addTransition}><Plus size={16} />转换</button>
          <button type="button" onClick={autoLayout}><LayoutGrid size={16} />排布</button>
          <button type="button" onClick={resetDemo}><RotateCcw size={16} />示例</button>
        </div>
      </header>

      <section className="layout">
        <aside className="left-pane">
          <section className="panel">
            <div className="panel-title">任务</div>
            <Field label="标题" value={spec.task.title} onChange={(value) => updateTask({ title: value })} />
            <Field label="目标对象" value={spec.task.targetObject} onChange={(value) => updateTask({ targetObject: value })} />
            <Field label="目标模块" value={spec.task.targetModule} onChange={(value) => updateTask({ targetModule: value })} />
            <Field label="整体目标" textarea rows={4} value={spec.task.goal} onChange={(value) => updateTask({ goal: value })} />
            <Field label="项目扫描提示" textarea rows={4} value={spec.task.projectScanHints.join('\n')} onChange={(value) => updateTask({ projectScanHints: splitLines(value) })} />
            <Field label="实现要求" textarea rows={5} value={spec.task.implementationRequirements.join('\n')} onChange={(value) => updateTask({ implementationRequirements: splitLines(value) })} />
          </section>

          <section className="panel">
            <div className="panel-title">状态</div>
            {selectedState ? (
              <>
                <Field label="ID" value={selectedState.id} onChange={(value) => updateState({ id: value.trim() })} />
                <Field label="名称" value={selectedState.name} onChange={(value) => updateState({ name: value })} />
                <Field label="目的" textarea rows={3} value={selectedState.purpose} onChange={(value) => updateState({ purpose: value })} />
                <Field label="进入动作" textarea rows={2} value={selectedState.enterAction} onChange={(value) => updateState({ enterAction: value })} />
                <Field label="持续行为" textarea rows={5} value={selectedState.behavior.join('\n')} onChange={(value) => updateState({ behavior: splitLines(value) })} />
                <Field label="退出动作" textarea rows={2} value={selectedState.exitAction} onChange={(value) => updateState({ exitAction: value })} />
                <Field label="Required Data" value={selectedState.requiredData.join(', ')} onChange={(value) => updateState({ requiredData: splitCsv(value) })} />
                <Field label="Codex Notes" textarea rows={3} value={selectedState.codexNotes} onChange={(value) => updateState({ codexNotes: value })} />
              </>
            ) : <p className="empty">选择一个状态节点。</p>}
          </section>

          <section className="panel">
            <div className="panel-title">转换</div>
            {selectedTransition ? (
              <>
                <Field label="From" value={selectedTransition.from} onChange={(value) => updateTransition({ from: value.trim() })} />
                <Field label="To" value={selectedTransition.to} onChange={(value) => updateTransition({ to: value.trim() })} />
                <Field label="触发条件" textarea rows={4} value={selectedTransition.condition} onChange={(value) => updateTransition({ condition: value })} />
                <Field label="Required Data" value={selectedTransition.requiredData.join(', ')} onChange={(value) => updateTransition({ requiredData: splitCsv(value) })} />
                <Field label="Priority" value={String(selectedTransition.priority)} onChange={(value) => updateTransition({ priority: Number(value || 0) })} />
                <Field label="Codex Notes" textarea rows={3} value={selectedTransition.codexNotes} onChange={(value) => updateTransition({ codexNotes: value })} />
              </>
            ) : <p className="empty">选择一条连线。</p>}
          </section>
        </aside>

        <section className="canvas-pane">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onNodeClick={(_, node) => {
              if (node.id !== anyNodeId) {
                setSelectedStateId(node.id);
              }
              setSelectedTransitionId('');
            }}
            onEdgeClick={(_, edge) => {
              setSelectedTransitionId(edge.id);
            }}
            fitView
          >
            <Background color="#b8c2b6" gap={22} />
            <Controls position="bottom-left" />
            <MiniMap nodeStrokeWidth={3} pannable zoomable />
          </ReactFlow>
        </section>

        <aside className="right-pane">
          <section className="output-toolbar">
            <div className="segmented">
              <button className={outputMode === 'prompt' ? 'active' : ''} type="button" onClick={() => setOutputMode('prompt')}><Sparkles size={15} />Prompt</button>
              <button className={outputMode === 'json' ? 'active' : ''} type="button" onClick={() => setOutputMode('json')}><FileJson size={15} />JSON</button>
            </div>
            <div className="icon-row">
              <button type="button" title="复制" onClick={copyOutput}><Copy size={16} /></button>
              <button type="button" title="下载" onClick={() => download(outputMode === 'json' ? `${spec.task.targetObject}-spec.json` : `${spec.task.targetObject}-codex-prompt.md`, output, outputMode === 'json' ? 'application/json' : 'text/markdown')}><Download size={16} /></button>
            </div>
          </section>
          <textarea className="output" value={output} readOnly={outputMode !== 'json'} onChange={(event) => setJsonDraft(event.target.value)} spellCheck="false" />
          <button className="apply-json" type="button" disabled={outputMode !== 'json'} onClick={applyJson}>从 JSON 应用</button>
        </aside>
      </section>
    </main>
  );
}

createRoot(document.getElementById('root')).render(<App />);
