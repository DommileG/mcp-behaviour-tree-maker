from __future__ import annotations

import json
import os
from copy import deepcopy
from pathlib import Path
from typing import Any

from mcp.server.fastmcp import FastMCP
from state_graph_core import (
    PROJECT_EXTENSION,
    PROJECT_ID_PATTERN,
    compact,
    export_spec,
    generate_prompt,
    normalize_id,
    normalize_project,
    validate_basic,
)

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
    return {"spec": export_spec(project)}


@mcp.tool()
def export_current_prompt(project_id: str | None = None, path: str | None = None) -> dict[str, str]:
    """Export a Codex prompt containing the compact machine-readable spec."""
    project = load_project_by_ref(project_id, path)
    return {"prompt": generate_prompt(project)}


@mcp.tool()
def validate_project(project_id: str | None = None, path: str | None = None) -> dict[str, Any]:
    """Run mechanical validation for a state graph project."""
    project = load_project_by_ref(project_id, path)
    return validate_basic(project)


@mcp.tool()
def patch_project(project_id: str, patches: list[dict[str, Any]]) -> dict[str, Any]:
    """Apply JSON Patch operations to a saved state graph project, then save it."""
    project = load_project_by_ref(project_id=project_id)
    patched = apply_json_patch(project, patches)
    saved = save_project(project_id, patched)
    return {"ok": True, **saved, "validation": validate_basic(saved["project"])}


@mcp.tool()
def replace_project(project_id: str, project: dict[str, Any]) -> dict[str, Any]:
    """Replace a saved state graph project JSON. Use after Codex has intentionally rewritten the graph."""
    saved = save_project(project_id, project)
    return {"ok": True, **saved, "validation": validate_basic(saved["project"])}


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
                results.append(
                    {
                        "path": relative(path, root),
                        "line": line_number,
                        "preview": line.strip()[:240],
                    }
                )
                if len(results) >= max_results:
                    return {"query": query, "results": results, "truncated": True}
    return {"query": query, "results": results, "truncated": False}


@mcp.tool()
def read_unity_files(
    paths: list[str],
    unity_project_path: str | None = None,
    max_chars_per_file: int = 12000,
) -> dict[str, Any]:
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
        files.append(
            {
                "path": relative(path, root),
                "content": text[:max_chars_per_file],
                "truncated": len(text) > max_chars_per_file,
            }
        )
    return {"files": files}


@mcp.tool()
def build_unity_codegen_context(
    project_id: str | None = None,
    unity_project_path: str | None = None,
    search_terms: list[str] | None = None,
) -> dict[str, Any]:
    """Build a read-only context pack for Codex to generate Unity state machine code."""
    project = load_project_by_ref(project_id=project_id)
    spec = export_spec(project)
    root = resolve_unity_path(unity_project_path)
    scan = scan_unity_project(str(root))
    terms = search_terms or DEFAULT_SEARCH_TERMS
    searches = [search_unity_scripts(term, str(root), 20) for term in terms]
    target = normalize_id(spec.get("task", {}).get("targetObject") or spec.get("task", {}).get("title") or "ai_state")
    suggested_folder = f"Assets/Scripts/AI/{target}"
    return {
        "project": compact(project),
        "spec": spec,
        "prompt": generate_prompt(project),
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
