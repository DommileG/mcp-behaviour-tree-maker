# Unity AI Prompt Graph API

本地后端服务，负责保存完整工程文件，并导出精简的 Codex/AI 输入。

## 启动

```bash
cd apps/api
python -m venv .venv
source .venv/bin/activate
pip install -e .
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8787
```

## 核心约定

完整工程文件保留 UI 信息：

```text
*.ai-state-project.json
documentType: unity-ai-state-project
```

导出给 AI 的精简规格不包含 UI：

```text
documentType: unity-ai-codex-spec
```

精简导出会去掉：

- `ui`
- 空字符串、空数组、空对象
- 没有 `from` 或 `to` 的转换
- 前端临时字段

同时会强制：

- `* -> dead` 转换优先级为 `9999`

## API

```text
GET  /health
GET  /api/projects
GET  /api/projects/{project_id}
POST /api/projects
PUT  /api/projects/{project_id}
POST /api/project/normalize
POST /api/project/validate-basic
POST /api/project/export-spec
POST /api/project/export-prompt
```

默认工程保存目录是仓库根目录下的 `projects/`。可以通过环境变量覆盖：

```bash
AI_STATE_PROJECTS_DIR=/path/to/projects
```

