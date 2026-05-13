from __future__ import annotations

import json
import re
from copy import deepcopy
from typing import Any

PROJECT_EXTENSION = ".ai-state-project.json"
PROJECT_DOCUMENT_TYPE = "unity-ai-state-project"
AI_SPEC_DOCUMENT_TYPE = "unity-ai-codex-spec"
ID_PATTERN = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")
PROJECT_ID_PATTERN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.-]*$")


def compact(value: Any) -> Any:
    if isinstance(value, dict):
        result: dict[str, Any] = {}
        for key, item in value.items():
            cleaned = compact(item)
            if cleaned in ("", None, [], {}):
                continue
            result[key] = cleaned
        return result
    if isinstance(value, list):
        return [item for item in (compact(item) for item in value) if item not in ("", None, [], {})]
    if isinstance(value, str):
        return value.strip()
    return value


def as_list(value: Any) -> list[Any]:
    if value is None:
        return []
    if isinstance(value, list):
        return value
    return [value]


def as_string_list(value: Any) -> list[str]:
    return [str(item).strip() for item in as_list(value) if str(item).strip()]


def normalize_id(value: Any) -> str:
    raw = re.sub(r"([a-z0-9])([A-Z])", r"\1_\2", str(value or ""))
    return re.sub(r"[^a-z0-9_]+", "_", raw.strip().lower()).strip("_")


def to_pascal_case(value: Any, fallback: str = "Ai") -> str:
    words = [word for word in normalize_id(value).split("_") if word]
    name = "".join(word[:1].upper() + word[1:] for word in words)
    if not name:
        return fallback
    if name[0].isdigit():
        return f"{fallback}{name}"
    return name


def get_machine_class_name(task: dict[str, Any]) -> str:
    base_name = to_pascal_case(task.get("targetObject") or task.get("title") or "AiStateMachine", "Ai")
    return base_name if base_name.endswith("StateMachine") else f"{base_name}StateMachine"


def dedupe_by_id(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    order: list[str] = []
    by_id: dict[str, dict[str, Any]] = {}
    for item in items:
        item_id = str(item.get("id", "")).strip()
        if not item_id:
            continue
        if item_id not in by_id:
            order.append(item_id)
        by_id[item_id] = item
    return [by_id[item_id] for item_id in order]


def normalize_project(project: dict[str, Any] | None) -> dict[str, Any]:
    source = deepcopy(project or {})
    task = source.get("task") if isinstance(source.get("task"), dict) else {}

    normalized: dict[str, Any] = {
        "schemaVersion": str(source.get("schemaVersion") or "1.0.0"),
        "documentType": PROJECT_DOCUMENT_TYPE,
        "task": {
            "title": str(task.get("title") or ""),
            "targetObject": str(task.get("targetObject") or ""),
            "targetModule": str(task.get("targetModule") or ""),
            "goal": str(task.get("goal") or ""),
            "projectScanHints": as_string_list(task.get("projectScanHints")),
            "implementationRequirements": as_string_list(task.get("implementationRequirements")),
        },
        "contacts": [],
        "states": [],
        "transitions": [],
    }

    for contact in as_list(source.get("contacts")):
        if not isinstance(contact, dict):
            continue
        normalized["contacts"].append(
            {
                "id": str(contact.get("id") or "").strip(),
                "name": str(contact.get("name") or "").strip(),
                "group": "internal" if contact.get("group") == "internal" else "external",
                "description": str(contact.get("description") or "").strip(),
                "returnValue": str(contact.get("returnValue") or "").strip(),
                "suggestedInterface": str(contact.get("suggestedInterface") or "").strip(),
            }
        )

    for state in as_list(source.get("states")):
        if not isinstance(state, dict):
            continue
        normalized["states"].append(
            {
                "id": str(state.get("id") or "").strip(),
                "name": str(state.get("name") or "").strip(),
                "purpose": str(state.get("purpose") or "").strip(),
                "behavior": as_string_list(state.get("behavior")),
                "codexNotes": str(state.get("codexNotes") or "").strip(),
            }
        )

    for transition in as_list(source.get("transitions")):
        if not isinstance(transition, dict):
            continue
        from_state = str(transition.get("from") or "").strip()
        to_state = str(transition.get("to") or "").strip()
        try:
            priority_value = int(transition.get("priority"))
        except (TypeError, ValueError):
            priority_value = 10
        if from_state == "*" and to_state == "dead":
            priority_value = 9999
        normalized["transitions"].append(
            {
                "id": str(transition.get("id") or "").strip(),
                "from": from_state,
                "to": to_state,
                "condition": str(transition.get("condition") or "").strip(),
                "requiredContacts": as_string_list(
                    transition.get("requiredContacts", transition.get("requiredData"))
                ),
                "priority": priority_value,
                "codexNotes": str(transition.get("codexNotes") or "").strip(),
            }
        )

    if isinstance(source.get("ui"), dict):
        normalized["ui"] = source["ui"]

    normalized["contacts"] = dedupe_by_id(normalized["contacts"])
    normalized["states"] = dedupe_by_id(normalized["states"])
    normalized["transitions"] = dedupe_by_id(normalized["transitions"])
    return normalized


def build_codegen_contract(
    project: dict[str, Any],
    transitions: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    normalized = normalize_project(project)
    state_ids = {state["id"] for state in normalized["states"] if state.get("id")}
    if transitions is None:
        transitions = [
            transition
            for transition in normalized["transitions"]
            if transition.get("from")
            and transition.get("to")
            and (transition["from"] == "*" or transition["from"] in state_ids)
            and transition["to"] in state_ids
        ]

    class_name = get_machine_class_name(normalized["task"])
    user_directory = "Assets/Scripts/AI/User"
    state_prefix_by_id: dict[str, str] = {}
    for index, state in enumerate(normalized["states"]):
        state_prefix_by_id[state.get("id", "")] = to_pascal_case(state.get("id") or state.get("name"), f"State{index + 1}")

    transition_contracts = []
    for index, transition in enumerate(transitions):
        from_state = transition.get("from", "")
        file_prefix = "AnyState" if from_state == "*" else state_prefix_by_id.get(from_state, f"Transition{index + 1}")
        transition_contracts.append(
            {
                "id": transition.get("id", ""),
                "from": from_state,
                "to": transition.get("to", ""),
                "priority": transition.get("priority", 10),
                "conditionMethod": f"Can{to_pascal_case(transition.get('id'), f'Transition{index + 1}')}",
                "userFile": f"{user_directory}/{class_name}.{file_prefix}.cs",
            }
        )

    transitions_by_from: dict[str, list[dict[str, Any]]] = {}
    for transition in transition_contracts:
        transitions_by_from.setdefault(transition.get("from", ""), []).append(transition)

    states = []
    user_files = []
    for state in normalized["states"]:
        method_prefix = state_prefix_by_id.get(state.get("id", ""), "State")
        user_file = f"{user_directory}/{class_name}.{method_prefix}.cs"
        outgoing_transitions = transitions_by_from.get(state.get("id", ""), [])
        states.append(
            {
                "id": state.get("id", ""),
                "methodPrefix": method_prefix,
                "userFile": user_file,
                "enterMethod": f"Enter{method_prefix}",
                "tickMethod": f"Tick{method_prefix}",
                "exitMethod": f"Exit{method_prefix}",
                "transitionMethods": [transition["conditionMethod"] for transition in outgoing_transitions],
            }
        )
        user_files.append(
            {
                "kind": "state",
                "stateId": state.get("id", ""),
                "file": user_file,
                "stateMethods": [
                    f"Enter{method_prefix}",
                    f"Tick{method_prefix}",
                    f"Exit{method_prefix}",
                ],
                "transitionMethods": [transition["conditionMethod"] for transition in outgoing_transitions],
            }
        )

    global_transitions = transitions_by_from.get("*", [])
    if global_transitions:
        user_files.append(
            {
                "kind": "globalTransitions",
                "file": f"{user_directory}/{class_name}.AnyState.cs",
                "transitionMethods": [transition["conditionMethod"] for transition in global_transitions],
            }
        )

    return compact(
        {
            "mode": "two-layer-partial",
            "language": "unity-csharp",
            "namespace": "Game.AI.Generated",
            "className": class_name,
            "startState": normalized["states"][0]["id"] if normalized["states"] else "",
            "generatedFile": f"Assets/Scripts/AI/Generated/{class_name}.generated.cs",
            "userDirectory": user_directory,
            "userFilePattern": f"{class_name}.{{StateMethodPrefix}}.cs",
            "userFiles": user_files,
            "runtimeModel": "Generated partial owns the state machine loop; user partial files split state behavior and transition predicates by state card.",
            "generatedLayerResponsibilities": [
                "Hold current state id and elapsed seconds for the active state.",
                "Call Enter/Tick/Exit methods on the user partial.",
                "Evaluate global transitions first, then current-state transitions by descending priority.",
                "Change state and reset StateElapsedSeconds when a transition passes.",
                "Expose CurrentStateId and StateElapsedSeconds to the user partial.",
            ],
            "userLayerResponsibilities": [
                "Use the same partial class across all user implementation files.",
                "Create one user partial file per state card.",
                "In each state file, implement that state's Enter/Tick/Exit methods and outgoing transition predicates.",
                "Put global Any State transition predicates in the AnyState user partial file.",
                "Use existing project movement, targeting, random, animation, and data components.",
                "Do not edit the generated file by hand.",
            ],
            "states": states,
            "transitions": transition_contracts,
        }
    )


def make_issue(severity: str, code: str, path: str, message: str) -> dict[str, str]:
    return {"severity": severity, "code": code, "path": path, "message": message}


def check_duplicates(items: list[dict[str, Any]], label: str, issues: list[dict[str, str]]) -> None:
    seen: set[str] = set()
    duplicates: set[str] = set()
    for item in items:
        item_id = str(item.get("id") or "").strip()
        if not item_id:
            continue
        if item_id in seen:
            duplicates.add(item_id)
        seen.add(item_id)
    for item_id in sorted(duplicates):
        issues.append(make_issue("error", f"{label}.duplicate_id", label, f"`{item_id}` 重复。"))


def validate_basic(project: dict[str, Any]) -> dict[str, Any]:
    normalized = normalize_project(project)
    issues: list[dict[str, str]] = []
    raw_states = [item for item in as_list((project or {}).get("states")) if isinstance(item, dict)]
    raw_contacts = [item for item in as_list((project or {}).get("contacts")) if isinstance(item, dict)]
    raw_transitions = [item for item in as_list((project or {}).get("transitions")) if isinstance(item, dict)]

    check_duplicates(raw_states, "states", issues)
    check_duplicates(raw_contacts, "contacts", issues)
    check_duplicates(raw_transitions, "transitions", issues)

    state_ids = {state["id"] for state in normalized["states"] if state.get("id")}
    contact_ids = {contact["id"] for contact in normalized["contacts"] if contact.get("id")}
    incoming: dict[str, int] = {state_id: 0 for state_id in state_ids}
    outgoing: dict[str, int] = {state_id: 0 for state_id in state_ids}

    for index, state in enumerate(normalized["states"]):
        state_id = state.get("id", "")
        if not state_id:
            issues.append(make_issue("error", "state.empty_id", f"states[{index}].id", "状态 ID 不能为空。"))
        elif not ID_PATTERN.match(state_id):
            issues.append(
                make_issue("error", "state.invalid_id", f"states[{index}].id", "状态 ID 必须是英文、数字或下划线，并且不能以数字开头。")
            )
        if not state.get("behavior"):
            issues.append(make_issue("warning", "state.empty_behavior", f"states[{index}].behavior", "状态执行内容为空。"))

    for index, contact in enumerate(normalized["contacts"]):
        contact_id = contact.get("id", "")
        if not contact_id:
            issues.append(make_issue("error", "contact.empty_id", f"contacts[{index}].id", "触点 ID 不能为空。"))
        elif not ID_PATTERN.match(contact_id):
            issues.append(
                make_issue("error", "contact.invalid_id", f"contacts[{index}].id", "触点 ID 必须是英文、数字或下划线，并且不能以数字开头。")
            )

    for index, transition in enumerate(normalized["transitions"]):
        transition_id = transition.get("id", "")
        from_state = transition.get("from", "")
        to_state = transition.get("to", "")
        if not transition_id:
            issues.append(make_issue("error", "transition.empty_id", f"transitions[{index}].id", "转换 ID 不能为空。"))
        elif not ID_PATTERN.match(transition_id):
            issues.append(
                make_issue("error", "transition.invalid_id", f"transitions[{index}].id", "转换 ID 必须是英文、数字或下划线，并且不能以数字开头。")
            )
        if not from_state:
            issues.append(make_issue("error", "transition.empty_from", f"transitions[{index}].from", "转换 from 不能为空。"))
        elif from_state != "*" and from_state not in state_ids:
            issues.append(
                make_issue("error", "transition.missing_from", f"transitions[{index}].from", f"转换来源状态 `{from_state}` 不存在。")
            )
        if not to_state:
            issues.append(make_issue("error", "transition.empty_to", f"transitions[{index}].to", "转换 to 不能为空。"))
        elif to_state not in state_ids:
            issues.append(
                make_issue("error", "transition.missing_to", f"transitions[{index}].to", f"转换目标状态 `{to_state}` 不存在。")
            )
        if from_state == "*" and to_state == "dead" and transition.get("priority") != 9999:
            issues.append(
                make_issue("warning", "transition.any_dead_priority", f"transitions[{index}].priority", "`* -> dead` 应使用优先级 9999。")
            )
        if not transition.get("condition"):
            issues.append(make_issue("warning", "transition.empty_condition", f"transitions[{index}].condition", "转换条件为空。"))
        for contact_id in transition.get("requiredContacts", []):
            if contact_id not in contact_ids:
                issues.append(
                    make_issue(
                        "error",
                        "transition.missing_contact",
                        f"transitions[{index}].requiredContacts",
                        f"转换引用的触点 `{contact_id}` 不存在。",
                    )
                )
        if from_state in outgoing:
            outgoing[from_state] += 1
        if to_state in incoming:
            incoming[to_state] += 1

    for state_id in sorted(state_ids):
        if state_id == "dead":
            continue
        if incoming.get(state_id, 0) == 0 and outgoing.get(state_id, 0) == 0:
            issues.append(make_issue("warning", "state.isolated", f"states.{state_id}", f"状态 `{state_id}` 没有任何输入或输出转换。"))

    return {
        "ok": not any(issue["severity"] == "error" for issue in issues),
        "issues": issues,
        "summary": {
            "states": len(normalized["states"]),
            "contacts": len(normalized["contacts"]),
            "transitions": len(normalized["transitions"]),
            "errors": sum(1 for issue in issues if issue["severity"] == "error"),
            "warnings": sum(1 for issue in issues if issue["severity"] == "warning"),
        },
    }


def export_spec(project: dict[str, Any]) -> dict[str, Any]:
    normalized = normalize_project(project)
    state_ids = {state["id"] for state in normalized["states"] if state.get("id")}

    transitions = []
    for transition in normalized["transitions"]:
        if not transition.get("from") or not transition.get("to"):
            continue
        if transition["from"] != "*" and transition["from"] not in state_ids:
            continue
        if transition["to"] not in state_ids:
            continue
        exported = {
            "id": transition["id"],
            "from": transition["from"],
            "to": transition["to"],
            "condition": transition["condition"],
            "requiredContacts": transition.get("requiredContacts", []),
            "priority": 9999 if transition["from"] == "*" and transition["to"] == "dead" else transition["priority"],
            "codexNotes": transition.get("codexNotes", ""),
        }
        transitions.append(compact(exported))

    spec = {
        "schemaVersion": "1.0.0",
        "documentType": AI_SPEC_DOCUMENT_TYPE,
        "task": compact(normalized["task"]),
        "contacts": [compact(contact) for contact in normalized["contacts"]],
        "states": [compact(state) for state in normalized["states"]],
        "transitions": transitions,
        "codegen": build_codegen_contract(normalized, transitions),
    }
    return compact(spec)


def build_spider_style_contract_lines(codegen: dict[str, Any]) -> list[str]:
    class_name = codegen.get("className", "")
    namespace = codegen.get("namespace", "")
    generated_file = codegen.get("generatedFile", "")
    start_state = codegen.get("startState", "")
    state_methods = codegen.get("states", [])
    transition_methods = codegen.get("transitions", [])
    user_files = codegen.get("userFiles", [])

    lines: list[str] = [
        "## Required C# Shape",
        "",
        "Use the Spider sample style: one generated flow-control partial plus multiple user partial files sharing the same class.",
        "",
        "Generated flow file:",
        f"- Exact file: `{generated_file}`",
        f"- Exact type: `{namespace}.{class_name}`",
        "- Inherits `UnityEngine.MonoBehaviour`.",
        "- Uses `public partial class`, not nested state classes.",
        "- May be overwritten on every graph export.",
        "- Contains only deterministic flow plumbing: state IDs, start state, current state, elapsed time, Tick, transition registration, priority selection, state switching, and calls into user methods.",
        "- Must not contain gameplay behavior such as movement, damage, animation, target lookup, or random movement decisions.",
        "- Should expose `CurrentStateId`, `StateElapsedSeconds`, and `Owner => gameObject`.",
        "- Should declare `partial void OnStateMachineAwake();` and call it from `Awake()` before initialization.",
        f"- Start state must be `{start_state}`.",
        "- Use `Mathf.Max(0f, deltaTime)` before adding elapsed time.",
        "- Evaluate global `from: \"*\"` transitions before state Tick and again after state Tick.",
        "- Evaluate current-state transitions after state Tick, choosing the highest priority passing transition.",
        "- `SetState(string stateId)` should ignore empty, same, or unknown state IDs.",
        "",
        "Generated flow skeleton:",
        "",
        "```csharp",
        "using System;",
        "using UnityEngine;",
        "",
        f"namespace {namespace}",
        "{",
        "    [DisallowMultipleComponent]",
        f"    public partial class {class_name} : MonoBehaviour",
        "    {",
        "        // public const string <StatePrefix>StateId = \"<state_id>\";",
        "        // private const string StartStateId = <StartStatePrefix>StateId;",
        "        // private TransitionDefinition[] _transitions;",
        "        // partial void OnStateMachineAwake();",
        "        // public string CurrentStateId { get; private set; }",
        "        // public float StateElapsedSeconds { get; private set; }",
        "        // public GameObject Owner => gameObject;",
        "        // Awake -> OnStateMachineAwake -> InitializeStateMachine",
        "        // Update -> Tick(Time.deltaTime)",
        "        // Tick -> global transitions -> state tick -> global transitions -> current-state transitions",
        "        // Enter/Tick/Exit switch statements call user partial methods.",
        "    }",
        "}",
        "```",
        "",
        "User partial files:",
        "- Use the exact files listed in `codegen.userFiles`; do not merge them into one user file.",
        f"- Every user file must declare the same namespace `{namespace}` and `public partial class {class_name}`.",
        "- State files contain that state card's `Enter*`, `Tick*(float deltaTime)`, `Exit*`, and outgoing `Can*` transition predicates.",
        "- The shared/base user partial may hold serialized references and helper properties used by several state files.",
        "- If a user file already exists, preserve existing method bodies. Only add missing methods, fields, or helpers needed by the new graph.",
        "- Do not edit generated flow code by hand inside user files.",
        "",
    ]

    if user_files:
        lines.extend(["User file ownership:", ""])
        for user_file in user_files:
            label = f"state `{user_file.get('stateId')}`" if user_file.get("stateId") else "global Any State transitions"
            state_methods_text = ", ".join(f"`{method}`" for method in user_file.get("stateMethods", [])) or "none"
            transition_methods_text = ", ".join(f"`{method}`" for method in user_file.get("transitionMethods", [])) or "none"
            lines.append(
                f"- `{user_file.get('file')}` owns {label}; state methods: {state_methods_text}; "
                f"transition predicates: {transition_methods_text}"
            )
        lines.append("")

    if state_methods:
        lines.extend(["Required state method signatures:", ""])
        for state in state_methods:
            lines.extend(
                [
                    f"- In `{state.get('userFile', '')}`:",
                    f"  - `private void {state.get('enterMethod')}()`",
                    f"  - `private void {state.get('tickMethod')}(float deltaTime)`",
                    f"  - `private void {state.get('exitMethod')}()`",
                ]
            )
        lines.append("")

    if transition_methods:
        lines.extend(["Required transition predicate signatures:", ""])
        for transition in transition_methods:
            lines.append(
                f"- In `{transition.get('userFile', '')}`: "
                f"`private bool {transition.get('conditionMethod')}()` for "
                f"`{transition.get('from')}` -> `{transition.get('to')}`, priority {transition.get('priority')}"
            )
        lines.append("")

    return lines


def generate_prompt(project: dict[str, Any]) -> str:
    spec = export_spec(project)
    task = spec.get("task", {})
    contacts = spec.get("contacts", [])
    states = spec.get("states", [])
    transitions = spec.get("transitions", [])
    codegen = spec.get("codegen", {})
    state_methods = codegen.get("states", [])
    transition_methods = codegen.get("transitions", [])
    user_files = codegen.get("userFiles", [])

    transitions_by_from: dict[str, list[dict[str, Any]]] = {}
    for transition in transitions:
        transitions_by_from.setdefault(transition.get("from", ""), []).append(transition)

    lines: list[str] = [
        "# Unity AI State Machine Specification",
        "",
        "## Target",
        "",
        f"- Task: {task.get('title', '')}",
        f"- Target object: {task.get('targetObject', '')}",
        f"- Target module: {task.get('targetModule', '')}",
        "",
        "## Goal",
        "",
        str(task.get("goal", "")),
        "",
        "## Output Architecture",
        "",
        "Generate a direct two-layer Unity C# state machine.",
        "",
        "Generated layer:",
        f"- File: `{codegen.get('generatedFile', '')}`",
        f"- Class: `{codegen.get('namespace', '')}.{codegen.get('className', '')}`",
        "- This file owns state registration, the active state, state elapsed time, Tick flow, transition priority, global transitions, and state changes.",
        "- This file is safe to overwrite from the graph.",
        "",
        "User implementation layer:",
        f"- Directory: `{codegen.get('userDirectory', '')}`",
        f"- File pattern: `{codegen.get('userFilePattern', '')}`",
        f"- Same partial class in every user file: `{codegen.get('className', '')}`",
        "- One state card maps to one user partial `.cs` file.",
        "- Each state file owns that state's Enter/Tick/Exit methods and outgoing transition predicates.",
        "- Any State / global transition predicates belong in the `AnyState` user partial file.",
        "- If a user file already exists, preserve existing method bodies and only add missing methods.",
        "",
        "Do not generate a separate `StateMachineRunner`, `IStateMachineDefinitionProvider`, `IAiAction`, or `IAiCondition` layer for this export unless the target Unity project already requires that pattern.",
        "Default to the direct Spider-style partial `MonoBehaviour` implementation.",
        "",
        "Generated context exposed to user methods:",
        "- `CurrentStateId`",
        "- `StateElapsedSeconds`",
        "- `Owner` / current GameObject reference if available",
        "",
        "Required user partial files:",
        "",
    ]

    if user_files:
        for user_file in user_files:
            label = f"State `{user_file.get('stateId')}`" if user_file.get("stateId") else "Global / Any State transitions"
            owned_state_methods = ", ".join(f"`{method}`" for method in user_file.get("stateMethods", [])) or "none"
            owned_transition_methods = ", ".join(f"`{method}`" for method in user_file.get("transitionMethods", [])) or "none"
            lines.append(
                f"- `{user_file.get('file')}`: {label}; state methods: {owned_state_methods}; "
                f"transition predicates: {owned_transition_methods}"
            )
    else:
        lines.append("- 无")

    lines.extend(["", "Required user state methods:", ""])
    if state_methods:
        for state in state_methods:
            lines.append(
                f"- State `{state.get('id')}` in `{state.get('userFile', '')}`: `{state.get('enterMethod')}()`, "
                f"`{state.get('tickMethod')}(float deltaTime)`, `{state.get('exitMethod')}()`"
            )
    else:
        lines.append("- 无")

    lines.extend(["", "Required user transition methods:", ""])
    if transition_methods:
        for transition in transition_methods:
            lines.append(
                f"- Transition `{transition.get('id')}`: `{transition.get('conditionMethod')}()` returns bool; "
                f"{transition.get('from')} -> {transition.get('to')}; priority {transition.get('priority')}; "
                f"file `{transition.get('userFile', '')}`"
            )
    else:
        lines.append("- 无")

    lines.extend([""])
    lines.extend(build_spider_style_contract_lines(codegen))

    lines.extend(["", "## Required Project Scan", ""])
    lines.extend(f"- {item}" for item in task.get("projectScanHints", []))
    lines.extend(["", "## Contacts", "", "Contacts are read-only touch points used by transition conditions.", ""])

    for group_id, group_title in (("external", "External Contacts"), ("internal", "Internal Contacts")):
        grouped = [contact for contact in contacts if contact.get("group", "external") == group_id]
        if not grouped:
            continue
        lines.extend([f"### {group_title}", ""])
        for contact in grouped:
            interface = f" / {contact.get('suggestedInterface')}" if contact.get("suggestedInterface") else ""
            note = f" ({contact.get('name')})" if contact.get("name") else ""
            lines.append(f"- `{contact.get('id')}`{note}{interface}")
            if contact.get("description"):
                lines.append(f"  Description: {contact.get('description')}")
            if contact.get("returnValue"):
                lines.append(f"  Return: {contact.get('returnValue')}")
        lines.append("")

    lines.extend(["## States", ""])
    for state in states:
        state_note = f" - {state.get('name')}" if state.get("name") else ""
        lines.extend(
            [
                f"### `{state.get('id')}`{state_note}",
                "",
                "Responsibility:",
                str(state.get("purpose", "")),
                "",
                "Execution:",
            ]
        )
        behavior = state.get("behavior", [])
        if behavior:
            lines.extend(f"- {item}" for item in behavior)
        else:
            lines.append("- 无")
        lines.extend(["", "Transitions:"])
        outgoing = transitions_by_from.get(state.get("id", ""), [])
        if outgoing:
            for transition in outgoing:
                contact_text = ", ".join(transition.get("requiredContacts", [])) or "none"
                lines.append(
                    f"- To {transition.get('to')}: {transition.get('condition', '')} "
                    f"(priority: {transition.get('priority')}; contacts: {contact_text})"
                )
        else:
            lines.append("- 无")
        if state.get("codexNotes"):
            lines.extend(["", "Codex Notes:", str(state.get("codexNotes"))])
        lines.append("")

    any_transitions = transitions_by_from.get("*", [])
    if any_transitions:
        lines.extend(["## Global Transitions", ""])
        for transition in any_transitions:
            contact_text = ", ".join(transition.get("requiredContacts", [])) or "none"
            lines.append(
                f"- To {transition.get('to')}: {transition.get('condition', '')} "
                f"(priority: {transition.get('priority')}; contacts: {contact_text})"
            )
        lines.append("")

    lines.extend(["## Transition Index", ""])
    for transition in transitions:
        contact_text = ", ".join(transition.get("requiredContacts", [])) or "none"
        lines.append(
            f"- `{transition.get('id')}`: {transition.get('from')} -> {transition.get('to')}; "
            f"condition: {transition.get('condition', '')}; contacts: {contact_text}; priority: {transition.get('priority')}"
        )

    lines.extend(["", "## Implementation Requirements", ""])
    lines.extend(f"- {item}" for item in task.get("implementationRequirements", []))
    lines.extend(
        [
            "",
            "## Execution Instructions For Codex",
            "",
            "- First audit the graph before code generation.",
            "- Before editing, inspect the existing Unity project structure and report planned file changes.",
            "- Prefer existing project conventions and movement/targeting services over new abstractions.",
            f"- Generate the overwriteable flow-control partial in `{codegen.get('generatedFile', '')}`.",
            "- Create or update the user partial files listed in `codegen.userFiles` without overwriting existing user method bodies.",
            "- Keep each state card's behavior and outgoing transition predicates in that state's user partial file.",
            "- Keep Any State / global transition predicates in the `AnyState` user partial file.",
            "- The generated layer should call user methods directly; users only implement state methods and transition bool methods.",
            "- Keep state behavior readable and isolated.",
            "- Do not make broad unrelated refactors.",
            "",
            "## Machine Readable JSON",
            "",
            "```json",
            json.dumps(spec, ensure_ascii=False, indent=2),
            "```",
        ]
    )
    return "\n".join(lines).strip() + "\n"
