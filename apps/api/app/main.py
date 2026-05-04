from __future__ import annotations

from typing import Any

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from .services import (
    export_spec,
    generate_prompt,
    list_projects,
    load_project,
    normalize_project,
    save_project,
    validate_basic,
)


class ProjectPayload(BaseModel):
    project: dict[str, Any] = Field(default_factory=dict)


class ProjectCreatePayload(ProjectPayload):
    projectId: str


app = FastAPI(
    title="Unity AI Prompt Graph API",
    version="0.1.0",
    description="Local API for project persistence, compact AI spec export, prompt generation, and basic schema checks.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://127.0.0.1:5173", "http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health() -> dict[str, str]:
    return {"ok": "true", "service": "unity-ai-prompt-graph-api"}


@app.get("/api/projects")
def api_list_projects() -> dict[str, Any]:
    return {"projects": list_projects()}


@app.get("/api/projects/{project_id}")
def api_get_project(project_id: str) -> dict[str, Any]:
    try:
        return {"project": load_project(project_id)}
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail="project not found") from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/projects")
def api_create_project(payload: ProjectCreatePayload) -> dict[str, Any]:
    try:
        saved = save_project(payload.projectId, payload.project, overwrite=False)
        return {"ok": True, **saved}
    except FileExistsError as exc:
        raise HTTPException(status_code=409, detail="project already exists") from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.put("/api/projects/{project_id}")
def api_save_project(project_id: str, payload: ProjectPayload) -> dict[str, Any]:
    try:
        saved = save_project(project_id, payload.project, overwrite=True)
        return {"ok": True, **saved}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/project/normalize")
def api_normalize_project(payload: ProjectPayload) -> dict[str, Any]:
    return {"project": normalize_project(payload.project)}


@app.post("/api/project/validate-basic")
def api_validate_basic(payload: ProjectPayload) -> dict[str, Any]:
    return validate_basic(payload.project)


@app.post("/api/project/export-spec")
def api_export_spec(payload: ProjectPayload) -> dict[str, Any]:
    return {"spec": export_spec(payload.project)}


@app.post("/api/project/export-prompt")
def api_export_prompt(payload: ProjectPayload) -> dict[str, str]:
    return {"prompt": generate_prompt(payload.project)}

