from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

from state_graph_core import (
    PROJECT_EXTENSION,
    PROJECT_ID_PATTERN,
    export_spec,
    generate_prompt,
    normalize_project,
    validate_basic,
)

__all__ = [
    "export_spec",
    "generate_prompt",
    "list_projects",
    "load_project",
    "normalize_project",
    "save_project",
    "validate_basic",
]


def repo_root() -> Path:
    return Path(__file__).resolve().parents[3]


def projects_dir() -> Path:
    configured = os.environ.get("AI_STATE_PROJECTS_DIR")
    if configured:
        return Path(configured).expanduser().resolve()
    return repo_root() / "projects"


def safe_project_path(project_id: str) -> Path:
    if not PROJECT_ID_PATTERN.match(project_id):
        raise ValueError("project_id 只能包含英文、数字、下划线、点和短横线，并且不能以符号开头。")
    directory = projects_dir()
    path = (directory / f"{project_id}{PROJECT_EXTENSION}").resolve()
    if directory.resolve() not in path.parents:
        raise ValueError("project_id 不能跳出工程目录。")
    return path


def list_projects() -> list[dict[str, Any]]:
    directory = projects_dir()
    if not directory.exists():
        return []
    return [
        {"id": path.name[: -len(PROJECT_EXTENSION)], "path": str(path)}
        for path in sorted(directory.glob(f"*{PROJECT_EXTENSION}"))
    ]


def load_project(project_id: str) -> dict[str, Any]:
    path = safe_project_path(project_id)
    if not path.exists():
        raise FileNotFoundError(project_id)
    with path.open("r", encoding="utf-8") as file:
        return normalize_project(json.load(file))


def save_project(project_id: str, project: dict[str, Any], overwrite: bool = True) -> dict[str, Any]:
    path = safe_project_path(project_id)
    if path.exists() and not overwrite:
        raise FileExistsError(project_id)
    path.parent.mkdir(parents=True, exist_ok=True)
    normalized = normalize_project(project)
    with path.open("w", encoding="utf-8") as file:
        json.dump(normalized, file, ensure_ascii=False, indent=2)
        file.write("\n")
    return {"id": project_id, "path": str(path), "project": normalized}
