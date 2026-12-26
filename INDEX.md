# MAGI 3.4 Workspace 工程

> **状态**：[长期维护]  
> **规范路径**：`/mnt/MintData1/AI/03_gongzuo_xiangmu/magi34_workspace/`  
> **上级索引**：[返回领域索引](../INDEX.md) ｜ [返回全局总索引](../../INDEX.md)

## 1. 项目背景与定位

MAGI 3.4 插件/机器人核心工作区（Node.js / Cordis 生态）。

## 2. 目录内容与核心文件清单

| 文件 / 子目录 | 作用说明 |
| :--- | :--- |
| `package.json` / `index.js` / `core-entry.js` | 工程入口与依赖配置（`v1.1.0`，双兼容 DSH `0.2.x` 与 `0.3.0-rc.4`，新增 Cordis `magi` v1 与匿名互评） |
| `components/` / `lib/` / `dist/` / `evals/` | 功能组件、核心库、构建产物（`dist/magi-1.1.0`）与评测 |
| `docs/` / `CHANGELOG.md` / `WORKLOG.md` | 开发文档、变更记录与工作日志 |

## 3. 运行 / 编译 / 使用方式

查看 `package.json` 中的 `scripts` 字段执行构建或测试。
---

## 🤖 AI Agent 协作与约束规范（Machine-Readable）

```yaml
agent_policy:
  naming_rule: "lowercase_pinyin_snake_case (禁止空格、中文、特殊符号；新建一级/二级/三级目录必须纯小写拼音+下划线)"
  index_sync: "在本目录新增、重命名、移动或删除核心子目录/文件后，必须同步更新当前 INDEX.md 与上级 INDEX.md"
  worklog_rule: "阶段性任务完成后，如存在 WORKLOG.md 需追加记录"
  safety_rule: "严禁擅自删除用户文件；无法归类或废弃内容统一移入 /mnt/MintData1/AI/99_guidang/"
```
