import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Background,
  Controls,
  BaseEdge,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  applyEdgeChanges,
  applyNodeChanges,
} from '@xyflow/react';
import { ChevronDown, ChevronRight, Copy, Download, FileJson, GripVertical, LayoutGrid, Plus, RefreshCw, RotateCcw, Save, Sparkles, Trash2, Upload } from 'lucide-react';
import '@xyflow/react/dist/style.css';
import './styles.css';

const storageKey = 'unity-ai-prompt-graph:react-v1';
const projectDocumentType = 'unity-ai-state-project';
const legacyDocumentTypes = new Set(['unity-ai-codex-spec', projectDocumentType]);
const apiBaseUrl = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8787';
const projectFileSuffix = 'ai-state-project.json';
const aiSpecFileSuffix = 'ai-state-spec.json';
const anyNodeId = '__any__';
const NODE_SCALE = 3;
const NODE_LAYOUT_VERSION = 2;
const EDGE_BORDER_RADIUS = 48 * NODE_SCALE;
const EDGE_OFFSET = 36 * NODE_SCALE;
const EDGE_LANE_DISTANCE = 14 * NODE_SCALE;
const EDGE_MAX_LANES = 40;
const EDGE_NODE_CLEARANCE = 52 * NODE_SCALE;
const EDGE_CARD_AVOIDANCE_MARGIN = 8 * NODE_SCALE;
const EDGE_CARD_ROUTE_MARGIN = 10 * NODE_SCALE;
const EDGE_DIRECT_ROUTE_LIMIT = EDGE_NODE_CLEARANCE * 2;
const STATE_NODE_WIDTH = 624 * NODE_SCALE;
const ANY_NODE_WIDTH = 260 * NODE_SCALE;
const NODE_PORT_HEIGHT = 300 * NODE_SCALE;
const STATE_NODE_MIN_HEIGHT = 220 * NODE_SCALE;
const TRANSITION_HANDLE_START_Y = 68 * NODE_SCALE;
const TRANSITION_HANDLE_STEP_Y = 64 * NODE_SCALE;
const STATE_SOURCE_X_RATIO = 0.95;
const EDGE_COLLISION_EPSILON = 0.1;
const CROSSING_COLOR_HUE = 16;
const CROSSING_COLOR_SATURATION = 52;
const CROSSING_COLOR_LIGHTNESS = 42;
const HUE_OFFSET_BOOST = 1.4;

const defaultSpec = {
  schemaVersion: '1.0.0',
  documentType: 'unity-ai-codex-spec',
  task: {
    title: '两状态循环 AI 状态机',
    targetObject: 'LoopEnemy',
    targetModule: 'Unity AI',
    goal: '创建一个可维护的两状态循环 AI：状态 1 固定等待两秒；状态 2 每轮 50% 概率向 player 移动，50% 概率向随机方向移动，然后回到状态 1。',
    projectScanHints: [
      '搜索 Enemy、Creature、StateMachine、Animator、Movement、Health 相关脚本。',
      '检查是否已有移动组件、目标引用、随机移动或 NavMesh 封装。',
      '如果已有接口或服务，优先复用项目现有结构。',
      '生成层只负责状态机流程；用户实现层只负责状态行为和转换判断。',
    ],
    implementationRequirements: [
      '先输出计划修改的文件和原因，等待确认后再改代码。',
      '不要直接重构全项目。',
      '生成两层 partial class：generated 文件负责流程控制，user partial 文件按状态卡片拆分。',
      '每个状态卡片对应一个 user partial .cs，包含该状态的 Enter/Tick/Exit 和从该状态出发的转换判断。',
      'generated 文件可以重复覆盖；user partial 文件如果已存在，不要覆盖用户已有方法体。',
      '不要每帧硬编码查找 Player。',
      '优先使用已有组件和接口。',
      '不要为这个导出再生成 StateMachineRunner / IAiAction / IAiCondition 组件层，除非现有项目强制要求。',
    ],
  },
  contacts: [
    {
      id: 'player_target',
      name: '当前目标',
      group: 'external',
      description: '读取当前 player 目标。状态 2 的用户实现可在 50% 分支中朝该目标移动。',
      returnValue: 'Transform / GameObject / bool isValid。',
      suggestedInterface: 'ITargetContact',
    },
    {
      id: 'state_completed',
      name: '当前状态执行完毕',
      group: 'internal',
      description: '由用户实现层判断当前状态是否完成；状态 1 可用 StateElapsedSeconds >= 2f，状态 2 可在一次移动完成后返回 true。',
      returnValue: 'bool',
      suggestedInterface: 'IStateCompletionContact',
    },
  ],
  states: [
    {
      id: 'wait_two_seconds',
      name: '固定两秒',
      purpose: '固定等待两秒，然后进入概率移动状态。',
      behavior: ['进入状态后保持原地或维持当前姿态。', '等待 StateElapsedSeconds 达到 2 秒。'],
      codexNotes: '转换判断由用户实现层的 CanWaitTwoSecondsToMoveChoice() 决定，通常返回 StateElapsedSeconds >= 2f。',
    },
    {
      id: 'move_choice',
      name: '概率移动',
      purpose: '执行一次移动选择：50% 概率向 player 移动，50% 概率向随机方向移动。',
      behavior: ['每次进入状态时随机一次。', '随机值小于 0.5 时向 player 移动一步。', '随机值大于等于 0.5 时向随机方向移动一步。', '移动动作完成后回到固定两秒状态。'],
      codexNotes: '具体移动方式由用户实现层决定，优先复用项目已有 Movement/NavMesh/Controller 组件。',
    },
  ],
  transitions: [
    {
      id: 'wait_two_seconds_to_move_choice',
      from: 'wait_two_seconds',
      to: 'move_choice',
      condition: '固定两秒等待完成。',
      requiredContacts: ['state_completed'],
      priority: 10,
      codexNotes: '',
    },
    {
      id: 'move_choice_to_wait_two_seconds',
      from: 'move_choice',
      to: 'wait_two_seconds',
      condition: '概率移动动作完成。',
      requiredContacts: ['state_completed'],
      priority: 10,
      codexNotes: '',
    },
  ],
  ui: {
    nodeScale: NODE_SCALE,
    nodeLayoutVersion: NODE_LAYOUT_VERSION,
    statePositions: {
      wait_two_seconds: { x: 80 * NODE_SCALE, y: 120 * NODE_SCALE },
      move_choice: { x: 850 * NODE_SCALE, y: 120 * NODE_SCALE },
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

function normalizeStateId(value) {
  return value
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

const normalizeContactId = normalizeStateId;

function dedupeStatesById(states = []) {
  const seen = new Set();
  const result = [];

  for (let index = states.length - 1; index >= 0; index -= 1) {
    const state = states[index];
    const stateId = normalizeStateId(state.id || '');

    if (!stateId || seen.has(stateId)) {
      continue;
    }

    seen.add(stateId);
    result.unshift({ ...state, id: stateId });
  }

  return result;
}

function suggestContactInterface(contactId) {
  const words = normalizeContactId(contactId).split('_').filter(Boolean);
  const name = words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join('');
  return name ? `I${name}Contact` : 'IContact';
}

function listText(items) {
  return items?.length ? items.map((item) => `- ${item}`).join('\n') : '- 无';
}

function toPascalCase(value, fallback = 'Ai') {
  const words = normalizeStateId(value || '')
    .split('_')
    .filter(Boolean);
  const name = words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join('');

  if (!name) {
    return fallback;
  }

  return /^\d/.test(name) ? `${fallback}${name}` : name;
}

function getMachineClassName(task = {}) {
  const rawName = task.targetObject || task.title || 'AiStateMachine';
  const baseName = toPascalCase(rawName, 'Ai');

  return baseName.endsWith('StateMachine') ? baseName : `${baseName}StateMachine`;
}

function buildCodegenContract(project, exportedTransitions = null) {
  const stateIds = new Set((project.states || []).map((state) => state.id).filter(Boolean));
  const transitions = exportedTransitions || (project.transitions || [])
    .filter((transition) => transition.from && transition.to)
    .filter((transition) => transition.from === '*' || stateIds.has(transition.from))
    .filter((transition) => stateIds.has(transition.to));
  const className = getMachineClassName(project.task || {});
  const userDirectory = 'Assets/Scripts/AI/User';
  const statePrefixById = new Map((project.states || []).map((state, index) => [
    state.id,
    toPascalCase(state.id || state.name, `State${index + 1}`),
  ]));
  const transitionContracts = transitions.map((transition, index) => {
    const filePrefix = transition.from === '*'
      ? 'AnyState'
      : (statePrefixById.get(transition.from) || `Transition${index + 1}`);

    return {
      id: transition.id,
      from: transition.from,
      to: transition.to,
      priority: transition.priority,
      conditionMethod: `Can${toPascalCase(transition.id, `Transition${index + 1}`)}`,
      userFile: `${userDirectory}/${className}.${filePrefix}.cs`,
    };
  });
  const transitionsByFrom = transitionContracts.reduce((groups, transition) => {
    if (!groups.has(transition.from)) {
      groups.set(transition.from, []);
    }
    groups.get(transition.from).push(transition);
    return groups;
  }, new Map());
  const userFiles = [];
  const states = (project.states || []).map((state) => {
    const methodPrefix = statePrefixById.get(state.id) || 'State';
    const userFile = `${userDirectory}/${className}.${methodPrefix}.cs`;
    const outgoingTransitions = transitionsByFrom.get(state.id) || [];
    const stateMethods = [`Enter${methodPrefix}`, `Tick${methodPrefix}`, `Exit${methodPrefix}`];
    const transitionMethods = outgoingTransitions.map((transition) => transition.conditionMethod);

    userFiles.push({
      kind: 'state',
      stateId: state.id,
      file: userFile,
      stateMethods,
      transitionMethods,
    });

    return {
      id: state.id,
      methodPrefix,
      userFile,
      enterMethod: `Enter${methodPrefix}`,
      tickMethod: `Tick${methodPrefix}`,
      exitMethod: `Exit${methodPrefix}`,
      transitionMethods,
    };
  });
  const globalTransitions = transitionsByFrom.get('*') || [];

  if (globalTransitions.length) {
    userFiles.push({
      kind: 'globalTransitions',
      file: `${userDirectory}/${className}.AnyState.cs`,
      transitionMethods: globalTransitions.map((transition) => transition.conditionMethod),
    });
  }

  return compactOutput({
    mode: 'two-layer-partial',
    language: 'unity-csharp',
    namespace: 'Game.AI.Generated',
    className,
    startState: project.states?.[0]?.id || '',
    generatedFile: `Assets/Scripts/AI/Generated/${className}.generated.cs`,
    userDirectory,
    userFilePattern: `${className}.{StateMethodPrefix}.cs`,
    userFiles,
    runtimeModel: 'Generated partial owns the state machine loop; user partial files split state behavior and transition predicates by state card.',
    generatedLayerResponsibilities: [
      'Hold current state id and elapsed seconds for the active state.',
      'Call Enter/Tick/Exit methods on the user partial.',
      'Evaluate global transitions first, then current-state transitions by descending priority.',
      'Change state and reset StateElapsedSeconds when a transition passes.',
      'Expose CurrentStateId and StateElapsedSeconds to the user partial.',
    ],
    userLayerResponsibilities: [
      'Use the same partial class across all user implementation files.',
      'Create one user partial file per state card.',
      "In each state file, implement that state's Enter/Tick/Exit methods and outgoing transition predicates.",
      'Put global Any State transition predicates in the AnyState user partial file.',
      'Use existing project movement, targeting, random, animation, and data components.',
      'Do not edit the generated file by hand.',
    ],
    states,
    transitions: transitionContracts,
  });
}

function formatMethodList(codegen) {
  const stateMethods = (codegen.states || [])
    .map((state) => `- State \`${state.id}\` in \`${state.userFile || ''}\`: \`${state.enterMethod}()\`, \`${state.tickMethod}(float deltaTime)\`, \`${state.exitMethod}()\``)
    .join('\n') || '- 无';
  const transitionMethods = (codegen.transitions || [])
    .map((transition) => `- Transition \`${transition.id}\`: \`${transition.conditionMethod}()\` returns bool; ${transition.from} -> ${transition.to}; priority ${transition.priority}; file \`${transition.userFile || ''}\``)
    .join('\n') || '- 无';

  return { stateMethods, transitionMethods };
}

function formatUserFileList(codegen) {
  return (codegen.userFiles || [])
    .map((userFile) => {
      const label = userFile.stateId ? `State \`${userFile.stateId}\`` : 'Global / Any State transitions';
      const stateMethods = (userFile.stateMethods || []).map((method) => `\`${method}\``).join(', ') || 'none';
      const transitionMethods = (userFile.transitionMethods || []).map((method) => `\`${method}\``).join(', ') || 'none';
      return `- \`${userFile.file}\`: ${label}; state methods: ${stateMethods}; transition predicates: ${transitionMethods}`;
    })
    .join('\n') || '- 无';
}

function buildSpiderStyleContract(codegen) {
  const className = codegen.className || '';
  const namespace = codegen.namespace || '';
  const userFileOwnership = (codegen.userFiles || []).map((userFile) => {
    const label = userFile.stateId ? `state \`${userFile.stateId}\`` : 'global Any State transitions';
    const stateMethods = (userFile.stateMethods || []).map((method) => `\`${method}\``).join(', ') || 'none';
    const transitionMethods = (userFile.transitionMethods || []).map((method) => `\`${method}\``).join(', ') || 'none';
    return `- \`${userFile.file}\` owns ${label}; state methods: ${stateMethods}; transition predicates: ${transitionMethods}`;
  }).join('\n') || '- 无';
  const stateSignatures = (codegen.states || []).map((state) => `- In \`${state.userFile || ''}\`:
  - \`private void ${state.enterMethod}()\`
  - \`private void ${state.tickMethod}(float deltaTime)\`
  - \`private void ${state.exitMethod}()\``).join('\n') || '- 无';
  const transitionSignatures = (codegen.transitions || []).map((transition) => `- In \`${transition.userFile || ''}\`: \`private bool ${transition.conditionMethod}()\` for \`${transition.from}\` -> \`${transition.to}\`, priority ${transition.priority}`).join('\n') || '- 无';

  return `## Required C# Shape

Use the Spider sample style: one generated flow-control partial plus multiple user partial files sharing the same class.

Generated flow file:
- Exact file: \`${codegen.generatedFile}\`
- Exact type: \`${namespace}.${className}\`
- Inherits \`UnityEngine.MonoBehaviour\`.
- Uses \`public partial class\`, not nested state classes.
- May be overwritten on every graph export.
- Contains only deterministic flow plumbing: state IDs, start state, current state, elapsed time, Tick, transition registration, priority selection, state switching, and calls into user methods.
- Must not contain gameplay behavior such as movement, damage, animation, target lookup, or random movement decisions.
- Should expose \`CurrentStateId\`, \`StateElapsedSeconds\`, and \`Owner => gameObject\`.
- Should declare \`partial void OnStateMachineAwake();\` and call it from \`Awake()\` before initialization.
- Start state must be \`${codegen.startState}\`.
- Use \`Mathf.Max(0f, deltaTime)\` before adding elapsed time.
- Evaluate global \`from: "*"\` transitions before state Tick and again after state Tick.
- Evaluate current-state transitions after state Tick, choosing the highest priority passing transition.
- \`SetState(string stateId)\` should ignore empty, same, or unknown state IDs.

Generated flow skeleton:

\`\`\`csharp
using System;
using UnityEngine;

namespace ${namespace}
{
    [DisallowMultipleComponent]
    public partial class ${className} : MonoBehaviour
    {
        // public const string <StatePrefix>StateId = "<state_id>";
        // private const string StartStateId = <StartStatePrefix>StateId;
        // private TransitionDefinition[] _transitions;
        // partial void OnStateMachineAwake();
        // public string CurrentStateId { get; private set; }
        // public float StateElapsedSeconds { get; private set; }
        // public GameObject Owner => gameObject;
        // Awake -> OnStateMachineAwake -> InitializeStateMachine
        // Update -> Tick(Time.deltaTime)
        // Tick -> global transitions -> state tick -> global transitions -> current-state transitions
        // Enter/Tick/Exit switch statements call user partial methods.
    }
}
\`\`\`

User partial files:
- Use the exact files listed in \`codegen.userFiles\`; do not merge them into one user file.
- Every user file must declare the same namespace \`${namespace}\` and \`public partial class ${className}\`.
- State files contain that state card's \`Enter*\`, \`Tick*(float deltaTime)\`, \`Exit*\`, and outgoing \`Can*\` transition predicates.
- The shared/base user partial may hold serialized references and helper properties used by several state files.
- If a user file already exists, preserve existing method bodies. Only add missing methods, fields, or helpers needed by the new graph.
- Do not edit generated flow code by hand inside user files.

User file ownership:

${userFileOwnership}

Required state method signatures:

${stateSignatures}

Required transition predicate signatures:

${transitionSignatures}`;
}

function getNodeWidthByType(nodeType) {
  return nodeType === 'any' ? ANY_NODE_WIDTH : STATE_NODE_WIDTH;
}

function getNodeHeight(node) {
  if (node?.type !== 'state') {
    return NODE_PORT_HEIGHT;
  }

  const height = Number(node.data?.size?.height);
  return Number.isFinite(height) ? Math.max(STATE_NODE_MIN_HEIGHT, height) : NODE_PORT_HEIGHT;
}

function getStateNodeHeight(spec, stateId) {
  const height = Number(spec.ui?.stateSizes?.[stateId]?.height);
  return Number.isFinite(height) ? Math.max(STATE_NODE_MIN_HEIGHT, height) : NODE_PORT_HEIGHT;
}

function getNodeBounds(node) {
  if (!node) {
    return null;
  }

  const width = getNodeWidthByType(node.type);
  const height = getNodeHeight(node);
  return {
    left: node.position.x,
    right: node.position.x + width,
    top: node.position.y,
    bottom: node.position.y + height,
    width,
    height,
  };
}

function estimateHandleY(handleIndex, totalHandles) {
  const count = Math.max(1, totalHandles);
  const step = 1 / (count + 1);
  return (handleIndex + 1) * step;
}

function getHandlePoint(node, isSource, handleIndex, handleTotal) {
  if (!node) {
    return null;
  }

  const width = getNodeWidthByType(node.type);
  const height = getNodeHeight(node);
  return {
    x: node.position.x + (isSource ? width : 0),
    y: node.position.y + height * estimateHandleY(handleIndex, handleTotal),
  };
}

function getHandleDirection(isSource) {
  return isSource ? Position.Right : Position.Left;
}

function getHandleVector(position) {
  if (position === Position.Left) {
    return { x: -1, y: 0 };
  }

  if (position === Position.Right) {
    return { x: 1, y: 0 };
  }

  if (position === Position.Top) {
    return { x: 0, y: -1 };
  }

  return { x: 0, y: 1 };
}

function dedupePoints(points) {
  return points.filter((point, index) => index === 0 || point.x !== points[index - 1].x || point.y !== points[index - 1].y);
}

function toSegments(points) {
  const filtered = dedupePoints(points);
  const segments = [];

  for (let i = 1; i < filtered.length; i++) {
    const a = filtered[i - 1];
    const b = filtered[i];

    if (Math.abs(a.x - b.x) < EDGE_COLLISION_EPSILON && Math.abs(a.y - b.y) < EDGE_COLLISION_EPSILON) {
      continue;
    }

    segments.push({
      x1: a.x,
      y1: a.y,
      x2: b.x,
      y2: b.y,
    });
  }

  return segments;
}

function isHorizontal(segment) {
  return Math.abs(segment.y1 - segment.y2) < EDGE_COLLISION_EPSILON;
}

function isVertical(segment) {
  return Math.abs(segment.x1 - segment.x2) < EDGE_COLLISION_EPSILON;
}

function overlapRange(a0, a1, b0, b1) {
  const maxStart = Math.max(Math.min(a0, a1), Math.min(b0, b1));
  const minEnd = Math.min(Math.max(a0, a1), Math.max(b0, b1));
  return minEnd - maxStart;
}

function segmentsOverlapParallel(a, b) {
  if (isHorizontal(a) && isHorizontal(b)) {
    const overlap = overlapRange(a.x1, a.x2, b.x1, b.x2);
    return Math.abs(a.y1 - b.y1) <= EDGE_COLLISION_EPSILON && overlap > EDGE_COLLISION_EPSILON;
  }

  if (isVertical(a) && isVertical(b)) {
    const overlap = overlapRange(a.y1, a.y2, b.y1, b.y2);
    return Math.abs(a.x1 - b.x1) <= EDGE_COLLISION_EPSILON && overlap > EDGE_COLLISION_EPSILON;
  }

  return false;
}

function chooseOutsideCorridorY(sourceBounds, targetBounds, sourcePoint, targetPoint, lane = 0) {
  const top = Math.min(sourceBounds.top, targetBounds.top) - EDGE_NODE_CLEARANCE;
  const bottom = Math.max(sourceBounds.bottom, targetBounds.bottom) + EDGE_NODE_CLEARANCE;
  const midpointY = (sourcePoint.y + targetPoint.y) / 2;
  const centerY = (top + bottom) / 2;
  const preferredSide = midpointY < centerY ? 'top' : 'bottom';
  const laneDistance = Math.abs(lane) * EDGE_LANE_DISTANCE;

  if (lane > 0) {
    return bottom + laneDistance;
  }

  if (lane < 0) {
    return top - laneDistance;
  }

  return preferredSide === 'top' ? top : bottom;
}

function buildRoutePoints(sourcePoint, targetPoint, sourcePosition, targetPosition, centerX, centerY, routeOptions = {}) {
  const sourceDir = getHandleVector(sourcePosition);
  const targetDir = getHandleVector(targetPosition);
  const routeShape = routeOptions.routeShape || 'auto';
  const horizontalOppositePorts = (sourcePosition === Position.Right || sourcePosition === Position.Left) &&
    (targetPosition === Position.Right || targetPosition === Position.Left);

  const sourceGapped = {
    x: sourcePoint.x + sourceDir.x * EDGE_OFFSET,
    y: sourcePoint.y + sourceDir.y * EDGE_OFFSET,
  };

  const targetGapped = {
    x: targetPoint.x + targetDir.x * EDGE_OFFSET,
    y: targetPoint.y + targetDir.y * EDGE_OFFSET,
  };

  if (routeShape === 'grid') {
    const gridPoints = buildGridRoutePoints(sourcePoint, targetPoint, sourcePosition, targetPosition, routeOptions);

    if (gridPoints.length) {
      return gridPoints;
    }
  }

  if (routeShape === 'strict') {
    const strictPoints = buildStrictRoutePoints(sourcePoint, targetPoint, sourcePosition, targetPosition, routeOptions);

    if (strictPoints.length) {
      return strictPoints;
    }
  }

  const finalCenterX = Number.isFinite(centerX) ? centerX : (sourceGapped.x + targetGapped.x) / 2;
  const finalCenterY = Number.isFinite(centerY) ? centerY : (sourceGapped.y + targetGapped.y) / 2;
  const sourceBounds = routeOptions.sourceBounds;
  const targetBounds = routeOptions.targetBounds;
  const lane = routeOptions.lane || 0;
  const sourceToTargetPointsBackward = sourcePosition === Position.Right && targetPosition === Position.Left &&
    targetPoint.x <= sourcePoint.x + EDGE_OFFSET * 2;
  const leftToRightBackward = sourcePosition === Position.Left && targetPosition === Position.Right &&
    targetPoint.x >= sourcePoint.x - EDGE_OFFSET * 2;
  const horizontalBoundsOverlap = sourceBounds && targetBounds &&
    overlapRange(sourceBounds.left, sourceBounds.right, targetBounds.left, targetBounds.right) > EDGE_COLLISION_EPSILON;
  const crampedHorizontalSpace = Math.abs(targetPoint.x - sourcePoint.x) < EDGE_OFFSET * 3;
  const shouldUseCorridorY = horizontalOppositePorts && sourceBounds && targetBounds &&
    (sourceToTargetPointsBackward || leftToRightBackward || horizontalBoundsOverlap || crampedHorizontalSpace);

  if (routeShape === 'corridorY' || (routeShape === 'auto' && shouldUseCorridorY)) {
    const corridorY = chooseOutsideCorridorY(sourceBounds, targetBounds, sourcePoint, targetPoint, lane);
    return [
      sourcePoint,
      sourceGapped,
      { x: sourceGapped.x, y: corridorY },
      { x: targetGapped.x, y: corridorY },
      targetGapped,
      targetPoint,
    ];
  }

  return [
    sourcePoint,
    sourceGapped,
    { x: finalCenterX, y: sourceGapped.y },
    { x: finalCenterX, y: targetGapped.y },
    targetGapped,
    targetPoint,
  ];
}

function uniqueSorted(values) {
  return [...new Set(values
    .filter((value) => Number.isFinite(value))
    .map((value) => Number(value.toFixed(2))))].sort((a, b) => a - b);
}

function compressOrthogonalPoints(points) {
  const filtered = dedupePoints(points);
  const compressed = [];

  filtered.forEach((point) => {
    compressed.push(point);

    while (compressed.length >= 3) {
      const a = compressed[compressed.length - 3];
      const b = compressed[compressed.length - 2];
      const c = compressed[compressed.length - 1];
      const sameX = Math.abs(a.x - b.x) < EDGE_COLLISION_EPSILON && Math.abs(b.x - c.x) < EDGE_COLLISION_EPSILON;
      const sameY = Math.abs(a.y - b.y) < EDGE_COLLISION_EPSILON && Math.abs(b.y - c.y) < EDGE_COLLISION_EPSILON;

      if (!sameX && !sameY) {
        break;
      }

      compressed.splice(compressed.length - 2, 1);
    }
  });

  return compressed;
}

function getPointKey(point) {
  return `${point.x.toFixed(2)},${point.y.toFixed(2)}`;
}

function getGridSegmentClearanceCost(segment, blockers) {
  let cost = 0;

  blockers.forEach((bounds) => {
    if (isHorizontal(segment)) {
      const nearTop = Math.abs(segment.y1 - bounds.top);
      const nearBottom = Math.abs(segment.y1 - bounds.bottom);
      const overlap = overlapRange(segment.x1, segment.x2, bounds.left, bounds.right);

      if (overlap > EDGE_COLLISION_EPSILON) {
        cost += Math.max(0, EDGE_CARD_ROUTE_MARGIN - Math.min(nearTop, nearBottom));
      }
    }

    if (isVertical(segment)) {
      const nearLeft = Math.abs(segment.x1 - bounds.left);
      const nearRight = Math.abs(segment.x1 - bounds.right);
      const overlap = overlapRange(segment.y1, segment.y2, bounds.top, bounds.bottom);

      if (overlap > EDGE_COLLISION_EPSILON) {
        cost += Math.max(0, EDGE_CARD_ROUTE_MARGIN - Math.min(nearLeft, nearRight));
      }
    }
  });

  return cost;
}

function buildGridRoutePoints(sourcePoint, targetPoint, sourcePosition, targetPosition, routeOptions = {}) {
  const blockers = routeOptions.blockerBounds || [];

  if (!blockers.length) {
    return [];
  }

  const sourceDir = getHandleVector(sourcePosition);
  const targetDir = getHandleVector(targetPosition);
  const sourceGapped = {
    x: sourcePoint.x + sourceDir.x * EDGE_OFFSET,
    y: sourcePoint.y + sourceDir.y * EDGE_OFFSET,
  };
  const targetGapped = {
    x: targetPoint.x + targetDir.x * EDGE_OFFSET,
    y: targetPoint.y + targetDir.y * EDGE_OFFSET,
  };
  const laneOffset = Math.abs(routeOptions.lane || 0) * EDGE_LANE_DISTANCE;
  const outerOffset = EDGE_CARD_ROUTE_MARGIN * 2 + laneOffset;
  const minLeft = Math.min(...blockers.map((bounds) => bounds.left));
  const maxRight = Math.max(...blockers.map((bounds) => bounds.right));
  const minTop = Math.min(...blockers.map((bounds) => bounds.top));
  const maxBottom = Math.max(...blockers.map((bounds) => bounds.bottom));
  const xValues = [
    sourceGapped.x,
    targetGapped.x,
    sourceGapped.x + sourceDir.x * outerOffset,
    targetGapped.x + targetDir.x * outerOffset,
    minLeft - outerOffset,
    maxRight + outerOffset,
  ];
  const yValues = [
    sourceGapped.y,
    targetGapped.y,
    sourceGapped.y + sourceDir.y * outerOffset,
    targetGapped.y + targetDir.y * outerOffset,
    minTop - outerOffset,
    maxBottom + outerOffset,
  ];

  blockers.forEach((bounds) => {
    xValues.push(bounds.left - EDGE_CARD_ROUTE_MARGIN, bounds.right + EDGE_CARD_ROUTE_MARGIN);
    yValues.push(bounds.top - EDGE_CARD_ROUTE_MARGIN, bounds.bottom + EDGE_CARD_ROUTE_MARGIN);
  });

  const xCoords = uniqueSorted(xValues);
  const yCoords = uniqueSorted(yValues);
  const xIndex = new Map(xCoords.map((value, index) => [value.toFixed(2), index]));
  const yIndex = new Map(yCoords.map((value, index) => [value.toFixed(2), index]));
  const start = {
    x: Number(sourceGapped.x.toFixed(2)),
    y: Number(sourceGapped.y.toFixed(2)),
  };
  const end = {
    x: Number(targetGapped.x.toFixed(2)),
    y: Number(targetGapped.y.toFixed(2)),
  };
  const startKey = getPointKey(start);
  const endKey = getPointKey(end);
  const costs = new Map([[startKey, 0]]);
  const previous = new Map();
  const open = [{ point: start, key: startKey, priority: getPointDistance(start, end) }];
  const visited = new Set();

  while (open.length) {
    open.sort((a, b) => a.priority - b.priority);
    const current = open.shift();

    if (visited.has(current.key)) {
      continue;
    }

    if (current.key === endKey) {
      break;
    }

    visited.add(current.key);
    const xi = xIndex.get(current.point.x.toFixed(2));
    const yi = yIndex.get(current.point.y.toFixed(2));
    const neighbors = [];

    if (xi > 0) {
      neighbors.push({ x: xCoords[xi - 1], y: current.point.y });
    }
    if (xi < xCoords.length - 1) {
      neighbors.push({ x: xCoords[xi + 1], y: current.point.y });
    }
    if (yi > 0) {
      neighbors.push({ x: current.point.x, y: yCoords[yi - 1] });
    }
    if (yi < yCoords.length - 1) {
      neighbors.push({ x: current.point.x, y: yCoords[yi + 1] });
    }

    neighbors.forEach((neighbor) => {
      const segment = {
        x1: current.point.x,
        y1: current.point.y,
        x2: neighbor.x,
        y2: neighbor.y,
      };

      if (blockers.some((bounds) => segmentIntersectsBoundsInterior(segment, bounds))) {
        return;
      }

      const nextKey = getPointKey(neighbor);
      const stepCost = getPointDistance(current.point, neighbor) + getGridSegmentClearanceCost(segment, blockers) * 10;
      const nextCost = costs.get(current.key) + stepCost;

      if (nextCost >= (costs.get(nextKey) ?? Infinity)) {
        return;
      }

      costs.set(nextKey, nextCost);
      previous.set(nextKey, current.key);
      open.push({
        point: neighbor,
        key: nextKey,
        priority: nextCost + getPointDistance(neighbor, end),
      });
    });
  }

  if (!costs.has(endKey)) {
    return [];
  }

  const path = [];
  let cursor = endKey;

  while (cursor) {
    const [x, y] = cursor.split(',').map(Number);
    path.unshift({ x, y });

    if (cursor === startKey) {
      break;
    }

    cursor = previous.get(cursor);
  }

  return compressOrthogonalPoints([sourcePoint, ...path, targetPoint]);
}

function canUseDirectTwoBendRoute(sourcePoint, targetPoint, sourcePosition, targetPosition) {
  const dx = Math.abs(targetPoint.x - sourcePoint.x);
  const dy = Math.abs(targetPoint.y - sourcePoint.y);

  if (dx > EDGE_DIRECT_ROUTE_LIMIT || dy > EDGE_DIRECT_ROUTE_LIMIT) {
    return false;
  }

  if (sourcePosition === Position.Right && targetPosition === Position.Left) {
    return targetPoint.x > sourcePoint.x;
  }

  if (sourcePosition === Position.Left && targetPosition === Position.Right) {
    return sourcePoint.x > targetPoint.x;
  }

  if (sourcePosition === Position.Bottom && targetPosition === Position.Top) {
    return targetPoint.y > sourcePoint.y;
  }

  if (sourcePosition === Position.Top && targetPosition === Position.Bottom) {
    return sourcePoint.y > targetPoint.y;
  }

  return false;
}

function buildDirectTwoBendRoutePoints(sourcePoint, targetPoint, sourcePosition, targetPosition, routeOptions = {}) {
  if (!canUseDirectTwoBendRoute(sourcePoint, targetPoint, sourcePosition, targetPosition)) {
    return [];
  }

  const horizontalPorts = (sourcePosition === Position.Right || sourcePosition === Position.Left) &&
    (targetPosition === Position.Right || targetPosition === Position.Left);
  const middle = horizontalPorts
    ? { x: (sourcePoint.x + targetPoint.x) / 2, y: null }
    : { x: null, y: (sourcePoint.y + targetPoint.y) / 2 };
  const points = horizontalPorts
    ? [
      sourcePoint,
      { x: middle.x, y: sourcePoint.y },
      { x: middle.x, y: targetPoint.y },
      targetPoint,
    ]
    : [
      sourcePoint,
      { x: sourcePoint.x, y: middle.y },
      { x: targetPoint.x, y: middle.y },
      targetPoint,
    ];
  const compressed = compressOrthogonalPoints(points);
  const blockers = (routeOptions.blockerBounds || [])
    .map((bounds) => expandBounds(bounds, -EDGE_CARD_AVOIDANCE_MARGIN))
    .filter(Boolean);

  if (countRouteBoundsHits(toSegments(compressed), blockers) > 0) {
    return [];
  }

  return compressed;
}

function buildCompactNearDetourRoutePoints(sourcePoint, targetPoint, sourcePosition, targetPosition, routeOptions = {}) {
  const dx = Math.abs(targetPoint.x - sourcePoint.x);
  const dy = Math.abs(targetPoint.y - sourcePoint.y);

  if (dx > EDGE_DIRECT_ROUTE_LIMIT || dy > EDGE_DIRECT_ROUTE_LIMIT) {
    return [];
  }

  const sourceDir = getHandleVector(sourcePosition);
  const targetDir = getHandleVector(targetPosition);
  const laneOffset = Math.abs(routeOptions.lane || 0) * 4;
  const stub = EDGE_CARD_ROUTE_MARGIN + laneOffset;
  const sourceStub = {
    x: sourcePoint.x + sourceDir.x * stub,
    y: sourcePoint.y + sourceDir.y * stub,
  };
  const targetStub = {
    x: targetPoint.x + targetDir.x * stub,
    y: targetPoint.y + targetDir.y * stub,
  };
  const horizontalPorts = (sourcePosition === Position.Right || sourcePosition === Position.Left) &&
    (targetPosition === Position.Right || targetPosition === Position.Left);
  const blockers = (routeOptions.blockerBounds || [])
    .map((bounds) => expandBounds(bounds, -EDGE_CARD_AVOIDANCE_MARGIN))
    .filter(Boolean);
  const corridorCandidates = horizontalPorts
    ? [
      Math.min(sourcePoint.y, targetPoint.y) - EDGE_CARD_ROUTE_MARGIN - laneOffset,
      Math.max(sourcePoint.y, targetPoint.y) + EDGE_CARD_ROUTE_MARGIN + laneOffset,
    ]
    : [
      Math.min(sourcePoint.x, targetPoint.x) - EDGE_CARD_ROUTE_MARGIN - laneOffset,
      Math.max(sourcePoint.x, targetPoint.x) + EDGE_CARD_ROUTE_MARGIN + laneOffset,
    ];

  return corridorCandidates
    .map((corridor) => {
      const points = horizontalPorts
        ? [
          sourcePoint,
          sourceStub,
          { x: sourceStub.x, y: corridor },
          { x: targetStub.x, y: corridor },
          targetStub,
          targetPoint,
        ]
        : [
          sourcePoint,
          sourceStub,
          { x: corridor, y: sourceStub.y },
          { x: corridor, y: targetStub.y },
          targetStub,
          targetPoint,
        ];
      const compressed = compressOrthogonalPoints(points);
      const segments = toSegments(compressed);

      return {
        points: compressed,
        score: countRouteBoundsHits(segments, blockers) * 100000 + getRouteLength(compressed),
      };
    })
    .sort((a, b) => a.score - b.score)[0]?.points || [];
}

function chooseStrictCorridorY(sourceLanePoint, targetLanePoint, blockers, lane = 0) {
  const laneOffset = Math.abs(lane) * EDGE_LANE_DISTANCE;
  const midpointY = (sourceLanePoint.y + targetLanePoint.y) / 2;
  const candidates = [
    midpointY + lane * EDGE_LANE_DISTANCE,
  ];

  blockers.forEach((bounds) => {
    candidates.push(
      bounds.top - EDGE_CARD_ROUTE_MARGIN - laneOffset,
      bounds.bottom + EDGE_CARD_ROUTE_MARGIN + laneOffset,
    );
  });

  if (blockers.length) {
    candidates.push(
      Math.min(...blockers.map((bounds) => bounds.top)) - EDGE_CARD_ROUTE_MARGIN * 2 - laneOffset,
      Math.max(...blockers.map((bounds) => bounds.bottom)) + EDGE_CARD_ROUTE_MARGIN * 2 + laneOffset,
    );
  }

  return candidates
    .filter((value) => Number.isFinite(value))
    .map((y) => {
      const segments = toSegments(dedupePoints([
        sourceLanePoint,
        { x: sourceLanePoint.x, y },
        { x: targetLanePoint.x, y },
        targetLanePoint,
      ]));
      return {
        y,
        score: countRouteBoundsHits(segments, blockers) * 100000 + Math.abs(y - midpointY),
      };
    })
    .sort((a, b) => a.score - b.score)[0]?.y ?? midpointY;
}

function buildStrictRoutePoints(sourcePoint, targetPoint, sourcePosition, targetPosition, routeOptions = {}) {
  const directPoints = buildDirectTwoBendRoutePoints(sourcePoint, targetPoint, sourcePosition, targetPosition, routeOptions);

  if (directPoints.length) {
    return directPoints;
  }

  const compactDetourPoints = buildCompactNearDetourRoutePoints(sourcePoint, targetPoint, sourcePosition, targetPosition, routeOptions);

  if (compactDetourPoints.length) {
    return compactDetourPoints;
  }

  const sourceDir = getHandleVector(sourcePosition);
  const targetDir = getHandleVector(targetPosition);
  const sourceLaneOffset = routeOptions.sourceLaneOffset || EDGE_LANE_DISTANCE;
  const targetLaneOffset = routeOptions.targetLaneOffset || EDGE_LANE_DISTANCE;
  const sourceLanePoint = {
    x: sourcePoint.x + sourceDir.x * (EDGE_OFFSET + sourceLaneOffset),
    y: sourcePoint.y,
  };
  const targetLanePoint = {
    x: targetPoint.x + targetDir.x * (EDGE_OFFSET + targetLaneOffset),
    y: targetPoint.y,
  };
  const corridorY = chooseStrictCorridorY(sourceLanePoint, targetLanePoint, routeOptions.blockerBounds || [], routeOptions.lane || 0);

  return compressOrthogonalPoints([
    sourcePoint,
    sourceLanePoint,
    { x: sourceLanePoint.x, y: corridorY },
    { x: targetLanePoint.x, y: corridorY },
    targetLanePoint,
    targetPoint,
  ]);
}

function getPointDistance(a, b) {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

function pointAlongSegment(a, b, distanceFromA) {
  const length = getPointDistance(a, b);
  if (length <= EDGE_COLLISION_EPSILON) {
    return { ...a };
  }

  const ratio = Math.max(0, Math.min(1, distanceFromA / length));
  return {
    x: a.x + (b.x - a.x) * ratio,
    y: a.y + (b.y - a.y) * ratio,
  };
}

function getRouteLabelPoint(points) {
  let total = 0;

  for (let i = 1; i < points.length; i += 1) {
    total += getPointDistance(points[i - 1], points[i]);
  }

  const halfway = total / 2;
  let travelled = 0;

  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    const length = getPointDistance(a, b);

    if (travelled + length >= halfway) {
      return pointAlongSegment(a, b, halfway - travelled);
    }

    travelled += length;
  }

  return points[Math.floor(points.length / 2)] || { x: 0, y: 0 };
}

function isCollinear(a, b, c) {
  return (Math.abs(a.x - b.x) < EDGE_COLLISION_EPSILON && Math.abs(b.x - c.x) < EDGE_COLLISION_EPSILON) ||
    (Math.abs(a.y - b.y) < EDGE_COLLISION_EPSILON && Math.abs(b.y - c.y) < EDGE_COLLISION_EPSILON);
}

function getCornerPoint(corner, neighbor, distance) {
  const length = getPointDistance(corner, neighbor);
  if (length <= EDGE_COLLISION_EPSILON) {
    return { ...corner };
  }

  const ratio = Math.min(1, distance / length);
  return {
    x: corner.x + (neighbor.x - corner.x) * ratio,
    y: corner.y + (neighbor.y - corner.y) * ratio,
  };
}

function roundedOrthogonalPath(points, radius = EDGE_BORDER_RADIUS) {
  const filtered = dedupePoints(points);
  if (!filtered.length) {
    return '';
  }

  if (filtered.length === 1) {
    return `M ${filtered[0].x} ${filtered[0].y}`;
  }

  let path = `M ${filtered[0].x} ${filtered[0].y}`;

  for (let i = 1; i < filtered.length - 1; i += 1) {
    const previous = filtered[i - 1];
    const current = filtered[i];
    const next = filtered[i + 1];

    if (isCollinear(previous, current, next)) {
      path += ` L ${current.x} ${current.y}`;
      continue;
    }

    const cornerRadius = Math.min(
      radius,
      getPointDistance(previous, current) / 2,
      getPointDistance(current, next) / 2,
    );
    const beforeCorner = getCornerPoint(current, previous, cornerRadius);
    const afterCorner = getCornerPoint(current, next, cornerRadius);

    path += ` L ${beforeCorner.x} ${beforeCorner.y} Q ${current.x} ${current.y} ${afterCorner.x} ${afterCorner.y}`;
  }

  const last = filtered[filtered.length - 1];
  path += ` L ${last.x} ${last.y}`;
  return path;
}

function getDominantAxis(sourcePoint, targetPoint, sourcePosition, targetPosition) {
  const sourceDir = getHandleVector(sourcePosition);
  const targetDir = getHandleVector(targetPosition);

  const sourceGapped = {
    x: sourcePoint.x + sourceDir.x * EDGE_OFFSET,
    y: sourcePoint.y + sourceDir.y * EDGE_OFFSET,
  };

  const targetGapped = {
    x: targetPoint.x + targetDir.x * EDGE_OFFSET,
    y: targetPoint.y + targetDir.y * EDGE_OFFSET,
  };

  return Math.abs(targetGapped.x - sourceGapped.x) >= Math.abs(targetGapped.y - sourceGapped.y) ? 'horizontal' : 'vertical';
}

function segmentIntersects(a, b) {
  const aHorizontal = isHorizontal(a);
  const bHorizontal = isHorizontal(b);
  const aVertical = isVertical(a);
  const bVertical = isVertical(b);

  if (aHorizontal && bVertical) {
    const x = b.x1;
    const y = a.y1;
    return x >= Math.min(a.x1, a.x2) - EDGE_COLLISION_EPSILON && x <= Math.max(a.x1, a.x2) + EDGE_COLLISION_EPSILON &&
      y >= Math.min(b.y1, b.y2) - EDGE_COLLISION_EPSILON && y <= Math.max(b.y1, b.y2) + EDGE_COLLISION_EPSILON;
  }

  if (aVertical && bHorizontal) {
    const x = a.x1;
    const y = b.y1;
    return x >= Math.min(b.x1, b.x2) - EDGE_COLLISION_EPSILON && x <= Math.max(b.x1, b.x2) + EDGE_COLLISION_EPSILON &&
      y >= Math.min(a.y1, a.y2) - EDGE_COLLISION_EPSILON && y <= Math.max(a.y1, a.y2) + EDGE_COLLISION_EPSILON;
  }

  return false;
}

function edgesCross(edgeA, edgeB) {
  for (const segA of edgeA.segments) {
    for (const segB of edgeB.segments) {
      if (!segmentIntersects(segA, segB)) {
        continue;
      }

      const ix = (isVertical(segA) ? segA.x1 : segB.x1);
      const iy = (isVertical(segA) ? segB.y1 : segA.y1);
      const intersection = `${ix.toFixed(2)},${iy.toFixed(2)}`;

      if (!edgeA.endpointKeySet.has(intersection) && !edgeB.endpointKeySet.has(intersection)) {
        return true;
      }
    }
  }

  return false;
}

function hasParallelOverlap(candidateSegments, others) {
  for (const other of others) {
    for (const a of candidateSegments) {
      for (const b of other.segments) {
        if (segmentsOverlapParallel(a, b)) {
          return true;
        }
      }
    }
  }

  return false;
}

function countParallelOverlaps(candidateSegments, others) {
  let count = 0;

  for (const other of others) {
    for (const a of candidateSegments) {
      for (const b of other.segments) {
        if (segmentsOverlapParallel(a, b)) {
          count += 1;
        }
      }
    }
  }

  return count;
}

function getSegmentIntersectionKey(a, b) {
  if (!segmentIntersects(a, b)) {
    return '';
  }

  const ix = isVertical(a) ? a.x1 : b.x1;
  const iy = isVertical(a) ? b.y1 : a.y1;
  return `${ix.toFixed(2)},${iy.toFixed(2)}`;
}

function countCrossingIntersections(candidateSegments, others, candidateEndpointKeySet) {
  let count = 0;

  for (const other of others) {
    for (const a of candidateSegments) {
      for (const b of other.segments) {
        const intersection = getSegmentIntersectionKey(a, b);

        if (intersection && !candidateEndpointKeySet.has(intersection) && !other.endpointKeySet.has(intersection)) {
          count += 1;
        }
      }
    }
  }

  return count;
}

function segmentIntersectsBoundsInterior(segment, bounds) {
  if (!bounds) {
    return false;
  }

  const left = bounds.left + 6;
  const right = bounds.right - 6;
  const top = bounds.top + 6;
  const bottom = bounds.bottom - 6;

  if (left >= right || top >= bottom) {
    return false;
  }

  if (isHorizontal(segment)) {
    return segment.y1 > top &&
      segment.y1 < bottom &&
      overlapRange(segment.x1, segment.x2, left, right) > EDGE_COLLISION_EPSILON;
  }

  if (isVertical(segment)) {
    return segment.x1 > left &&
      segment.x1 < right &&
      overlapRange(segment.y1, segment.y2, top, bottom) > EDGE_COLLISION_EPSILON;
  }

  return false;
}

function countRouteBoundsHits(segments, boundsList) {
  let hits = 0;

  segments.forEach((segment, index) => {
    if (index === 0 || index === segments.length - 1) {
      return;
    }

    boundsList.forEach((bounds) => {
      if (segmentIntersectsBoundsInterior(segment, bounds)) {
        hits += 1;
      }
    });
  });

  return hits;
}

function expandBounds(bounds, margin) {
  if (!bounds) {
    return null;
  }

  return {
    ...bounds,
    left: bounds.left - margin,
    right: bounds.right + margin,
    top: bounds.top - margin,
    bottom: bounds.bottom + margin,
  };
}

function countEndpointBacktracks(points, sourcePosition, targetPosition) {
  if (points.length < 4) {
    return 0;
  }

  const sourceDir = getHandleVector(sourcePosition);
  const targetDir = getHandleVector(targetPosition);
  const sourceGap = points[1];
  const afterSourceGap = points[2];
  const targetGap = points[points.length - 2];
  const beforeTargetGap = points[points.length - 3];
  const sourceMove = {
    x: afterSourceGap.x - sourceGap.x,
    y: afterSourceGap.y - sourceGap.y,
  };
  const targetMove = {
    x: targetGap.x - beforeTargetGap.x,
    y: targetGap.y - beforeTargetGap.y,
  };
  const targetFinalDir = {
    x: -targetDir.x,
    y: -targetDir.y,
  };
  let backtracks = 0;

  if (sourceMove.x * sourceDir.x + sourceMove.y * sourceDir.y < -EDGE_COLLISION_EPSILON) {
    backtracks += 1;
  }

  if (targetMove.x * targetFinalDir.x + targetMove.y * targetFinalDir.y < -EDGE_COLLISION_EPSILON) {
    backtracks += 1;
  }

  return backtracks;
}

function getRouteLength(points) {
  return points.reduce((total, point, index) => {
    if (index === 0) {
      return total;
    }

    return total + getPointDistance(points[index - 1], point);
  }, 0);
}

function getLaneColor(baseHue, hueOffsetStep, index, count) {
  const center = (count - 1) / 2;
  const hue = (baseHue + (index - center) * hueOffsetStep) % 360;
  const saturation = Math.max(25, Math.min(80, CROSSING_COLOR_SATURATION + (index % 2 ? 7 : -7)));
  const lightness = Math.max(20, Math.min(55, CROSSING_COLOR_LIGHTNESS + (index % 3 - 1) * 6));
  return `hsl(${hue}, ${saturation}%, ${lightness}%)`;
}

function getCrossingColors(edgeInfos) {
  const adjacency = new Map();
  const colorById = {};

  edgeInfos.forEach((edge) => {
    adjacency.set(edge.id, new Set());
  });

  for (let i = 0; i < edgeInfos.length; i++) {
    for (let j = i + 1; j < edgeInfos.length; j++) {
      if (!edgesCross(edgeInfos[i], edgeInfos[j])) {
        continue;
      }

      adjacency.get(edgeInfos[i].id).add(edgeInfos[j].id);
      adjacency.get(edgeInfos[j].id).add(edgeInfos[i].id);
    }
  }

  const visited = new Set();

  for (const edge of edgeInfos) {
    if (visited.has(edge.id)) {
      continue;
    }

    const component = [];
    const stack = [edge.id];

    while (stack.length) {
      const current = stack.pop();

      if (visited.has(current)) {
        continue;
      }

      visited.add(current);
      const currentEdge = edgeInfos.find((item) => item.id === current);
      if (currentEdge) {
        component.push(currentEdge);
      }

      adjacency.get(current).forEach((neighbor) => {
        if (!visited.has(neighbor)) {
          stack.push(neighbor);
        }
      });
    }

    if (component.length <= 1) {
      continue;
    }

    const baseOffsetStep = 35 / Math.max(component.length, 1);
    const offsetStep = Math.max(7, Math.min(21, baseOffsetStep * HUE_OFFSET_BOOST));
    component
      .sort((a, b) => a.id.localeCompare(b.id))
      .forEach((item, index) => {
        colorById[item.id] = getLaneColor(CROSSING_COLOR_HUE, offsetStep, index, component.length);
      });
  }

  return colorById;
}

function getTransitionCounts(spec) {
  const outgoing = {};
  const incoming = {};

  spec.transitions.forEach((transition) => {
    const fromId = transition.from === '*' ? anyNodeId : transition.from;
    const toId = transition.to;

    outgoing[fromId] = (outgoing[fromId] || 0) + 1;
    if (toId) {
      incoming[toId] = (incoming[toId] || 0) + 1;
    }
  });

  return { outgoing, incoming };
}

function groupOutgoingTransitions(spec) {
  return spec.transitions.reduce((groups, transition) => {
    const fromId = transition.from === '*' ? anyNodeId : transition.from;
    groups[fromId] ||= [];
    groups[fromId].push(transition);
    return groups;
  }, {});
}

function groupIncomingTransitions(spec) {
  return spec.transitions.reduce((groups, transition) => {
    groups[transition.to] ||= [];
    groups[transition.to].push(transition);
    return groups;
  }, {});
}

function buildHandleStyle(index, total) {
  const count = Math.max(1, total);
  return {
    top: `${((index + 1) / (count + 1)) * 100}%`,
  };
}

function getTransitionHandlePoint(node, transitionId) {
  if (!node) {
    return null;
  }

  const transitions = node.data?.outgoingTransitions || [];
  const transitionIndex = Math.max(0, transitions.findIndex((transition) => transition.id === transitionId));
  const sourceX = node.type === 'state'
    ? node.position.x + STATE_NODE_WIDTH * STATE_SOURCE_X_RATIO
    : node.position.x + getNodeWidthByType(node.type);

  return {
    x: sourceX,
    y: node.position.y + TRANSITION_HANDLE_START_Y + transitionIndex * TRANSITION_HANDLE_STEP_Y,
  };
}

function normalizeSpec(input) {
  const spec = clone(input || defaultSpec);
  spec.task ||= clone(defaultSpec.task);
  spec.contacts ||= clone(defaultSpec.contacts || []);
  spec.states ||= [];
  spec.transitions ||= [];
  spec.ui ||= {};
  spec.ui.statePositions ||= {};
  spec.ui.stateSizes ||= {};
  const contactIds = new Set();
  const ensureContact = (rawId) => {
    const id = normalizeContactId(rawId || '');

    if (!id || contactIds.has(id)) {
      return id;
    }

    contactIds.add(id);
    spec.contacts.push({
      id,
      name: '',
      group: 'external',
      description: '',
      returnValue: '',
      suggestedInterface: suggestContactInterface(id),
    });
    return id;
  };

  spec.contacts = spec.contacts
    .map((contact) => {
      const id = normalizeContactId(contact.id || contact.name || '');

      if (!id || contactIds.has(id)) {
        return null;
      }

      contactIds.add(id);
      return {
        id,
        name: contact.name || '',
        group: contact.group === 'internal' ? 'internal' : 'external',
        description: contact.description || '',
        returnValue: contact.returnValue || '',
        suggestedInterface: contact.suggestedInterface || suggestContactInterface(id),
      };
    })
    .filter(Boolean);

  spec.states.forEach((state) => {
    (state.requiredData || []).forEach(ensureContact);
  });

  spec.transitions.forEach((transition) => {
    const legacyContacts = (transition.requiredData || []).map(ensureContact).filter(Boolean);
    const requiredContacts = Array.isArray(transition.requiredContacts)
      ? transition.requiredContacts.map(ensureContact).filter(Boolean)
      : legacyContacts;
    transition.requiredContacts = [...new Set(requiredContacts)];
    delete transition.requiredData;
  });
  const savedNodeScale = Number(spec.ui.nodeScale || 1);

  if (savedNodeScale !== NODE_SCALE) {
    const positionScale = NODE_SCALE / savedNodeScale;
    Object.entries(spec.ui.statePositions).forEach(([id, position]) => {
      spec.ui.statePositions[id] = {
        x: position.x * positionScale,
        y: position.y * positionScale,
      };
    });
    spec.ui.nodeScale = NODE_SCALE;
  }

  if (spec.ui.nodeLayoutVersion !== NODE_LAYOUT_VERSION) {
    Object.entries(spec.ui.statePositions).forEach(([id, position]) => {
      spec.ui.statePositions[id] = {
        x: position.x * 1.3,
        y: position.y,
      };
    });
    spec.ui.nodeLayoutVersion = NODE_LAYOUT_VERSION;
  }

  spec.states.forEach((state, index) => {
    spec.ui.statePositions[state.id] ||= {
      x: 52 * NODE_SCALE + (index % 3) * 728 * NODE_SCALE,
      y: 52 * NODE_SCALE + Math.floor(index / 3) * 320 * NODE_SCALE,
    };
    spec.ui.stateSizes[state.id] ||= { height: NODE_PORT_HEIGHT };
    spec.ui.stateSizes[state.id].height = getStateNodeHeight(spec, state.id);
  });

  if (spec.transitions.some((transition) => transition.from === '*')) {
    spec.ui.statePositions[anyNodeId] ||= { x: -286 * NODE_SCALE, y: 370 * NODE_SCALE };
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

function deriveTransitionPriorities(spec) {
  const next = clone(spec);
  const groups = groupOutgoingTransitions(next);

  Object.values(groups).forEach((transitions) => {
    transitions.forEach((transition, index) => {
      transition.priority = transition.from === '*' && transition.to === 'dead'
        ? 9999
        : (transitions.length - index) * 10;
    });
  });

  return next;
}

function getUnconnectedTransitions(spec) {
  return spec.transitions.filter((transition) => !transition.to);
}

function buildIncompleteOutput(spec, unconnectedTransitions) {
  const lines = unconnectedTransitions.map((transition) => {
    const from = transition.from === '*' ? 'Any State' : transition.from;
    return `- ${transition.id}: from ${from}, condition: ${transition.condition || '未填写'}`;
  }).join('\n');

  return `# 规格未完成

以下转换还没有拖线连接到目标状态，因此暂不生成可交付 Prompt/JSON。

${lines}

请从这些转换标签右侧拖线到目标状态卡片最右侧的 TO 接入区。`;
}

function compactOutput(value) {
  if (Array.isArray(value)) {
    return value
      .map(compactOutput)
      .filter((item) => item !== '' && item !== null && item !== undefined)
      .filter((item) => !(Array.isArray(item) && item.length === 0))
      .filter((item) => !(item && typeof item === 'object' && !Array.isArray(item) && Object.keys(item).length === 0));
  }

  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .map(([key, item]) => [key, compactOutput(item)])
        .filter(([, item]) => item !== '' && item !== null && item !== undefined)
        .filter(([, item]) => !(Array.isArray(item) && item.length === 0))
        .filter(([, item]) => !(item && typeof item === 'object' && !Array.isArray(item) && Object.keys(item).length === 0)),
    );
  }

  return typeof value === 'string' ? value.trim() : value;
}

function buildProjectDocument(spec) {
  return {
    ...deriveTransitionPriorities({ ...spec, states: dedupeStatesById(spec.states || []) }),
    documentType: projectDocumentType,
    schemaVersion: spec.schemaVersion || '1.0.0',
  };
}

function buildAiSpec(spec) {
  const project = buildProjectDocument(spec);
  const stateIds = new Set((project.states || []).map((state) => state.id).filter(Boolean));
  const transitions = (project.transitions || [])
    .filter((transition) => transition.from && transition.to)
    .filter((transition) => transition.from === '*' || stateIds.has(transition.from))
    .filter((transition) => stateIds.has(transition.to))
    .map((transition) => compactOutput({
      id: transition.id,
      from: transition.from,
      to: transition.to,
      condition: transition.condition,
      requiredContacts: transition.requiredContacts || transition.requiredData || [],
      priority: transition.from === '*' && transition.to === 'dead' ? 9999 : transition.priority,
      codexNotes: transition.codexNotes,
    }));
  const codegen = buildCodegenContract(project, transitions);

  return compactOutput({
    schemaVersion: '1.0.0',
    documentType: 'unity-ai-codex-spec',
    task: project.task,
    contacts: project.contacts || [],
    states: (project.states || []).map((state) => compactOutput({
      id: state.id,
      name: state.name,
      purpose: state.purpose,
      behavior: state.behavior || [],
      codexNotes: state.codexNotes,
    })),
    transitions,
    codegen,
  });
}

function buildPrompt(spec) {
  const outputSpec = buildAiSpec(spec);
  const codegen = outputSpec.codegen || buildCodegenContract(outputSpec, outputSpec.transitions || []);
  const { stateMethods, transitionMethods } = formatMethodList(codegen);
  const userFileList = formatUserFileList(codegen);
  const externalContacts = (outputSpec.contacts || []).filter((contact) => contact.group !== 'internal');
  const internalContacts = (outputSpec.contacts || []).filter((contact) => contact.group === 'internal');
  const formatContacts = (contacts) => contacts.length
    ? contacts.map((contact) => `- \`${contact.id}\`${contact.name ? ` (${contact.name})` : ''}${contact.suggestedInterface ? ` / ${contact.suggestedInterface}` : ''}
  Description: ${contact.description || '未填写'}
  Return: ${contact.returnValue || '未填写'}`).join('\n')
    : '- 无';
  const contactSections = `### External Contacts

${formatContacts(externalContacts)}

### Internal Contacts

${formatContacts(internalContacts)}`;
  const stateSections = outputSpec.states.map((state) => {
    const transitions = outputSpec.transitions.filter((transition) => transition.from === state.id || transition.from === '*');
    const transitionText = transitions.length
      ? transitions.map((transition) => `- To ${transition.to || '未连接'}: ${transition.condition} (priority: ${transition.priority}; contacts: ${(transition.requiredContacts || []).join(', ') || 'none'})`).join('\n')
      : '- 无';
    const stateTitle = state.name?.trim() ? `\`${state.id}\` - ${state.name.trim()}` : `\`${state.id}\``;

    return `### ${stateTitle}

Responsibility:
${state.purpose || '未填写'}

Execution:
${listText(state.behavior)}

Transitions:
${transitionText}

Codex Notes:
${state.codexNotes || '无'}`;
  }).join('\n\n');

  const transitionSections = (outputSpec.transitions || [])
    .map((transition) => `- \`${transition.id}\`: ${transition.from} -> ${transition.to || '未连接'}; condition: ${transition.condition}; contacts: ${(transition.requiredContacts || []).join(', ') || 'none'}; priority: ${transition.priority}${transition.codexNotes ? `; note: ${transition.codexNotes}` : ''}`)
    .join('\n');

  return `# Unity AI State Machine Specification

## Target

- Task: ${spec.task.title}
- Target object: ${spec.task.targetObject}
- Target module: ${spec.task.targetModule}

## Goal

${spec.task.goal}

## Output Architecture

Generate a direct two-layer Unity C# state machine.

Generated layer:
- File: \`${codegen.generatedFile}\`
- Class: \`${codegen.namespace}.${codegen.className}\`
- This file owns state registration, the active state, state elapsed time, Tick flow, transition priority, global transitions, and state changes.
- This file is safe to overwrite from the graph.

User implementation layer:
- Directory: \`${codegen.userDirectory}\`
- File pattern: \`${codegen.userFilePattern}\`
- Same partial class in every user file: \`${codegen.className}\`
- One state card maps to one user partial \`.cs\` file.
- Each state file owns that state's Enter/Tick/Exit methods and outgoing transition predicates.
- Any State / global transition predicates belong in the \`AnyState\` user partial file.
- If a user file already exists, preserve existing method bodies and only add missing methods.

Do not generate a separate \`StateMachineRunner\`, \`IStateMachineDefinitionProvider\`, \`IAiAction\`, or \`IAiCondition\` layer for this export unless the target Unity project already requires that pattern.
Default to the direct Spider-style partial \`MonoBehaviour\` implementation.

Generated context exposed to user methods:
- \`CurrentStateId\`
- \`StateElapsedSeconds\`
- \`Owner\` / current GameObject reference if available

Required user partial files:

${userFileList}

Required user state methods:

${stateMethods}

Required user transition methods:

${transitionMethods}

${buildSpiderStyleContract(codegen)}

## Required Project Scan

${listText(spec.task.projectScanHints)}

## Contacts

Contacts are read-only touch points used by transition conditions. They should read BioData, components, sensors, or other external context without owning that data directly.

${contactSections}

## States

${stateSections}

## Transition Index

${transitionSections}

## Implementation Requirements

${listText(spec.task.implementationRequirements)}

## Execution Instructions For Codex

- First audit the graph before code generation. Each state should be an atomic executable step or a small continuous progression.
- If a state contains hidden loops, waiting-until logic, implicit enter/exit phases, or transition conditions inside its execution text, report the issue and ask the user to split it into explicit states/transitions before writing code.
- Before editing, inspect the existing Unity project structure and report planned file changes.
- Prefer existing project conventions and movement/targeting services over new abstractions.
- Generate the overwriteable flow-control partial in \`${codegen.generatedFile}\`.
- Create or update the user partial files listed in \`codegen.userFiles\` without overwriting existing user method bodies.
- Keep each state card's behavior and outgoing transition predicates in that state's user partial file.
- Keep Any State / global transition predicates in the \`AnyState\` user partial file.
- The generated layer should call user methods directly; users only implement state methods and transition bool methods.
- Keep state behavior readable and isolated.
- Do not make broad unrelated refactors.
- If the project already has an AI/state machine framework, adapt this specification to it.
- Ignore the \`ui\` section in JSON. It only stores WebUI card positions.

## Machine Readable JSON

\`\`\`json
${JSON.stringify(outputSpec, null, 2)}
\`\`\`
`;
}

async function requestApi(path, options = {}) {
  const response = await fetch(`${apiBaseUrl}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(detail || `${response.status} ${response.statusText}`);
  }

  return response.json();
}

function useBufferedInputValue(value, onChange) {
  const externalValue = value ?? '';
  const [draft, setDraft] = useState(externalValue);
  const focusedRef = useRef(false);
  const composingRef = useRef(false);
  const externalValueRef = useRef(externalValue);
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    externalValueRef.current = externalValue;
    if (!focusedRef.current && !composingRef.current) {
      setDraft(externalValue);
    }
  }, [externalValue]);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const commit = useCallback((nextValue) => {
    const finalValue = nextValue ?? draft;

    if (finalValue !== externalValueRef.current) {
      onChangeRef.current(finalValue);
    }
  }, [draft]);

  const props = {
    value: draft,
    onFocus: () => {
      focusedRef.current = true;
    },
    onChange: (event) => {
      setDraft(event.target.value);
    },
    onCompositionStart: () => {
      composingRef.current = true;
    },
    onCompositionEnd: (event) => {
      composingRef.current = false;
      setDraft(event.currentTarget.value);
    },
    onBlur: (event) => {
      focusedRef.current = false;
      composingRef.current = false;
      setDraft(event.currentTarget.value);
      commit(event.currentTarget.value);
    },
    onKeyDown: (event) => {
      if (event.key === 'Enter' && event.currentTarget.tagName !== 'TEXTAREA' && !composingRef.current) {
        event.preventDefault();
        event.stopPropagation();
        commit(event.currentTarget.value);
      }
    },
  };

  return props;
}

function NodeField({ label, value, onChange, textarea = false, rows = 2 }) {
  const props = useBufferedInputValue(value, onChange);

  return (
    <label className="node-field nodrag">
      <span>{label}</span>
      {textarea ? <textarea rows={rows} {...props} /> : <input {...props} />}
    </label>
  );
}

function NodeFieldImmediate({ label, value, onChange, textarea = false, rows = 2 }) {
  const props = {
    value: value ?? '',
    onChange: (event) => onChange(event.target.value),
  };

  return (
    <label className="node-field nodrag">
      <span>{label}</span>
      {textarea ? <textarea rows={rows} {...props} /> : <input {...props} />}
    </label>
  );
}

function ContactMultiSelect({ contacts, selected, onChange }) {
  const selectedSet = new Set(selected || []);
  const externalContacts = contacts.filter((contact) => contact.group !== 'internal');
  const internalContacts = contacts.filter((contact) => contact.group === 'internal');
  const toggleContact = (contactId) => {
    const next = new Set(selectedSet);

    if (next.has(contactId)) {
      next.delete(contactId);
    } else {
      next.add(contactId);
    }

    onChange([...next]);
  };

  const renderGroup = (title, list) => {
    if (!list.length) {
      return null;
    }

    return (
      <section className="contact-group">
        <strong className="contact-group-title">{title}</strong>
        {list.map((contact) => (
          <label key={contact.id} className="contact-option">
            <input
              type="checkbox"
              checked={selectedSet.has(contact.id)}
              onChange={() => toggleContact(contact.id)}
            />
            <strong>{contact.id}</strong>
            {contact.name && <em>{contact.name}</em>}
          </label>
        ))}
      </section>
    );
  };

  return (
    <div className="contact-picker nodrag">
      <span>触点 Contacts</span>
      {contacts.length ? (
        <>
          {renderGroup('外部触点', externalContacts)}
          {renderGroup('内部触点', internalContacts)}
        </>
      ) : <p className="empty mini">先在右侧触点面板添加触点。</p>}
    </div>
  );
}

function TransitionTag({ transition, stateOptions, contacts, onUpdate, onDelete, onDragStateChange }) {
  const [expanded, setExpanded] = useState(false);
  const [dragging, setDragging] = useState(false);
  const tagRef = useRef(null);
  const dragPreviewRef = useRef(null);
  const targetState = stateOptions.find((state) => state.id === transition.to);
  const targetLabel = transition.to
    ? targetState?.name?.trim() ? `${transition.to} · ${targetState.name.trim()}` : transition.to
    : '未连接 TO';
  const clearDragPreview = useCallback(() => {
    if (dragPreviewRef.current) {
      dragPreviewRef.current.remove();
      dragPreviewRef.current = null;
    }
  }, []);
  const handleDragStart = useCallback((event) => {
    event.stopPropagation();
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('application/x-transition-id', transition.id);
    event.dataTransfer.setData('text/plain', transition.id);
    setDragging(true);
    onDragStateChange?.(transition.id, true);
    clearDragPreview();

    if (tagRef.current) {
      const rect = tagRef.current.getBoundingClientRect();
      const rawWidth = tagRef.current.offsetWidth || rect.width;
      const rawHeight = tagRef.current.offsetHeight || rect.height;
      const scale = rawWidth ? rect.width / rawWidth : 1;
      const preview = tagRef.current.cloneNode(true);
      const wrapper = document.createElement('div');

      preview.classList.remove('dragging');
      wrapper.className = 'transition-drag-preview';
      wrapper.style.width = `${rect.width}px`;
      wrapper.style.height = `${rect.height}px`;
      preview.style.width = `${rawWidth}px`;
      preview.style.height = `${rawHeight}px`;
      preview.style.transform = `scale(${scale})`;
      preview.style.transformOrigin = 'top left';
      wrapper.appendChild(preview);
      document.body.appendChild(wrapper);
      dragPreviewRef.current = wrapper;
      event.dataTransfer.setDragImage(
        wrapper,
        Math.max(0, event.clientX - rect.left),
        Math.max(0, event.clientY - rect.top),
      );
    }
  }, [clearDragPreview, transition.id]);
  const handleDragEnd = useCallback(() => {
    setDragging(false);
    onDragStateChange?.(transition.id, false);
    clearDragPreview();
  }, [clearDragPreview, onDragStateChange, transition.id]);

  return (
    <article
      ref={tagRef}
      className={`transition-tag ${expanded ? 'expanded' : ''} ${dragging ? 'dragging' : ''}`}
      data-transition-id={transition.id}
    >
      <Handle
        id={`out-${transition.id}`}
        className="flow-handle out transition-port"
        type="source"
        position={Position.Right}
      />
      <div className="transition-tag-summary nodrag">
        <button
          className="drag-grip"
          type="button"
          draggable
          title="拖动排序"
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <GripVertical size={15} />
        </button>
        <button className="node-toggle" type="button" onClick={() => setExpanded((value) => !value)} title={expanded ? '收起转换编辑' : '展开转换编辑'}>
          {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </button>
        <div className="transition-tag-text">
          <strong>→ {targetLabel}</strong>
          <span>{transition.condition || '未填写触发条件'}</span>
        </div>
        <button className="tag-delete" type="button" title="删除转换" onClick={() => onDelete?.(transition.id)}>
          <Trash2 size={13} />
        </button>
      </div>
      {expanded && (
        <div className="transition-editor nodrag">
          <NodeField label="触发条件" textarea rows={3} value={transition.condition} onChange={(value) => onUpdate?.(transition.id, { condition: value })} />
          <ContactMultiSelect contacts={contacts || []} selected={transition.requiredContacts || []} onChange={(value) => onUpdate?.(transition.id, { requiredContacts: value })} />
          <NodeField label="Codex Notes" textarea rows={2} value={transition.codexNotes || ''} onChange={(value) => onUpdate?.(transition.id, { codexNotes: value })} />
        </div>
      )}
    </article>
  );
}

function TransitionDropSlot() {
  return <div className="transition-drop-slot" />;
}

function TransitionList({ ownerId, transitions, stateOptions, contacts, onUpdate, onDelete, onMove, className = '' }) {
  const [draggingId, setDraggingId] = useState('');
  const [dropIndex, setDropIndex] = useState(null);
  const sortableTransitions = transitions.filter((transition) => transition.id !== draggingId);
  let sortableCursor = 0;

  const handleDragStateChange = useCallback((transitionId, isDragging) => {
    setDraggingId(isDragging ? transitionId : '');
    if (!isDragging) {
      setDropIndex(null);
    }
  }, []);

  const handleDragOver = useCallback((event) => {
    const hasTransitionDrag = Array.from(event.dataTransfer.types).includes('application/x-transition-id');

    if (!hasTransitionDrag) {
      return;
    }

    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    const items = Array.from(event.currentTarget.querySelectorAll('.transition-tag:not(.dragging)'));
    const nextIndex = items.findIndex((item) => {
      const rect = item.getBoundingClientRect();
      return event.clientY < rect.top + rect.height / 2;
    });

    setDropIndex(nextIndex < 0 ? items.length : nextIndex);
  }, []);

  const handleDragLeave = useCallback((event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) {
      setDropIndex(null);
    }
  }, []);

  const handleDrop = useCallback((event) => {
    const draggedId = event.dataTransfer.getData('application/x-transition-id');

    if (!draggedId) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    const insertIndex = dropIndex ?? sortableTransitions.length;

    if (!sortableTransitions.length) {
      onMove?.(draggedId, ownerId, null, 'after');
      setDropIndex(null);
      setDraggingId('');
      return;
    }

    if (insertIndex <= 0) {
      onMove?.(draggedId, ownerId, sortableTransitions[0].id, 'before');
    } else if (insertIndex >= sortableTransitions.length) {
      onMove?.(draggedId, ownerId, sortableTransitions[sortableTransitions.length - 1].id, 'after');
    } else {
      onMove?.(draggedId, ownerId, sortableTransitions[insertIndex].id, 'before');
    }

    setDropIndex(null);
    setDraggingId('');
  }, [dropIndex, onMove, ownerId, sortableTransitions]);

  return (
    <div className={`transition-list ${className} ${dropIndex !== null ? 'drop-active' : ''}`} onDragOver={handleDragOver} onDragLeave={handleDragLeave} onDrop={handleDrop}>
      {transitions.length ? transitions.map((transition) => {
        const currentSortableIndex = transition.id === draggingId ? null : sortableCursor++;

        return (
          <React.Fragment key={transition.id}>
            {currentSortableIndex !== null && dropIndex === currentSortableIndex && <TransitionDropSlot />}
            <TransitionTag
              transition={transition}
              stateOptions={stateOptions}
              contacts={contacts || []}
              onUpdate={onUpdate}
              onDelete={onDelete}
              onDragStateChange={handleDragStateChange}
            />
          </React.Fragment>
        );
      }) : <p className="empty mini">暂无转换</p>}
      {transitions.length > 0 && dropIndex === sortableTransitions.length && <TransitionDropSlot />}
    </div>
  );
}

function StateNode({ data, selected }) {
  const [expanded, setExpanded] = useState(false);
  const [draftHeight, setDraftHeight] = useState(null);
  const state = data.state;
  const stateNote = state.name?.trim();
  const inPortCount = Math.max(1, data.ports?.incoming || 0);
  const outgoingTransitions = data.outgoingTransitions || [];
  const selectedWheelClass = selected ? ' nowheel' : '';
  const savedHeight = Number(data.size?.height) || NODE_PORT_HEIGHT;
  const renderedHeight = draftHeight || savedHeight;
  const handleResizePointerDown = useCallback((event) => {
    event.preventDefault();
    event.stopPropagation();

    const startY = event.clientY;
    const startHeight = renderedHeight;
    const zoom = Math.max(0.03, Number(data.getZoom?.()) || 1);
    let nextHeight = startHeight;

    const handlePointerMove = (moveEvent) => {
      nextHeight = Math.max(STATE_NODE_MIN_HEIGHT, Math.round(startHeight + (moveEvent.clientY - startY) / zoom));
      setDraftHeight(nextHeight);
    };

    const handlePointerUp = () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      data.onResizeState?.(state.id, { height: nextHeight });
      setDraftHeight(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
  }, [data, renderedHeight, state.id]);

  return (
    <div className={`state-node ${selected ? 'selected' : ''}`} style={{ height: renderedHeight }}>
      <section className="target-rail">
        <span>TO</span>
        <Handle
          id="in-drop"
          className="target-drop-zone"
          type="target"
          position={Position.Left}
        />
        {Array.from({ length: inPortCount }).map((_, index) => (
          <Handle
            key={`in-${index}`}
            id={`in-${index}`}
            className="flow-handle in target-port"
            type="target"
            position={Position.Left}
            style={buildHandleStyle(index, inPortCount)}
          />
        ))}
      </section>

      <section className={`state-main${selectedWheelClass}`}>
        <header className="state-header">
          <div className={stateNote ? '' : 'id-only'}>
            <span>{state.id}</span>
            {stateNote && <strong>{stateNote}</strong>}
          </div>
          <button className="node-toggle nodrag" type="button" onClick={() => setExpanded((value) => !value)} title={expanded ? '收起状态编辑' : '展开状态编辑'}>
            {expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
          </button>
        </header>
        <p>{state.purpose}</p>
        <dl>
          <dt>执行内容</dt>
          <dd>{state.behavior?.[0] || '未填写'}</dd>
        </dl>
        {expanded && (
          <div className="state-editor nodrag">
            <NodeField label="ID（英文）" value={state.id} onChange={(value) => {
              const nextId = normalizeStateId(value);
              if (nextId) {
                data.onUpdateState?.(state.id, { id: nextId });
              }
            }} />
            <NodeField label="ID备注" value={state.name || ''} onChange={(value) => data.onUpdateState?.(state.id, { name: value })} />
            <NodeField label="状态职责 / 简介" textarea rows={3} value={state.purpose} onChange={(value) => data.onUpdateState?.(state.id, { purpose: value })} />
            <NodeField label="状态执行内容" textarea rows={5} value={(state.behavior || []).join('\n')} onChange={(value) => data.onUpdateState?.(state.id, { behavior: splitLines(value) })} />
            <NodeField label="Codex Notes" textarea rows={3} value={state.codexNotes} onChange={(value) => data.onUpdateState?.(state.id, { codexNotes: value })} />
          </div>
        )}
      </section>

      <section className={`transition-rail nodrag${selectedWheelClass}`}>
        <div className="rail-header">
          <span>转换出去</span>
          <button type="button" title="添加转换" onClick={() => data.onCreateTransition?.(state.id)}>
            <Plus size={13} />
          </button>
        </div>
        <TransitionList
          ownerId={state.id}
          transitions={outgoingTransitions}
          stateOptions={data.stateOptions || []}
          contacts={data.contacts || []}
          onUpdate={data.onUpdateTransition}
          onDelete={data.onDeleteTransition}
          onMove={data.onMoveTransition}
        />
      </section>

      <button
        className="node-resize-handle nodrag"
        type="button"
        title="拖动调整卡片高度"
        aria-label="拖动调整卡片高度"
        onPointerDown={handleResizePointerDown}
      />
    </div>
  );
}

function AnyNode({ selected, data }) {
  const outgoingTransitions = data?.outgoingTransitions || [];
  const selectedWheelClass = selected ? ' nowheel' : '';

  return (
    <div className={`any-node ${selected ? 'selected' : ''}`}>
      <div className="any-copy">
        <span>GLOBAL</span>
        <strong>Any State</strong>
        <p>全局转换源</p>
      </div>
      <TransitionList
        ownerId={anyNodeId}
        className={`global-list nodrag${selectedWheelClass}`}
        transitions={outgoingTransitions}
        stateOptions={data.stateOptions || []}
        contacts={data.contacts || []}
        onUpdate={data.onUpdateTransition}
        onDelete={data.onDeleteTransition}
        onMove={data.onMoveTransition}
      />
    </div>
  );
}

function alignRoutePointsToActualEndpoints(points, sourcePoint, targetPoint, sourcePosition, targetPosition) {
  if (!points?.length) {
    return [sourcePoint, targetPoint];
  }

  const sourceDir = getHandleVector(sourcePosition);
  const targetDir = getHandleVector(targetPosition);
  const aligned = points.map((point) => ({ ...point }));
  const lastIndex = aligned.length - 1;

  aligned[0] = sourcePoint;
  aligned[lastIndex] = targetPoint;

  if (aligned.length > 2) {
    const oldSourceGap = points[1];
    const oldAfterSourceGap = points[2];
    const oldSourceDistance = Math.max(
      EDGE_OFFSET,
      Math.abs((oldSourceGap.x - points[0].x) * sourceDir.x + (oldSourceGap.y - points[0].y) * sourceDir.y),
    );
    aligned[1] = {
      x: sourcePoint.x + sourceDir.x * oldSourceDistance,
      y: sourcePoint.y + sourceDir.y * oldSourceDistance,
    };

    if (Math.abs(oldSourceGap.x - oldAfterSourceGap.x) < EDGE_COLLISION_EPSILON) {
      aligned[2] = { ...aligned[2], x: aligned[1].x };
    } else {
      aligned[2] = { ...aligned[2], y: aligned[1].y };
    }
  }

  if (aligned.length > 3) {
    const oldTargetGap = points[lastIndex - 1];
    const oldBeforeTargetGap = points[lastIndex - 2];
    const oldTargetDistance = Math.max(
      EDGE_OFFSET,
      Math.abs((oldTargetGap.x - points[lastIndex].x) * targetDir.x + (oldTargetGap.y - points[lastIndex].y) * targetDir.y),
    );
    aligned[lastIndex - 1] = {
      x: targetPoint.x + targetDir.x * oldTargetDistance,
      y: targetPoint.y + targetDir.y * oldTargetDistance,
    };

    if (Math.abs(oldTargetGap.x - oldBeforeTargetGap.x) < EDGE_COLLISION_EPSILON) {
      aligned[lastIndex - 2] = { ...aligned[lastIndex - 2], x: aligned[lastIndex - 1].x };
    } else {
      aligned[lastIndex - 2] = { ...aligned[lastIndex - 2], y: aligned[lastIndex - 1].y };
    }
  }

  return dedupePoints(aligned);
}

function AvoidanceEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition = Position.Right,
  targetPosition = Position.Left,
  label,
  labelStyle,
  labelShowBg,
  labelBgStyle,
  labelBgPadding,
  labelBgBorderRadius,
  markerEnd,
  markerStart,
  markerEndId,
  markerStartId,
  style,
  data,
  pathOptions,
  interactionWidth,
}) {
  const fallbackPoints = buildRoutePoints(
    { x: sourceX, y: sourceY },
    { x: targetX, y: targetY },
    sourcePosition,
    targetPosition,
    pathOptions?.centerX,
    pathOptions?.centerY,
  );
  const routePoints = data?.routePoints?.length
    ? alignRoutePointsToActualEndpoints(
      data.routePoints,
      { x: sourceX, y: sourceY },
      { x: targetX, y: targetY },
      sourcePosition,
      targetPosition,
    )
    : fallbackPoints;
  const labelPoint = getRouteLabelPoint(routePoints);
  const path = roundedOrthogonalPath(routePoints, EDGE_BORDER_RADIUS);
  const color = data?.color || style?.stroke || 'var(--accent)';

  return (
    <BaseEdge
      id={id}
      path={path}
      labelX={labelPoint.x}
      labelY={labelPoint.y}
      label={label}
      labelStyle={{
        fill: color,
        fontWeight: data?.isCrossing ? 700 : 500,
        ...labelStyle,
      }}
      labelShowBg={labelShowBg}
      labelBgStyle={{
        fill: data?.isCrossing ? 'rgba(244, 250, 247, 0.96)' : 'rgba(255, 255, 255, 0.9)',
        stroke: color,
        strokeWidth: data?.isCrossing ? 1 : 0,
        ...labelBgStyle,
      }}
      labelBgPadding={labelBgPadding}
      labelBgBorderRadius={labelBgBorderRadius}
      style={{
        ...style,
        stroke: color,
        strokeWidth: data?.isCrossing ? 3.8 : 3.2,
      }}
      markerEnd={markerEnd}
      markerStart={markerStart}
      markerEndId={markerEndId}
      markerStartId={markerStartId}
      interactionWidth={interactionWidth}
    />
  );
}

const nodeTypes = {
  state: StateNode,
  any: AnyNode,
};

const edgeTypes = {
  avoid: AvoidanceEdge,
};

function specToNodes(spec, handlers = {}) {
  const renderStates = dedupeStatesById(spec.states || []);
  const { outgoing, incoming } = getTransitionCounts(spec);
  const outgoingGroups = groupOutgoingTransitions(spec);
  const stateOptions = renderStates.map((state) => ({ id: state.id, name: state.name }));

  const nodes = renderStates.map((state) => ({
    id: state.id,
    type: 'state',
    position: spec.ui.statePositions[state.id] || { x: 0, y: 0 },
    data: {
      state,
      stateOptions,
      contacts: spec.contacts || [],
      size: {
        height: getStateNodeHeight(spec, state.id),
      },
      outgoingTransitions: outgoingGroups[state.id] || [],
      ports: {
        incoming: incoming[state.id] || 0,
        outgoing: outgoing[state.id] || 0,
      },
      ...handlers,
    },
  }));

  if (spec.transitions.some((transition) => transition.from === '*')) {
    nodes.push({
      id: anyNodeId,
      type: 'any',
      position: spec.ui.statePositions[anyNodeId] || { x: -220 * NODE_SCALE, y: 370 * NODE_SCALE },
      data: {
        stateOptions,
        contacts: spec.contacts || [],
        outgoingTransitions: outgoingGroups[anyNodeId] || [],
        ports: {
          outgoing: outgoing[anyNodeId] || 0,
        },
        ...handlers,
      },
    });
  }

  return nodes;
}

function specToEdges(spec, nodes = [], options = {}) {
  const { outgoing, incoming } = getTransitionCounts(spec);
  const nodeFallbacks = specToNodes(spec);
  const nodeMap = new Map();

  [...nodeFallbacks, ...nodes].forEach((node) => {
    nodeMap.set(node.id, node);
  });

  const blockerBounds = [...nodeMap.values()]
    .map((node) => expandBounds(getNodeBounds(node), EDGE_CARD_AVOIDANCE_MARGIN))
    .filter(Boolean);
  const activeNodeSet = new Set(options.activeNodeIds || []);
  const connectedTransitions = spec.transitions.filter((transition) => transition.to);
  const visibleTransitions = activeNodeSet.size
    ? connectedTransitions.filter((transition) => {
      const source = transition.from === '*' ? anyNodeId : transition.from;
      return activeNodeSet.has(source) || activeNodeSet.has(transition.to);
    })
    : connectedTransitions;
  const outgoingGroups = groupOutgoingTransitions(spec);
  const incomingGroups = groupIncomingTransitions({ ...spec, transitions: connectedTransitions });
  const sourceOrderByTransition = new Map();
  const targetOrderByTransition = new Map();

  Object.entries(outgoingGroups).forEach(([, transitions]) => {
    transitions.forEach((transition, index) => {
      sourceOrderByTransition.set(transition.id, {
        index,
        count: transitions.length,
      });
    });
  });

  Object.entries(incomingGroups).forEach(([, transitions]) => {
    transitions.forEach((transition, index) => {
      targetOrderByTransition.set(transition.id, {
        index,
        count: transitions.length,
      });
    });
  });

  const candidates = visibleTransitions.map((transition) => {
    const source = transition.from === '*' ? anyNodeId : transition.from;
    const target = transition.to;
    const targetOrder = targetOrderByTransition.get(transition.id) || { index: 0, count: 1 };
    const sourceOrder = sourceOrderByTransition.get(transition.id) || { index: 0, count: 1 };

    const sourceNode = nodeMap.get(source);
    const targetNode = nodeMap.get(target);
    const sourceBounds = getNodeBounds(sourceNode);
    const targetBounds = getNodeBounds(targetNode);

    const sourcePoint = getTransitionHandlePoint(sourceNode, transition.id);
    const targetPoint = getHandlePoint(targetNode, false, targetOrder.index, targetNode?.data?.ports?.incoming || incoming[target] || 1);

    if (!sourcePoint || !targetPoint) {
      return null;
    }

    const sourcePosition = getHandleDirection(true);
    const targetPosition = getHandleDirection(false);
    const dominantAxis = getDominantAxis(sourcePoint, targetPoint, sourcePosition, targetPosition);

    return {
      id: transition.id,
      source,
      target,
      sourceHandle: `out-${transition.id}`,
      targetHandle: `in-${targetOrder.index}`,
      label: '',
      data: { transition },
      animated: transition.from === '*',
      className: transition.from === '*' ? 'global-edge' : '',
      type: 'avoid',
      labelShowBg: true,
      markerEnd: {
        type: MarkerType.ArrowClosed,
        width: 18,
        height: 18,
      },
      pathOptions: {
        borderRadius: EDGE_BORDER_RADIUS,
        offset: EDGE_OFFSET,
        stepPosition: 0.5,
      },
      sourcePoint,
      targetPoint,
      sourceBounds,
      targetBounds,
      blockerBounds,
      sourceLaneOffset: (sourceOrder.index + 1) * EDGE_LANE_DISTANCE,
      targetLaneOffset: (targetOrder.index + 1) * EDGE_LANE_DISTANCE,
      sourcePosition,
      targetPosition,
      dominantAxis,
      geometryLength: Math.abs(targetPoint.x - sourcePoint.x) + Math.abs(targetPoint.y - sourcePoint.y),
    };
  }).filter(Boolean);

  const sorted = [...candidates].sort((a, b) => b.geometryLength - a.geometryLength);
  const resolved = [];

  for (const candidate of sorted) {
    const sourceDir = getHandleVector(candidate.sourcePosition);
    const targetDir = getHandleVector(candidate.targetPosition);
    const sourceGapped = {
      x: candidate.sourcePoint.x + sourceDir.x * EDGE_OFFSET,
      y: candidate.sourcePoint.y + sourceDir.y * EDGE_OFFSET,
    };
    const targetGapped = {
      x: candidate.targetPoint.x + targetDir.x * EDGE_OFFSET,
      y: candidate.targetPoint.y + targetDir.y * EDGE_OFFSET,
    };
    const baseCenterX = (sourceGapped.x + targetGapped.x) / 2;
    const baseCenterY = (sourceGapped.y + targetGapped.y) / 2;

    const laneCandidates = [0];
    for (let i = 1; i <= EDGE_MAX_LANES; i += 1) {
      laneCandidates.push(i);
      laneCandidates.push(-i);
    }

    let bestLane = 0;
    let chosenSegments = [];
    let chosenPoints = [];
    let chosenCenterX = baseCenterX;
    let chosenCenterY = baseCenterY;
    let chosenRouteShape = 'center';
    let bestScore = Infinity;
    const routeShapes = ['strict', 'corridorY', 'center'];

    for (const lane of laneCandidates) {
      const centerX = baseCenterX + lane * EDGE_LANE_DISTANCE;
      const centerY = baseCenterY + lane * EDGE_LANE_DISTANCE;

      for (const routeShape of routeShapes) {
        const points = buildRoutePoints(
          candidate.sourcePoint,
          candidate.targetPoint,
          candidate.sourcePosition,
          candidate.targetPosition,
          centerX,
          centerY,
          {
            sourceBounds: candidate.sourceBounds,
            targetBounds: candidate.targetBounds,
            blockerBounds: candidate.blockerBounds,
            sourceLaneOffset: candidate.sourceLaneOffset,
            targetLaneOffset: candidate.targetLaneOffset,
            lane,
            routeShape,
          },
        );
        const dedupedPoints = dedupePoints(points);
        const segments = toSegments(dedupedPoints);

        if (!segments.length) {
          continue;
        }

        const endpointKeySet = new Set([
          `${dedupedPoints[0].x.toFixed(2)},${dedupedPoints[0].y.toFixed(2)}`,
          `${dedupedPoints[dedupedPoints.length - 1].x.toFixed(2)},${dedupedPoints[dedupedPoints.length - 1].y.toFixed(2)}`,
        ]);
        const endpointBacktracks = countEndpointBacktracks(dedupedPoints, candidate.sourcePosition, candidate.targetPosition);
        const boundsHits = countRouteBoundsHits(segments, candidate.blockerBounds);
        const parallelOverlaps = countParallelOverlaps(segments, resolved);
        const crossingIntersections = countCrossingIntersections(segments, resolved, endpointKeySet);
        const score =
          endpointBacktracks * 10000000 +
          parallelOverlaps * 1000000000 +
          boundsHits * 2000000 +
          crossingIntersections * 800 +
          Math.abs(lane) * 20 +
          (routeShape !== 'strict' ? 50000 : 0) +
          (routeShape === 'corridorY' ? 8 : 0) +
          Math.max(0, dedupedPoints.length - 4) * 3 +
          getRouteLength(dedupedPoints) * 0.01;

        if (score < bestScore) {
          bestScore = score;
          bestLane = lane;
          chosenPoints = dedupedPoints;
          chosenSegments = segments;
          chosenCenterX = centerX;
          chosenCenterY = centerY;
          chosenRouteShape = routeShape;
        }
      }
    }

    if (!chosenSegments.length) {
      const fallbackPoints = dedupePoints(buildRoutePoints(
        candidate.sourcePoint,
        candidate.targetPoint,
        candidate.sourcePosition,
        candidate.targetPosition,
        baseCenterX,
        baseCenterY,
        {
          sourceBounds: candidate.sourceBounds,
          targetBounds: candidate.targetBounds,
          blockerBounds: candidate.blockerBounds,
          sourceLaneOffset: candidate.sourceLaneOffset,
          targetLaneOffset: candidate.targetLaneOffset,
          lane: 0,
          routeShape: 'auto',
        },
      ));
      chosenPoints = fallbackPoints;
      chosenSegments = toSegments(fallbackPoints);
      chosenCenterX = baseCenterX;
      chosenCenterY = baseCenterY;
      chosenRouteShape = 'auto';
    }

    const endpointKeySet = new Set([
      `${chosenPoints[0].x.toFixed(2)},${chosenPoints[0].y.toFixed(2)}`,
      `${chosenPoints[chosenPoints.length - 1].x.toFixed(2)},${chosenPoints[chosenPoints.length - 1].y.toFixed(2)}`,
    ]);

    resolved.push({
      ...candidate,
      lane: bestLane,
      routeShape: chosenRouteShape,
      sourceLaneOffset: candidate.sourceLaneOffset,
      targetLaneOffset: candidate.targetLaneOffset,
      centerX: chosenCenterX,
      centerY: chosenCenterY,
      segments: chosenSegments,
      endpointKeySet,
    });
  }

  const crossingColors = getCrossingColors(resolved);

  return resolved.map((edge) => {
    const color = crossingColors[edge.id] || 'var(--accent)';

    return {
      id: edge.id,
      source: edge.source,
      target: edge.target,
      sourceHandle: edge.sourceHandle,
      targetHandle: edge.targetHandle,
      label: edge.label,
      animated: edge.animated,
      className: `${edge.className} ${crossingColors[edge.id] ? 'crossing-edge' : ''}`.trim(),
      type: edge.type,
      labelShowBg: edge.labelShowBg,
      markerEnd: {
        ...edge.markerEnd,
        color,
      },
      style: {
        stroke: color,
      },
      sourcePosition: edge.sourcePosition,
      targetPosition: edge.targetPosition,
      pathOptions: {
        ...edge.pathOptions,
        centerX: edge.centerX,
        centerY: edge.centerY,
        borderRadius: EDGE_BORDER_RADIUS,
      },
      data: {
        transition: edge.data.transition,
        color,
        isCrossing: Boolean(crossingColors[edge.id]),
        routePoints: edge.segments.length ? chosenRoutePointsForEdge(edge) : [],
      },
    };
  });
}

function chosenRoutePointsForEdge(edge) {
  return edge.segments.length
    ? dedupePoints(buildRoutePoints(
      edge.sourcePoint,
      edge.targetPoint,
      edge.sourcePosition,
      edge.targetPosition,
      edge.centerX,
      edge.centerY,
      {
        sourceBounds: edge.sourceBounds,
        targetBounds: edge.targetBounds,
        blockerBounds: edge.blockerBounds,
        sourceLaneOffset: edge.sourceLaneOffset,
        targetLaneOffset: edge.targetLaneOffset,
        lane: edge.lane,
        routeShape: edge.routeShape,
      },
    ))
    : [];
}

function Field({ label, value, onChange, textarea = false, rows = 3 }) {
  const props = useBufferedInputValue(value, onChange);

  return (
    <label className="field">
      <span>{label}</span>
      {textarea ? <textarea rows={rows} {...props} /> : <input {...props} />}
    </label>
  );
}

function App() {
  const [spec, setSpec] = useState(loadSpec);
  const [nodes, setNodes] = useState(() => specToNodes(spec));
  const [edges, setEdges] = useState(() => specToEdges(spec, specToNodes(spec)));
  const [selectedStateId, setSelectedStateId] = useState(spec.states[0]?.id || '');
  const [selectedTransitionId, setSelectedTransitionId] = useState('');
  const [outputMode, setOutputMode] = useState('prompt');
  const [jsonDraft, setJsonDraft] = useState(() => JSON.stringify(buildAiSpec(deriveTransitionPriorities(loadSpec())), null, 2));
  const [flowInstance, setFlowInstance] = useState(null);
  const [contextMenu, setContextMenu] = useState(null);
  const [draggingNodeIds, setDraggingNodeIds] = useState([]);
  const [taskPanelOpen, setTaskPanelOpen] = useState(false);
  const [contactsPanelOpen, setContactsPanelOpen] = useState(false);
  const [expandedContactId, setExpandedContactId] = useState('');
  const [outputPanelOpen, setOutputPanelOpen] = useState(true);
  const [apiState, setApiState] = useState({
    status: 'idle',
    message: '后端待同步',
    prompt: '',
    specJson: '',
    validation: null,
  });
  const projectFileInputRef = useRef(null);

  const deliverableSpec = useMemo(() => deriveTransitionPriorities(spec), [spec]);
  const unconnectedTransitions = useMemo(() => getUnconnectedTransitions(spec), [spec]);
  const outputBlocked = unconnectedTransitions.length > 0;
  const fallbackAiSpec = useMemo(() => buildAiSpec(deliverableSpec), [deliverableSpec]);
  const fallbackJsonOutput = useMemo(() => JSON.stringify(fallbackAiSpec, null, 2), [fallbackAiSpec]);
  const fallbackPromptOutput = useMemo(() => buildPrompt(deliverableSpec), [deliverableSpec]);
  const promptOutput = useMemo(
    () => outputBlocked ? buildIncompleteOutput(spec, unconnectedTransitions) : (apiState.prompt || fallbackPromptOutput),
    [apiState.prompt, fallbackPromptOutput, outputBlocked, spec, unconnectedTransitions],
  );
  const jsonOutput = useMemo(
    () => outputBlocked ? promptOutput : (apiState.specJson || jsonDraft || fallbackJsonOutput),
    [apiState.specJson, fallbackJsonOutput, jsonDraft, outputBlocked, promptOutput],
  );
  const output = outputBlocked ? promptOutput : outputMode === 'json' ? jsonOutput : promptOutput;
  const panelsCollapsed = !taskPanelOpen && !contactsPanelOpen && !outputPanelOpen;

  const commitSpec = useCallback((nextInput) => {
    const next = normalizeSpec(nextInput);
    localStorage.setItem(storageKey, JSON.stringify(next));
    setSpec(next);
    setJsonDraft(JSON.stringify(buildAiSpec(deriveTransitionPriorities(next)), null, 2));
  }, []);

  const refreshBackendOutput = useCallback(async (targetSpec, options = {}) => {
    if (outputBlocked && !options.force) {
      return;
    }

    const project = buildProjectDocument(targetSpec || deliverableSpec);
    const signal = options.signal;

    setApiState((current) => ({
      ...current,
      status: options.quiet ? current.status : 'syncing',
      message: options.quiet ? current.message : '同步后端中',
    }));

    try {
      const [validation, specResponse, promptResponse] = await Promise.all([
        requestApi('/api/project/validate-basic', {
          method: 'POST',
          body: JSON.stringify({ project }),
          signal,
        }),
        requestApi('/api/project/export-spec', {
          method: 'POST',
          body: JSON.stringify({ project }),
          signal,
        }),
        requestApi('/api/project/export-prompt', {
          method: 'POST',
          body: JSON.stringify({ project }),
          signal,
        }),
      ]);
      const nextSpecJson = JSON.stringify(specResponse.spec, null, 2);

      setJsonDraft(nextSpecJson);
      setApiState({
        status: validation.ok ? 'ok' : 'warn',
        message: validation.ok ? '后端已同步' : `校验 ${validation.summary.errors} 错误 / ${validation.summary.warnings} 警告`,
        prompt: promptResponse.prompt,
        specJson: nextSpecJson,
        validation,
      });
    } catch (error) {
      if (error.name === 'AbortError') {
        return;
      }

      setJsonDraft(fallbackJsonOutput);
      setApiState((current) => ({
        ...current,
        status: 'offline',
        message: '后端未连接，使用前端本地导出',
        prompt: '',
        specJson: fallbackJsonOutput,
        validation: null,
      }));
    }
  }, [deliverableSpec, fallbackJsonOutput, outputBlocked]);

  useEffect(() => {
    setEdges(specToEdges(spec, nodes, { activeNodeIds: draggingNodeIds }));
  }, [draggingNodeIds, nodes, spec]);

  useEffect(() => {
    if (outputBlocked) {
      return undefined;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      refreshBackendOutput(deliverableSpec, { quiet: true, signal: controller.signal });
    }, 350);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [deliverableSpec, outputBlocked, refreshBackendOutput]);

  useEffect(() => {
    const closeMenu = () => setContextMenu(null);
    window.addEventListener('click', closeMenu);
    window.addEventListener('blur', closeMenu);
    return () => {
      window.removeEventListener('click', closeMenu);
      window.removeEventListener('blur', closeMenu);
    };
  }, []);

  const updateTask = useCallback((patch) => {
    commitSpec({ ...spec, task: { ...spec.task, ...patch } });
  }, [commitSpec, spec]);

  const createContact = useCallback(() => {
    const index = (spec.contacts || []).length + 1;
    const id = `contact_${index}`;
    commitSpec({
      ...spec,
      contacts: [
        ...(spec.contacts || []),
        {
          id,
          name: '',
          group: 'external',
          description: '',
          returnValue: '',
          suggestedInterface: suggestContactInterface(id),
        },
      ],
    });
    setContactsPanelOpen(true);
    setExpandedContactId('');
  }, [commitSpec, spec]);

  const updateContact = useCallback((contactId, patch) => {
    const previousContact = (spec.contacts || []).find((contact) => contact.id === contactId);

    if (!previousContact) {
      return;
    }

    const nextSpec = clone(spec);
    const nextId = patch.id ? normalizeContactId(patch.id) : contactId;

    if (!nextId) {
      return;
    }

    const idExists = nextId !== contactId && (nextSpec.contacts || []).some((contact) => contact.id === nextId);

    if (idExists) {
      window.alert(`触点 ID 已存在：${nextId}`);
      return;
    }

    const replaceContactReference = (items = []) => items.map((id) => normalizeContactId(id) === contactId ? nextId : id);

    nextSpec.contacts = (nextSpec.contacts || []).map((contact) => (
      contact.id === contactId
        ? {
          ...contact,
          ...patch,
          id: nextId,
          suggestedInterface: patch.id && !patch.suggestedInterface
            ? suggestContactInterface(nextId)
            : patch.suggestedInterface ?? contact.suggestedInterface,
        }
        : contact
    ));

    if (nextId !== contactId) {
      setExpandedContactId((current) => current === contactId ? nextId : current);
      nextSpec.states = nextSpec.states.map((state) => ({
        ...state,
        requiredData: replaceContactReference(state.requiredData || []),
      }));
      nextSpec.transitions = nextSpec.transitions.map((transition) => ({
        ...transition,
        requiredContacts: replaceContactReference(transition.requiredContacts || []),
        requiredData: replaceContactReference(transition.requiredData || []),
      }));
    }

    commitSpec(nextSpec);
  }, [commitSpec, spec]);

  const deleteContact = useCallback((contactId) => {
    const removeContactReference = (items = []) => items.filter((id) => normalizeContactId(id) !== contactId);
    const nextSpec = {
      ...spec,
      contacts: (spec.contacts || []).filter((contact) => contact.id !== contactId),
      states: spec.states.map((state) => ({
        ...state,
        requiredData: removeContactReference(state.requiredData || []),
      })),
      transitions: spec.transitions.map((transition) => ({
        ...transition,
        requiredContacts: removeContactReference(transition.requiredContacts || []),
        requiredData: removeContactReference(transition.requiredData || []),
      })),
    };
    commitSpec(nextSpec);
    setExpandedContactId((current) => current === contactId ? '' : current);
  }, [commitSpec, spec]);

  const updateStateById = useCallback((stateId, patch) => {
    const previousState = spec.states.find((state) => state.id === stateId);

    if (!previousState) {
      return;
    }

    const previousId = previousState.id;
    const nextState = { ...previousState, ...patch };
    const nextSpec = clone(spec);
    nextSpec.states = nextSpec.states.map((state) => state.id === previousId ? nextState : state);

    if (patch.id && patch.id !== previousId) {
      const nextId = normalizeStateId(patch.id);

      if (!nextId) {
        return;
      }

      const idExists = nextSpec.states.some((state) => state.id === nextId && state.id !== previousId);

      if (idExists) {
        window.alert(`状态 ID 已存在：${nextId}`);
        return;
      }

      nextState.id = nextId;
      nextSpec.transitions = nextSpec.transitions.map((transition) => ({
        ...transition,
        from: transition.from === previousId ? nextId : transition.from,
        to: transition.to === previousId ? nextId : transition.to,
      }));
      nextSpec.ui.statePositions[nextId] = nextSpec.ui.statePositions[previousId];
      delete nextSpec.ui.statePositions[previousId];
      nextSpec.ui.stateSizes ||= {};
      nextSpec.ui.stateSizes[nextId] = nextSpec.ui.stateSizes[previousId] || { height: NODE_PORT_HEIGHT };
      delete nextSpec.ui.stateSizes[previousId];
      setSelectedStateId(nextId);
    }

    commitSpec(nextSpec);
  }, [commitSpec, spec]);

  const updateTransitionById = useCallback((transitionId, patch) => {
    const previousTransition = spec.transitions.find((transition) => transition.id === transitionId);

    if (!previousTransition) {
      return;
    }

    const nextTransition = { ...previousTransition, ...patch };
    const nextSpec = {
      ...spec,
      transitions: spec.transitions.map((transition) => transition.id === transitionId ? nextTransition : transition),
    };
    commitSpec(nextSpec);
  }, [commitSpec, spec]);

  const resizeStateById = useCallback((stateId, patch) => {
    if (!stateId || stateId === anyNodeId) {
      return;
    }

    const height = Math.max(STATE_NODE_MIN_HEIGHT, Math.round(Number(patch.height) || NODE_PORT_HEIGHT));
    const nextSpec = clone(spec);
    nextSpec.ui ||= {};
    nextSpec.ui.stateSizes ||= {};
    nextSpec.ui.stateSizes[stateId] = {
      ...(nextSpec.ui.stateSizes[stateId] || {}),
      height,
    };
    commitSpec(nextSpec);
  }, [commitSpec, spec]);

  const onNodesChange = useCallback((changes) => {
    const draggingIds = changes
      .filter((change) => change.type === 'position' && change.dragging)
      .map((change) => change.id);
    const releasedPosition = changes.some((change) => change.type === 'position' && change.position && change.dragging === false);
    const removedNodeIds = changes
      .filter((change) => change.type === 'remove')
      .map((change) => change.id);

    if (draggingIds.length) {
      setDraggingNodeIds(draggingIds);
    } else if (releasedPosition || removedNodeIds.length) {
      setDraggingNodeIds([]);
    }

    setNodes((current) => {
      const nextNodes = applyNodeChanges(changes, current);
      const positionChanges = changes.filter((change) => change.type === 'position' && change.position && !change.dragging);

      if (removedNodeIds.length) {
        setSpec((currentSpec) => {
          const nextSpec = clone(currentSpec);
          const removedStateIds = removedNodeIds.filter((id) => id !== anyNodeId);
          const removedSet = new Set(removedStateIds);
          const removedAny = removedNodeIds.includes(anyNodeId);

          nextSpec.states = nextSpec.states.filter((state) => !removedSet.has(state.id));
          nextSpec.transitions = nextSpec.transitions.filter((transition) => {
            if (removedAny && transition.from === '*') {
              return false;
            }

            return !removedSet.has(transition.from) && !removedSet.has(transition.to);
          });
          nextSpec.ui ||= {};
          nextSpec.ui.statePositions ||= {};
          nextSpec.ui.stateSizes ||= {};
          removedNodeIds.forEach((id) => {
            delete nextSpec.ui.statePositions[id];
            delete nextSpec.ui.stateSizes[id];
          });
          localStorage.setItem(storageKey, JSON.stringify(nextSpec));
          setJsonDraft(JSON.stringify(buildAiSpec(deriveTransitionPriorities(nextSpec)), null, 2));
          setSelectedTransitionId('');
          setSelectedStateId((currentSelected) => (
            removedSet.has(currentSelected) ? nextSpec.states[0]?.id || '' : currentSelected
          ));
          return nextSpec;
        });
      }

      if (positionChanges.length) {
        setSpec((currentSpec) => {
          const nextSpec = clone(currentSpec);
          nextSpec.ui ||= {};
          nextSpec.ui.statePositions ||= {};
          positionChanges.forEach((change) => {
            if (change.id === anyNodeId || nextSpec.states.some((state) => state.id === change.id)) {
              nextSpec.ui.statePositions[change.id] = change.position;
            }
          });
          localStorage.setItem(storageKey, JSON.stringify(nextSpec));
          setJsonDraft(JSON.stringify(buildAiSpec(deriveTransitionPriorities(nextSpec)), null, 2));
          return nextSpec;
        });
      }

      return nextNodes;
    });
  }, []);

  const onEdgesChange = useCallback((changes) => {
    const removedEdgeIds = changes
      .filter((change) => change.type === 'remove')
      .map((change) => change.id);

    if (removedEdgeIds.length) {
      setSpec((currentSpec) => {
        const removedSet = new Set(removedEdgeIds);
        const nextSpec = {
          ...currentSpec,
          transitions: currentSpec.transitions.filter((transition) => !removedSet.has(transition.id)),
        };
        localStorage.setItem(storageKey, JSON.stringify(nextSpec));
        setJsonDraft(JSON.stringify(buildAiSpec(deriveTransitionPriorities(nextSpec)), null, 2));
        setSelectedTransitionId((currentSelected) => (removedSet.has(currentSelected) ? '' : currentSelected));
        return nextSpec;
      });
    }

    setEdges((current) => applyEdgeChanges(changes, current));
  }, []);

  const onConnect = useCallback((connection) => {
    if (!connection.source || !connection.target) {
      return;
    }

    const transitionId = connection.sourceHandle?.startsWith('out-')
      ? connection.sourceHandle.slice(4)
      : '';

    if (transitionId && spec.transitions.some((transition) => transition.id === transitionId)) {
      commitSpec({
        ...spec,
        transitions: spec.transitions.map((transition) => (
          transition.id === transitionId
            ? { ...transition, to: connection.target }
            : transition
        )),
      });
      setSelectedTransitionId(transitionId);
      return;
    }

    const from = connection.source === anyNodeId ? '*' : connection.source;
    const to = connection.target;
    const transition = {
      id: `${from === '*' ? 'any' : from}_to_${to}_${Date.now().toString(36)}`,
      from,
      to,
      condition: '填写转换条件。',
      requiredContacts: [],
      priority: 10,
      codexNotes: '',
    };
    const nextSpec = { ...spec, transitions: [...spec.transitions, transition] };
    commitSpec(nextSpec);
    setSelectedTransitionId(transition.id);
  }, [commitSpec, spec]);

  const createState = useCallback((position) => {
    const index = spec.states.length + 1;
    const id = `state_${index}`;
    const nextSpec = clone(spec);
    nextSpec.states.push({
      id,
      name: '',
      purpose: '填写这个状态的职责或简介。',
      behavior: ['填写这个状态的执行内容。'],
      codexNotes: '',
    });
    nextSpec.ui.statePositions[id] = position || { x: 104 * NODE_SCALE + (index % 3) * 728 * NODE_SCALE, y: 80 * NODE_SCALE + Math.floor(index / 3) * 300 * NODE_SCALE };
    nextSpec.ui.stateSizes ||= {};
    nextSpec.ui.stateSizes[id] = { height: NODE_PORT_HEIGHT };
    setSelectedStateId(id);
    setSelectedTransitionId('');
    commitSpec(nextSpec);
  }, [commitSpec, spec]);

  const addState = useCallback(() => {
    createState();
  }, [createState]);

  const createTransition = useCallback((fromOverride) => {
    if (!spec.states.length) {
      return;
    }

    const from = fromOverride || selectedStateId || spec.states[0].id;
    const transition = {
      id: `${from}_to_unconnected_${Date.now().toString(36)}`,
      from,
      to: '',
      condition: '填写自然语言触发条件。',
      requiredContacts: [],
      priority: 10,
      codexNotes: '',
    };
    commitSpec({ ...spec, transitions: [...spec.transitions, transition] });
    setSelectedTransitionId(transition.id);
    setSelectedStateId(from);
  }, [commitSpec, selectedStateId, spec]);

  const addTransition = useCallback(() => {
    createTransition();
  }, [createTransition]);

  const deleteTransition = useCallback((transitionId) => {
    const nextSpec = {
      ...spec,
      transitions: spec.transitions.filter((transition) => transition.id !== transitionId),
    };
    setSelectedTransitionId('');
    commitSpec(nextSpec);
  }, [commitSpec, spec]);

  const deleteState = useCallback((stateId) => {
    if (!stateId || stateId === anyNodeId) {
      return;
    }

    const nextSpec = clone(spec);
    nextSpec.states = nextSpec.states.filter((state) => state.id !== stateId);
    nextSpec.transitions = nextSpec.transitions.filter((transition) => transition.from !== stateId && transition.to !== stateId);
    delete nextSpec.ui.statePositions[stateId];
    nextSpec.ui.stateSizes ||= {};
    delete nextSpec.ui.stateSizes[stateId];

    const nextSelectedState = nextSpec.states[0]?.id || '';
    setSelectedStateId(nextSelectedState);
    setSelectedTransitionId('');
    commitSpec(nextSpec);
  }, [commitSpec, spec]);

  const reorderTransition = useCallback((draggedId, targetId, placement) => {
    const draggedTransition = spec.transitions.find((transition) => transition.id === draggedId);
    const targetTransition = spec.transitions.find((transition) => transition.id === targetId);

    if (!draggedTransition || !targetTransition || draggedTransition.from !== targetTransition.from) {
      return;
    }

    const group = spec.transitions.filter((transition) => transition.from === draggedTransition.from);
    const withoutDragged = group.filter((transition) => transition.id !== draggedId);
    const targetIndex = withoutDragged.findIndex((transition) => transition.id === targetId);

    if (targetIndex < 0) {
      return;
    }

    const insertIndex = placement === 'after' ? targetIndex + 1 : targetIndex;
    const reordered = [
      ...withoutDragged.slice(0, insertIndex),
      draggedTransition,
      ...withoutDragged.slice(insertIndex),
    ].map((transition, index, list) => ({
      ...transition,
      priority: (list.length - index) * 10,
    }));
    let groupCursor = 0;
    const nextSpec = {
      ...spec,
      transitions: spec.transitions.map((transition) => (
        transition.from === draggedTransition.from ? reordered[groupCursor++] : transition
      )),
    };

    commitSpec(nextSpec);
  }, [commitSpec, spec]);

  const moveTransition = useCallback((draggedId, ownerId, targetId, placement) => {
    const draggedTransition = spec.transitions.find((transition) => transition.id === draggedId);

    if (!draggedTransition || !ownerId) {
      return;
    }

    const nextFrom = ownerId === anyNodeId ? '*' : ownerId;
    const movedTransition = {
      ...draggedTransition,
      from: nextFrom,
    };
    const withoutDragged = spec.transitions.filter((transition) => transition.id !== draggedId);
    const targetIndex = targetId
      ? withoutDragged.findIndex((transition) => transition.id === targetId)
      : -1;
    let insertIndex = withoutDragged.length;

    if (targetIndex >= 0) {
      insertIndex = placement === 'after' ? targetIndex + 1 : targetIndex;
    } else {
      const lastOwnerIndex = withoutDragged.reduce((lastIndex, transition, index) => (
        transition.from === nextFrom ? index : lastIndex
      ), -1);
      insertIndex = lastOwnerIndex >= 0 ? lastOwnerIndex + 1 : withoutDragged.length;
    }

    const nextTransitions = [
      ...withoutDragged.slice(0, insertIndex),
      movedTransition,
      ...withoutDragged.slice(insertIndex),
    ];

    commitSpec({
      ...spec,
      transitions: nextTransitions,
    });
  }, [commitSpec, spec]);

  const nodeHandlers = useMemo(() => ({
    onUpdateState: updateStateById,
    onUpdateTransition: updateTransitionById,
    onDeleteTransition: deleteTransition,
    onCreateTransition: createTransition,
    onMoveTransition: moveTransition,
    onResizeState: resizeStateById,
    getZoom: () => flowInstance?.getZoom?.() || 1,
  }), [createTransition, deleteTransition, flowInstance, moveTransition, resizeStateById, updateStateById, updateTransitionById]);

  useEffect(() => {
    setNodes(specToNodes(spec, nodeHandlers));
  }, [nodeHandlers, spec]);

  const getFlowMenuPosition = useCallback((event) => {
    if (!flowInstance) {
      return { x: 80, y: 80 };
    }

    return flowInstance.screenToFlowPosition({
      x: event.clientX,
      y: event.clientY,
    });
  }, [flowInstance]);

  const openPaneMenu = useCallback((event) => {
    event.preventDefault();
    setContextMenu({
      type: 'pane',
      x: event.clientX,
      y: event.clientY,
      flowPosition: getFlowMenuPosition(event),
    });
  }, [getFlowMenuPosition]);

  const openNodeMenu = useCallback((event, node) => {
    event.preventDefault();
    if (node.id !== anyNodeId) {
      setSelectedStateId(node.id);
    }
    setSelectedTransitionId('');
    setContextMenu({
      type: 'node',
      nodeId: node.id,
      x: event.clientX,
      y: event.clientY,
      flowPosition: getFlowMenuPosition(event),
    });
  }, [getFlowMenuPosition]);

  const openEdgeMenu = useCallback((event, edge) => {
    event.preventDefault();
    setSelectedTransitionId(edge.id);
    setContextMenu({
      type: 'edge',
      edgeId: edge.id,
      x: event.clientX,
      y: event.clientY,
      flowPosition: getFlowMenuPosition(event),
    });
  }, [getFlowMenuPosition]);

  const autoLayout = useCallback(() => {
    const nextSpec = clone(spec);
    const columns = Math.max(2, Math.ceil(Math.sqrt(spec.states.length)));
    nextSpec.states.forEach((state, index) => {
      nextSpec.ui.statePositions[state.id] = {
        x: 104 * NODE_SCALE + (index % columns) * 728 * NODE_SCALE,
        y: 80 * NODE_SCALE + Math.floor(index / columns) * 320 * NODE_SCALE,
      };
    });
    if (nextSpec.transitions.some((transition) => transition.from === '*')) {
      nextSpec.ui.statePositions[anyNodeId] = { x: -220 * NODE_SCALE, y: 340 * NODE_SCALE };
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

  const getProjectFileName = useCallback(() => {
    const rawName = spec.task?.targetObject || spec.task?.title || 'ai_state_project';
    const baseName = normalizeStateId(rawName) || 'ai_state_project';
    return `${baseName}.${projectFileSuffix}`;
  }, [spec.task?.targetObject, spec.task?.title]);

  const getProjectId = useCallback(() => {
    const rawName = spec.task?.targetObject || spec.task?.title || 'ai_state_project';
    return normalizeStateId(rawName) || 'ai_state_project';
  }, [spec.task?.targetObject, spec.task?.title]);

  const exportProject = useCallback(() => {
    const project = buildProjectDocument(spec);

    download(getProjectFileName(), JSON.stringify(project, null, 2), 'application/json;charset=utf-8');
  }, [download, getProjectFileName, spec]);

  const saveProjectToApi = useCallback(async () => {
    const projectId = getProjectId();

    setApiState((current) => ({ ...current, status: 'syncing', message: '保存工程中' }));

    try {
      await requestApi(`/api/projects/${projectId}`, {
        method: 'PUT',
        body: JSON.stringify({ project: buildProjectDocument(spec) }),
      });
      await refreshBackendOutput(spec, { force: true });
      setApiState((current) => ({ ...current, status: 'ok', message: `已保存：${projectId}` }));
    } catch (error) {
      setApiState((current) => ({ ...current, status: 'offline', message: `保存失败：${error.message}` }));
    }
  }, [getProjectId, refreshBackendOutput, spec]);

  const loadProjectFromApi = useCallback(async () => {
    const projectId = getProjectId();

    setApiState((current) => ({ ...current, status: 'syncing', message: '读取工程中' }));

    try {
      const response = await requestApi(`/api/projects/${projectId}`);
      const next = normalizeSpec(response.project);
      setSelectedStateId(next.states[0]?.id || '');
      setSelectedTransitionId('');
      setOutputMode('prompt');
      commitSpec(next);
      setApiState((current) => ({ ...current, status: 'ok', message: `已读取：${projectId}` }));
    } catch (error) {
      setApiState((current) => ({ ...current, status: 'offline', message: `读取失败：${error.message}` }));
    }
  }, [commitSpec, getProjectId]);

  const importProject = useCallback((event) => {
    const file = event.target.files?.[0];
    event.target.value = '';

    if (!file) {
      return;
    }

    const reader = new FileReader();

    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        const documentType = parsed.documentType || projectDocumentType;

        if (!legacyDocumentTypes.has(documentType)) {
          window.alert(`不支持的工程文件类型：${documentType}`);
          return;
        }

        const next = normalizeSpec({
          ...parsed,
          documentType: projectDocumentType,
          schemaVersion: parsed.schemaVersion || '1.0.0',
        });

        next.documentType = projectDocumentType;
        setSelectedStateId(next.states[0]?.id || '');
        setSelectedTransitionId('');
        setOutputMode('prompt');
        commitSpec(next);
      } catch (error) {
        window.alert(`工程文件导入失败：${error.message}`);
      }
    };

    reader.readAsText(file, 'utf-8');
  }, [commitSpec]);

  return (
    <main className="app">
      <header className="topbar">
        <div className="title-block">
          <span>Unity AI Prompt Graph</span>
          <strong>{spec.task.title}</strong>
        </div>
        <div className="project-actions">
          <input
            ref={projectFileInputRef}
            className="project-file-input"
            type="file"
            accept=".ai-state-project.json,.ai-state.json,.json,application/json"
            onChange={importProject}
          />
          <button type="button" onClick={() => projectFileInputRef.current?.click()}><Upload size={16} />导入工程</button>
          <button type="button" onClick={exportProject}><Download size={16} />导出工程</button>
          <button type="button" onClick={saveProjectToApi}><Save size={16} />保存服务</button>
          <button type="button" onClick={loadProjectFromApi}><RefreshCw size={16} />读取服务</button>
          <span className={`api-status ${apiState.status}`}>{apiState.message}</span>
        </div>
        <div className="top-actions">
          <button type="button" onClick={addState}><Plus size={16} />状态</button>
          <button type="button" onClick={addTransition}><Plus size={16} />转换</button>
          <button type="button" onClick={autoLayout}><LayoutGrid size={16} />排布</button>
          <button type="button" onClick={resetDemo}><RotateCcw size={16} />示例</button>
        </div>
      </header>

      <section className={`layout ${panelsCollapsed ? 'panels-collapsed' : ''}`}>
        <section className="canvas-pane">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            onInit={setFlowInstance}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onPaneContextMenu={openPaneMenu}
            onNodeContextMenu={openNodeMenu}
            onEdgeContextMenu={openEdgeMenu}
            onPaneClick={() => setContextMenu(null)}
            onNodeClick={(_, node) => {
              if (node.id !== anyNodeId) {
                setSelectedStateId(node.id);
              }
              setSelectedTransitionId('');
            }}
            onEdgeClick={(_, edge) => {
              setSelectedTransitionId(edge.id);
            }}
            minZoom={0.03}
            maxZoom={2.5}
            fitView
          >
            <Background color="#b8c2b6" gap={22} />
            <Controls position="bottom-left" />
            <MiniMap nodeStrokeWidth={3} pannable zoomable />
          </ReactFlow>
          {contextMenu && (
            <div
              className="context-menu"
              style={{ left: contextMenu.x, top: contextMenu.y }}
              onMouseDown={(event) => event.stopPropagation()}
              onContextMenu={(event) => event.preventDefault()}
            >
              {(contextMenu.type === 'pane' || contextMenu.type === 'node') && (
                <button type="button" onClick={() => {
                  createState(contextMenu.flowPosition);
                  setContextMenu(null);
                }}>
                  <Plus size={15} />添加状态
                </button>
              )}
              {contextMenu.type === 'node' && contextMenu.nodeId !== anyNodeId && (
                <button type="button" onClick={() => {
                  createTransition(contextMenu.nodeId);
                  setContextMenu(null);
                }}>
                  <Plus size={15} />从此状态添加转换
                </button>
              )}
              {contextMenu.type === 'node' && contextMenu.nodeId !== anyNodeId && (
                <button className="danger" type="button" onClick={() => {
                  deleteState(contextMenu.nodeId);
                  setContextMenu(null);
                }}>
                  <Trash2 size={15} />删除状态
                </button>
              )}
              {contextMenu.type === 'edge' && (
                <button className="danger" type="button" onClick={() => {
                  deleteTransition(contextMenu.edgeId);
                  setContextMenu(null);
                }}>
                  <Trash2 size={15} />删除转换
                </button>
              )}
            </div>
          )}
        </section>

        <aside className="right-pane">
          {panelsCollapsed ? (
            <nav className="floating-panel-tabs" aria-label="右侧面板">
              <button type="button" onClick={() => setTaskPanelOpen(true)}>
                <ChevronRight size={14} />
                <span>任务设置</span>
              </button>
              <button type="button" onClick={() => setContactsPanelOpen(true)}>
                <ChevronRight size={14} />
                <span>触点</span>
              </button>
              <button type="button" onClick={() => setOutputPanelOpen(true)}>
                <ChevronRight size={14} />
                <span>Prompt</span>
              </button>
            </nav>
          ) : (
            <>
              <section className={`side-section ${taskPanelOpen ? 'open' : 'collapsed'}`}>
                <button className="section-toggle" type="button" onClick={() => setTaskPanelOpen((value) => !value)}>
                  {taskPanelOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                  <span>任务设置</span>
                </button>
                {taskPanelOpen && (
                  <div className="section-body">
                    <Field label="标题" value={spec.task.title} onChange={(value) => updateTask({ title: value })} />
                    <Field label="目标对象" value={spec.task.targetObject} onChange={(value) => updateTask({ targetObject: value })} />
                    <Field label="目标模块" value={spec.task.targetModule} onChange={(value) => updateTask({ targetModule: value })} />
                    <Field label="整体目标" textarea rows={4} value={spec.task.goal} onChange={(value) => updateTask({ goal: value })} />
                    <Field label="项目扫描提示" textarea rows={4} value={spec.task.projectScanHints.join('\n')} onChange={(value) => updateTask({ projectScanHints: splitLines(value) })} />
                    <Field label="实现要求" textarea rows={5} value={spec.task.implementationRequirements.join('\n')} onChange={(value) => updateTask({ implementationRequirements: splitLines(value) })} />
                  </div>
                )}
              </section>

              <section className={`side-section contacts-section ${contactsPanelOpen ? 'open' : 'collapsed'}`}>
                <button className="section-toggle" type="button" onClick={() => setContactsPanelOpen((value) => !value)}>
                  {contactsPanelOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                  <span>触点 Contacts</span>
                </button>
                {contactsPanelOpen && (
                  <div className="section-body contacts-body">
                    <button className="add-contact" type="button" onClick={createContact}><Plus size={15} />添加触点</button>
                    {[
                      { title: '外部触点', items: (spec.contacts || []).filter((contact) => contact.group !== 'internal') },
                      { title: '内部触点', items: (spec.contacts || []).filter((contact) => contact.group === 'internal') },
                    ].map(({ title, items }) => (
                      <section className="contact-card-group" key={title}>
                        <div className="contact-card-group-title">{title}</div>
                        {items.length ? items.map((contact) => (
                          <article className="contact-card" key={contact.id}>
                            <div className="contact-card-header">
                              <div className="contact-card-title">
                                <strong>{contact.id}</strong>
                                {contact.name && <em>{contact.name}</em>}
                              </div>
                              <span className={`contact-badge ${contact.group === 'internal' ? 'internal' : 'external'}`}>
                                {contact.group === 'internal' ? '内部触点' : '外部触点'}
                              </span>
                              <div className="contact-card-actions">
                                <button className="contact-edit-button" type="button" onClick={() => setExpandedContactId((current) => current === contact.id ? '' : contact.id)}>
                                  {expandedContactId === contact.id ? '收起' : '编辑'}
                                </button>
                                <button className="danger-lite" type="button" onClick={() => deleteContact(contact.id)}><Trash2 size={14} /></button>
                              </div>
                            </div>
                            {expandedContactId === contact.id && (
                              <div className="contact-card-editor">
                                <Field label="触点 ID（英文）" value={contact.id} onChange={(value) => updateContact(contact.id, { id: value })} />
                                <Field label="ID备注" value={contact.name || ''} onChange={(value) => updateContact(contact.id, { name: value })} />
                                <label className="field">
                                  <span>触点类型</span>
                                  <select value={contact.group === 'internal' ? 'internal' : 'external'} onChange={(event) => updateContact(contact.id, { group: event.target.value })}>
                                    <option value="external">外部触点</option>
                                    <option value="internal">内部触点</option>
                                  </select>
                                </label>
                                <Field label="读取说明" textarea rows={3} value={contact.description || ''} onChange={(value) => updateContact(contact.id, { description: value })} />
                                <Field label="返回值说明" textarea rows={2} value={contact.returnValue || ''} onChange={(value) => updateContact(contact.id, { returnValue: value })} />
                                <Field label="建议接口名" value={contact.suggestedInterface || ''} onChange={(value) => updateContact(contact.id, { suggestedInterface: value })} />
                              </div>
                            )}
                          </article>
                        )) : <p className="empty mini">暂无{title}</p>}
                      </section>
                    ))}
                  </div>
                )}
              </section>

              <section className={`side-section output-section ${outputPanelOpen ? 'open' : 'collapsed'}`}>
                <div className="output-toolbar">
                  <button className="section-toggle compact" type="button" onClick={() => setOutputPanelOpen((value) => !value)}>
                    {outputPanelOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                    <span>Prompt / JSON</span>
                  </button>
                  <div className="segmented">
                    <button className={outputMode === 'prompt' ? 'active' : ''} type="button" onClick={() => {
                      setOutputMode('prompt');
                      setOutputPanelOpen(true);
                    }}><Sparkles size={15} />Prompt</button>
                    <button className={outputMode === 'json' ? 'active' : ''} type="button" onClick={() => {
                      setOutputMode('json');
                      setOutputPanelOpen(true);
                    }}><FileJson size={15} />JSON</button>
                  </div>
                  <div className="icon-row">
                    <button type="button" title="复制" disabled={outputBlocked} onClick={copyOutput}><Copy size={16} /></button>
                    <button type="button" title="刷新后端输出" disabled={outputBlocked} onClick={() => refreshBackendOutput(deliverableSpec, { force: true })}><RefreshCw size={16} /></button>
                    <button type="button" title="下载" disabled={outputBlocked} onClick={() => download(outputMode === 'json' ? `${normalizeStateId(spec.task.targetObject || spec.task.title) || 'ai_state'}.${aiSpecFileSuffix}` : `${normalizeStateId(spec.task.targetObject || spec.task.title) || 'ai_state'}-codex-prompt.md`, output, outputMode === 'json' ? 'application/json' : 'text/markdown')}><Download size={16} /></button>
                  </div>
                </div>
                {outputPanelOpen && (
                  <>
                    {apiState.validation && (
                      <div className={`validation-summary ${apiState.validation.ok ? 'ok' : 'warn'}`}>
                        基础校验：{apiState.validation.summary.errors} 错误 / {apiState.validation.summary.warnings} 警告
                      </div>
                    )}
                    <textarea className="output" value={output} readOnly={outputBlocked || outputMode !== 'json'} onChange={(event) => setJsonDraft(event.target.value)} spellCheck="false" />
                    <button className="apply-json" type="button" disabled={outputBlocked || outputMode !== 'json'} onClick={applyJson}>从 JSON 应用</button>
                  </>
                )}
              </section>
            </>
          )}
        </aside>
      </section>
    </main>
  );
}

createRoot(document.getElementById('root')).render(<App />);
