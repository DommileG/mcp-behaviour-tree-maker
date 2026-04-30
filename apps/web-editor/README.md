# Web Editor

当前是无构建依赖的最小 JSON 编辑器。

直接打开：

```text
apps/web-editor/index.html
```

第一版功能：

- 编辑基础状态机信息。
- 快速添加 action、condition、state、transition。
- JSON 实时预览。
- 从 JSON 应用修改。
- 下载 JSON 文件。

后续如果要做图形化拖拽，可以在这里升级为 `Vite + React + React Flow`，但 JSON Contract 不需要改变。
