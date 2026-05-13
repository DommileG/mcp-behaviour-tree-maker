from __future__ import annotations

import json
import os
import re
from copy import deepcopy
from pathlib import Path
from typing import Any

from mcp.server.fastmcp import FastMCP

PROJECT_EXTENSION = ".ai-state-project.json"
ID_PATTERN = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")
PROJECT_ID_PATTERN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.-]*$")
DEFAULT_SEARCH_TERMS = ["Enemy", "Creature", "StateMachine", "Animator", "Movement", "Health"]

mcp = FastMCP("unity_ai_state_graph")


def repo_root() -> Path:
    return Path(__file__).resolve().parents[3]


def projects_dir() -> Path:
    configured = os.environ.get("AI_STATE_PROJECTS_DIR")
    if configured:
        return Path(configured).expanduser().resolve()
    return repo_root() / "projects"


def default_unity_project_path() -> Path:
    configured = os.environ.get("UNITY_PROJECT_PATH")
    if configured:
        return Path(configured).expanduser().resolve()
    return repo_root() / "unity"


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


def normalize_project(project: dict[str, Any]) -> dict[str, Any]:
    source = deepcopy(project or {})
    task = source.get("task") if isinstance(source.get("task"), dict) else {}
    normalized: dict[str, Any] = {
        "schemaVersion": str(source.get("schemaVersion") or "1.0.0"),
        "documentType": "unity-ai-state-project",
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
        normalized["contacts"].append({
            "id": str(contact.get("id") or "").strip(),
            "name": str(contact.get("name") or "").strip(),
            "group": "internal" if contact.get("group") == "internal" else "external",
            "description": str(contact.get("description") or "").strip(),
            "returnValue": str(contact.get("returnValue") or "").strip(),
            "suggestedInterface": str(contact.get("suggestedInterface") or "").strip(),
        })

    for state in as_list(source.get("states")):
        if not isinstance(state, dict):
            continue
        normalized["states"].append({
            "id": str(state.get("id") or "").strip(),
            "name": str(state.get("name") or "").strip(),
            "purpose": str(state.get("purpose") or "").strip(),
            "behavior": as_string_list(state.get("behavior")),
            "codexNotes": str(state.get("codexNotes") or "").strip(),
        })

    for transition in as_list(source.get("transitions")):
        if not isinstance(transition, dict):
            continue
        from_state = str(transition.get("from") or "").strip()
        to_state = str(transition.get("to") or "").strip()
        try:
            priority = int(transition.get("priority"))
        except (TypeError, ValueError):
            priority = 10
        if from_state == "*" and to_state == "dead":
            priority = 9999
        normalized["transitions"].append({
            "id": str(transition.get("id") or "").strip(),
            "from": from_state,
            "to": to_state,
            "condition": str(transition.get("condition") or "").strip(),
            "requiredContacts": as_string_list(transition.get("requiredContacts", transition.get("requiredData"))),
            "priority": priority,
            "codexNotes": str(transition.get("codexNotes") or "").strip(),
        })

    if isinstance(source.get("ui"), dict):
        normalized["ui"] = source["ui"]

    normalized["contacts"] = dedupe_by_id(normalized["contacts"])
    normalized["states"] = dedupe_by_id(normalized["states"])
    normalized["transitions"] = dedupe_by_id(normalized["transitions"])
    return normalized


def build_codegen_contract(project: dict[str, Any], transitions: list[dict[str, Any]] | None = None) -> dict[str, Any]:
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
    states = []
    for index, state in enumerate(normalized["states"]):
        method_prefix = to_pascal_case(state.get("id") or state.get("name"), f"State{index + 1}")
        states.append({
            "id": state.get("id", ""),
            "methodPrefix": method_prefix,
            "enterMethod": f"Enter{method_prefix}",
            "tickMethod": f"Tick{method_prefix}",
            "exitMethod": f"Exit{method_prefix}",
        })

    return compact({
        "mode": "two-layer-partial",
        "language": "unity-csharp",
        "namespace": "Game.AI.Generated",
        "className": class_name,
        "startState": normalized["states"][0]["id"] if normalized["states"] else "",
        "generatedFile": f"Assets/Scripts/AI/Generated/{class_name}.generated.cs",
        "userFile": f"Assets/Scripts/AI/User/{class_name}.cs",
        "runtimeModel": "Generated partial owns the state machine loop; user partial owns state behavior and transition predicates.",
        "generatedLayerResponsibilities": [
            "Hold current state id and elapsed seconds for the active state.",
            "Call Enter/Tick/Exit methods on the user partial.",
            "Evaluate global transitions first, then current-state transitions by descending priority.",
            "Change state and reset StateElapsedSeconds when a transition passes.",
            "Expose CurrentStateId and StateElapsedSeconds to the user partial.",
        ],
        "userLayerResponsibilities": [
            "Implement each state Enter/Tick/Exit method.",
            "Implement each transition condition method as a bool predicate.",
            "Use existing project movement, targeting, random, animation, and data components.",
            "Do not edit the generated file by hand.",
        ],
        "states": states,
        "transitions": [
            {
                "id": transition.get("id", ""),
                "from": transition.get("from", ""),
                "to": transition.get("to", ""),
                "priority": transition.get("priority", 10),
                "conditionMethod": f"Can{to_pascal_case(transition.get('id'), f'Transition{index + 1}')}",
            }
            for index, transition in enumerate(transitions)
        ],
    })


def safe_project_path(project_id: str) -> Path:
    if not PROJECT_ID_PATTERN.match(project_id):
        raise ValueError("project_id 只能包含英文、数字、下划线、点和短横线，并且不能以符号开头。")
    directory = projects_dir()
    path = (directory / f"{project_id}{PROJECT_EXTENSION}").resolve()
    if directory.resolve() not in path.parents:
        raise ValueError("project_id 不能跳出工程目录。")
    return path


def load_project_by_ref(project_id: str | None = None, path: str | None = None) -> dict[str, Any]:
    if path:
        project_path = Path(path).expanduser().resolve()
    elif project_id:
        project_path = safe_project_path(project_id)
    else:
        project_files = sorted(projects_dir().glob(f"*{PROJECT_EXTENSION}"))
        if not project_files:
            raise FileNotFoundError("projects 目录下没有工程文件。请先在 WebUI 点击“保存服务”。")
        project_path = project_files[0]

    with project_path.open("r", encoding="utf-8") as file:
        return normalize_project(json.load(file))


def save_project(project_id: str, project: dict[str, Any]) -> dict[str, Any]:
    path = safe_project_path(project_id)
    path.parent.mkdir(parents=True, exist_ok=True)
    normalized = normalize_project(project)
    with path.open("w", encoding="utf-8") as file:
        json.dump(normalized, file, ensure_ascii=False, indent=2)
        file.write("\n")
    return {"projectId": project_id, "path": str(path), "project": normalized}


def export_ai_spec_from_project(project: dict[str, Any]) -> dict[str, Any]:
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
        transitions.append(compact({
            "id": transition["id"],
            "from": transition["from"],
            "to": transition["to"],
            "condition": transition["condition"],
            "requiredContacts": transition.get("requiredContacts", []),
            "priority": 9999 if transition["from"] == "*" and transition["to"] == "dead" else transition["priority"],
            "codexNotes": transition.get("codexNotes", ""),
        }))

    return compact({
        "schemaVersion": "1.0.0",
        "documentType": "unity-ai-codex-spec",
        "task": normalized["task"],
        "contacts": normalized["contacts"],
        "states": normalized["states"],
        "transitions": transitions,
        "codegen": build_codegen_contract(normalized, transitions),
    })


def validate_project_dict(project: dict[str, Any]) -> dict[str, Any]:
    normalized = normalize_project(project)
    issues: list[dict[str, str]] = []
    state_ids = {state["id"] for state in normalized["states"] if state.get("id")}
    contact_ids = {contact["id"] for contact in normalized["contacts"] if contact.get("id")}

    for group_key in ("states", "contacts", "transitions"):
        seen: set[str] = set()
        for item in as_list(project.get(group_key)):
            if not isinstance(item, dict):
                continue
            item_id = str(item.get("id") or "").strip()
            if item_id and item_id in seen:
                issues.append({"severity": "error", "code": f"{group_key}.duplicate_id", "message": f"`{item_id}` 重复。"})
            seen.add(item_id)

    for state in normalized["states"]:
        if not state["id"] or not ID_PATTERN.match(state["id"]):
            issues.append({"severity": "error", "code": "state.invalid_id", "message": f"状态 ID 非法：{state['id']}"})
        if not state.get("behavior"):
            issues.append({"severity": "warning", "code": "state.empty_behavior", "message": f"状态 `{state['id']}` 没有执行内容。"})

    for contact in normalized["contacts"]:
        if not contact["id"] or not ID_PATTERN.match(contact["id"]):
            issues.append({"severity": "error", "code": "contact.invalid_id", "message": f"触点 ID 非法：{contact['id']}"})

    for transition in normalized["transitions"]:
        if not transition["id"] or not ID_PATTERN.match(transition["id"]):
            issues.append({"severity": "error", "code": "transition.invalid_id", "message": f"转换 ID 非法：{transition['id']}"})
        if transition["from"] != "*" and transition["from"] not in state_ids:
            issues.append({"severity": "error", "code": "transition.missing_from", "message": f"转换 `{transition['id']}` 的 from 不存在：{transition['from']}"})
        if transition["to"] and transition["to"] not in state_ids:
            issues.append({"severity": "error", "code": "transition.missing_to", "message": f"转换 `{transition['id']}` 的 to 不存在：{transition['to']}"})
        if not transition["to"]:
            issues.append({"severity": "error", "code": "transition.empty_to", "message": f"转换 `{transition['id']}` 未连接目标状态。"})
        for contact_id in transition.get("requiredContacts", []):
            if contact_id not in contact_ids:
                issues.append({"severity": "error", "code": "transition.missing_contact", "message": f"转换 `{transition['id']}` 引用了不存在的触点：{contact_id}"})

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


def generate_prompt_from_project(project: dict[str, Any]) -> str:
    spec = export_ai_spec_from_project(project)
    task = spec.get("task", {})
    codegen = spec.get("codegen", {})
    state_methods = codegen.get("states", [])
    transition_methods = codegen.get("transitions", [])
    lines = [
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
        "- Owns state registration, active state, elapsed time, Tick flow, transition priority, global transitions, and state changes.",
        "- Safe to overwrite from the graph.",
        "",
        "User implementation layer:",
        f"- File: `{codegen.get('userFile', '')}`",
        f"- Same partial class: `{codegen.get('className', '')}`",
        "- Users only implement state behavior and transition bool predicates.",
        "- Preserve existing user method bodies and only add missing methods.",
        "",
        "Do not generate a separate IAiAction / IAiCondition component layer for this export unless the target Unity project already requires that pattern.",
        "",
        "Required user state methods:",
        "",
    ]
    if state_methods:
        for state in state_methods:
            lines.append(
                f"- State `{state.get('id')}`: `{state.get('enterMethod')}()`, "
                f"`{state.get('tickMethod')}(float deltaTime)`, `{state.get('exitMethod')}()`"
            )
    else:
        lines.append("- 无")
    lines.extend(["", "Required user transition methods:", ""])
    if transition_methods:
        for transition in transition_methods:
            lines.append(
                f"- Transition `{transition.get('id')}`: `{transition.get('conditionMethod')}()` returns bool; "
                f"{transition.get('from')} -> {transition.get('to')}; priority {transition.get('priority')}"
            )
    else:
        lines.append("- 无")

    lines.extend([
        "",
        "## Execution Instructions For Codex",
        "",
        "- Before editing, inspect the existing Unity project structure and report planned file changes.",
        "- Prefer existing project conventions and movement/targeting services over new abstractions.",
        f"- Generate the overwriteable flow-control partial in `{codegen.get('generatedFile', '')}`.",
        f"- Create or update the user partial in `{codegen.get('userFile', '')}` without overwriting existing user method bodies.",
        "- The generated layer should call user methods directly; users only implement state methods and transition bool methods.",
        "- Do not make broad unrelated refactors.",
        "",
        "## Machine Readable JSON",
        "",
        "```json",
        json.dumps(spec, ensure_ascii=False, indent=2),
        "```",
    ])
    return "\n".join(lines).strip() + "\n"


def resolve_unity_path(unity_project_path: str | None = None) -> Path:
    path = Path(unity_project_path).expanduser().resolve() if unity_project_path else default_unity_project_path()
    if not path.exists():
        raise FileNotFoundError(f"Unity 项目路径不存在：{path}")
    return path


def relative(path: Path, root: Path) -> str:
    return str(path.resolve().relative_to(root.resolve()))


def iter_csharp_files(root: Path, max_files: int = 5000) -> list[Path]:
    ignored = {"Library", "Temp", "Obj", "Build", "Builds", "Logs", "UserSettings", ".git", ".vs", ".vscode"}
    result: list[Path] = []
    for current_root, dirs, files in os.walk(root):
        dirs[:] = [item for item in dirs if item not in ignored and not item.startswith(".")]
        for file_name in files:
            if file_name.endswith(".cs"):
                result.append(Path(current_root) / file_name)
                if len(result) >= max_files:
                    return result
    return result


def get_path_by_json_pointer(root: Any, pointer: str) -> tuple[Any, str | int]:
    if not pointer.startswith("/"):
        raise ValueError("JSON Patch path 必须以 / 开头。")
    parts = [part.replace("~1", "/").replace("~0", "~") for part in pointer.strip("/").split("/") if part != ""]
    cursor = root
    for part in parts[:-1]:
        if isinstance(cursor, list):
            cursor = cursor[int(part)]
        else:
            cursor = cursor[part]
    last = parts[-1] if parts else ""
    return cursor, last


def apply_json_patch(project: dict[str, Any], patches: list[dict[str, Any]]) -> dict[str, Any]:
    next_project = deepcopy(project)
    for patch in patches:
        op = patch.get("op")
        parent, key = get_path_by_json_pointer(next_project, str(patch.get("path", "")))
        if op in {"add", "replace"}:
            value = patch.get("value")
            if isinstance(parent, list):
                if key == "-":
                    parent.append(value)
                else:
                    index = int(key)
                    if op == "add":
                        parent.insert(index, value)
                    else:
                        parent[index] = value
            else:
                parent[str(key)] = value
        elif op == "remove":
            if isinstance(parent, list):
                del parent[int(key)]
            else:
                parent.pop(str(key), None)
        else:
            raise ValueError(f"暂不支持 JSON Patch op：{op}")
    return normalize_project(next_project)


@mcp.tool()
def list_state_projects() -> dict[str, Any]:
    """List saved WebUI state graph project files."""
    directory = projects_dir()
    if not directory.exists():
        return {"projects": [], "projectsDir": str(directory)}
    return {
        "projectsDir": str(directory),
        "projects": [
            {"projectId": path.name[: -len(PROJECT_EXTENSION)], "path": str(path)}
            for path in sorted(directory.glob(f"*{PROJECT_EXTENSION}"))
        ],
    }


@mcp.tool()
def get_current_project(project_id: str | None = None, path: str | None = None) -> dict[str, Any]:
    """Read a full state graph project JSON. Defaults to the first saved project."""
    return {"project": load_project_by_ref(project_id, path)}


@mcp.tool()
def export_current_ai_spec(project_id: str | None = None, path: str | None = None) -> dict[str, Any]:
    """Export compact AI/Codex JSON without UI layout metadata."""
    project = load_project_by_ref(project_id, path)
    return {"spec": export_ai_spec_from_project(project)}


@mcp.tool()
def export_current_prompt(project_id: str | None = None, path: str | None = None) -> dict[str, str]:
    """Export a Codex prompt containing the compact machine-readable spec."""
    project = load_project_by_ref(project_id, path)
    return {"prompt": generate_prompt_from_project(project)}


@mcp.tool()
def validate_project(project_id: str | None = None, path: str | None = None) -> dict[str, Any]:
    """Run mechanical validation for a state graph project."""
    project = load_project_by_ref(project_id, path)
    return validate_project_dict(project)


@mcp.tool()
def patch_project(project_id: str, patches: list[dict[str, Any]]) -> dict[str, Any]:
    """Apply JSON Patch operations to a saved state graph project, then save it."""
    project = load_project_by_ref(project_id=project_id)
    patched = apply_json_patch(project, patches)
    saved = save_project(project_id, patched)
    return {"ok": True, **saved, "validation": validate_project_dict(saved["project"])}


@mcp.tool()
def replace_project(project_id: str, project: dict[str, Any]) -> dict[str, Any]:
    """Replace a saved state graph project JSON. Use after Codex has intentionally rewritten the graph."""
    saved = save_project(project_id, project)
    return {"ok": True, **saved, "validation": validate_project_dict(saved["project"])}


@mcp.tool()
def scan_unity_project(unity_project_path: str | None = None) -> dict[str, Any]:
    """Read high-level Unity project structure without modifying Unity files."""
    root = resolve_unity_path(unity_project_path)
    manifest = root / "Packages" / "manifest.json"
    scripts = iter_csharp_files(root)
    top_dirs = sorted([item.name for item in root.iterdir() if item.is_dir()])[:80]
    return {
        "unityProjectPath": str(root),
        "manifestFound": manifest.exists(),
        "manifestPath": str(manifest) if manifest.exists() else "",
        "topDirectories": top_dirs,
        "scriptCount": len(scripts),
        "sampleScripts": [relative(path, root) for path in scripts[:80]],
    }


@mcp.tool()
def search_unity_scripts(query: str, unity_project_path: str | None = None, max_results: int = 80) -> dict[str, Any]:
    """Search C# scripts in a Unity project. This is read-only."""
    root = resolve_unity_path(unity_project_path)
    query_lower = query.lower()
    results: list[dict[str, Any]] = []
    for path in iter_csharp_files(root):
        try:
            lines = path.read_text(encoding="utf-8", errors="ignore").splitlines()
        except OSError:
            continue
        for line_number, line in enumerate(lines, start=1):
            if query_lower in line.lower():
                results.append({
                    "path": relative(path, root),
                    "line": line_number,
                    "preview": line.strip()[:240],
                })
                if len(results) >= max_results:
                    return {"query": query, "results": results, "truncated": True}
    return {"query": query, "results": results, "truncated": False}


@mcp.tool()
def read_unity_files(paths: list[str], unity_project_path: str | None = None, max_chars_per_file: int = 12000) -> dict[str, Any]:
    """Read selected Unity project files by relative path. This is read-only."""
    root = resolve_unity_path(unity_project_path)
    files = []
    for item in paths:
        path = (root / item).resolve()
        if root not in path.parents and path != root:
            files.append({"path": item, "error": "path escapes unity project"})
            continue
        if not path.exists() or not path.is_file():
            files.append({"path": item, "error": "file not found"})
            continue
        text = path.read_text(encoding="utf-8", errors="ignore")
        files.append({
            "path": relative(path, root),
            "content": text[:max_chars_per_file],
            "truncated": len(text) > max_chars_per_file,
        })
    return {"files": files}


@mcp.tool()
def build_unity_codegen_context(
    project_id: str | None = None,
    unity_project_path: str | None = None,
    search_terms: list[str] | None = None,
) -> dict[str, Any]:
    """Build a read-only context pack for Codex to generate Unity state machine code."""
    project = load_project_by_ref(project_id=project_id)
    spec = export_ai_spec_from_project(project)
    root = resolve_unity_path(unity_project_path)
    scan = scan_unity_project(str(root))
    terms = search_terms or DEFAULT_SEARCH_TERMS
    searches = [search_unity_scripts(term, str(root), 20) for term in terms]
    target = normalize_id(spec.get("task", {}).get("targetObject") or spec.get("task", {}).get("title") or "ai_state")
    suggested_folder = f"Assets/Scripts/AI/{target}"
    return {
        "project": compact(project),
        "spec": spec,
        "prompt": generate_prompt_from_project(project),
        "unity": scan,
        "searches": searches,
        "suggestedOutput": {
            "rootFolder": suggested_folder,
            "statesFolder": f"{suggested_folder}/States",
            "contactsFolder": f"{suggested_folder}/Contacts",
        },
        "boundary": "MCP 只提供上下文和状态机工程 JSON；Unity 文件由 Codex 根据用户确认自行编辑。",
    }


if __name__ == "__main__":
    mcp.run()
