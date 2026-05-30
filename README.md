# Sync Agents

> 所有 AI Coding Agent 的项目说明，只维护一份。

**中文** | [English](README_EN.md)

[![Node.js](https://img.shields.io/badge/node-%3E%3D20-1f8a70)](https://nodejs.org/)
[![Tests](https://img.shields.io/badge/tests-node%20--test-202528)](#开发)
[![License](https://img.shields.io/badge/license-MIT-202528)](LICENSE)
[![Local First](https://img.shields.io/badge/local--first-no%20cloud%20required-1f8a70)](#安全模型)

Sync Agents 是一个本地优先的 Agent Instructions Switchboard，面向同时使用 Claude Code、Codex、Gemini CLI、GitHub Copilot、Cursor、Windsurf、OpenCode 等工具的开发者。

你不再需要手动维护多份散落的 `AGENTS.md`、`CLAUDE.md`、`GEMINI.md`、Copilot instructions、Cursor rules、Windsurf rules。只维护一份 `agent.md`，Sync Agents 会按不同 Agent 的习惯自动适配并同步出去。

```bash
agentsync import
agentsync app
agentsync sync
```

## 截图

![可编辑本地 App](docs/assets/app-editor.png)

![静态 Studio 报告](docs/assets/studio-report.png)

## 它解决什么问题

Sync Agents 只解决一个很具体的问题：

```txt
我已经在用多个 AI coding agent。
每个 agent 都要自己的说明文件。
我想在一个地方读取、编辑、切换、同步这些规则。
```

它可以扫描当前项目已有的 Agent 配置文件，把历史配置导入成统一的 `agent.md`，打开一个本地编辑 App，然后把适配后的内容写回各个 Agent 需要的目标文件。

支持目标：

| Agent / 工具 | 输出文件 |
| --- | --- |
| Codex / 标准 AI coding agents | `AGENTS.md` |
| Claude Code | `CLAUDE.md` |
| Gemini CLI | `GEMINI.md` |
| GitHub Copilot | `.github/copilot-instructions.md` |
| Cursor | `.cursor/rules/project.mdc` |
| Windsurf | `.windsurf/rules/project.md` |
| OpenCode | `.opencode/AGENTS.md` |

## 快速开始

在任意项目根目录运行：

```bash
npx agentsync init
```

然后打开本地 App 编辑统一说明并同步：

```bash
agentsync app
agentsync sync
```

`agentsync app` 会启动 `http://127.0.0.1:8787/`。它会读取当前项目里的 Agent 文件，让你编辑统一的 `agent.md`，切换 profile，添加模板，并同步生成目标文件。

## 接管已有配置

很多项目已经有历史说明文件。Sync Agents 的第一优先级就是接管现有配置，而不是要求你从零开始：

```bash
agentsync scan
agentsync import
agentsync app
```

如果项目里已经有 `agent.md`，导入内容会默认写到 `.agent/imported-context.md` 供你 review。只有显式传 `--append` 或 `--force` 时，才会追加或替换主配置。

## Profiles

Profile 用来切换不同工作模式，不需要复制多份说明文件：

```bash
agentsync use frontend
agentsync use backend
agentsync use security
agentsync use refactor
agentsync use docs
```

在 `agent.md` 里这样写：

```md
# Profiles

## frontend

优先关注组件规范、样式系统、可访问性和视觉验证。

## security

把认证、权限、密钥、依赖更新和数据访问边界都视为高风险区域。
```

运行 `agentsync use frontend` 后，所有启用的目标文件都会带着 frontend profile 重新生成。

## 模板

模板是 Agent instructions 模板，不是项目脚手架：

```bash
agentsync add nextjs-supabase
agentsync add rails
agentsync add monorepo-turborepo
agentsync add python-fastapi
agentsync add ai-saas
```

模板会把一段经过整理的说明追加到 `agent.md`，然后你可以同步给所有 Agent。

## 命令

```bash
agentsync init [--agents=claude,codex,cursor] [--yes]
agentsync app [--port=8787] [--open]
agentsync scan
agentsync import [--append|--force]
agentsync sync [--force|--dry-run]
agentsync use <profile> [--no-sync]
agentsync add <template> [--no-sync]
agentsync studio [--output=.agent/studio.html]
agentsync list [agents|templates]
```

`app` 是可编辑的本地控制台。`studio` 是可提交到文档里的静态报告。

## 安全模型

Sync Agents 默认非常保守：

- 可编辑 App 默认只绑定 `127.0.0.1`。
- 不依赖任何云服务。
- 文件写入使用 atomic rename。
- 手写的 Agent 文件默认不会被覆盖。
- `sync` 只会替换带有 Sync Agents 生成标记的文件，除非你传 `--force`。
- `import` 是整合历史 `CLAUDE.md`、`AGENTS.md`、Cursor rules 等文件的推荐入口。

生成文件会带有 envelope 标记：

```md
<!-- agentsync:start targetId="claude" source="agent.md" profile="frontend" checksum="..." -->
...
<!-- agentsync:end -->
```

Sync Agents 依靠这个标记判断文件是否可以安全更新。

## 项目结构

```txt
agent.md                  # 唯一项目上下文源
agentsync.config.json     # 启用的目标和当前 profile
AGENTS.md                 # 生成给 Codex / 标准 Agent
CLAUDE.md                 # 生成给 Claude Code
GEMINI.md                 # 生成给 Gemini CLI
.github/copilot-instructions.md
.cursor/rules/project.mdc
.windsurf/rules/project.md
.opencode/AGENTS.md
```

## 开发

这是一个无运行时依赖的小型 Node.js CLI：

```bash
npm test
npm run check
npm pack --dry-run
```

可编辑 UI 由 Node 内置 HTTP server 提供。静态报告和本地 App 都是普通 HTML/CSS/JS，因此包体很小，也容易审计。

