# AgentSync

Write once, sync everywhere for AI coding agents.

AgentSync keeps one project instruction file, `agent.md`, and adapts it into the files used by common coding agents:

- `AGENTS.md`
- `CLAUDE.md`
- `GEMINI.md`
- `.github/copilot-instructions.md`
- `.cursor/rules/project.mdc`
- `.windsurf/rules/project.md`
- `.opencode/AGENTS.md`

The product shape is inspired by CC Switch's "one place to import, manage, and write back tool config" workflow, but AgentSync is scoped to project instructions rather than providers, keys, MCP servers, or costs.

## Install

```bash
npm install -g agentsync
```

During development from this repo:

```bash
node bin/agentsync.js init --yes
```

## Quick Start

```bash
agentsync init
agentsync sync
```

`init` asks which agents you use, creates `agent.md` and `agentsync.config.json`, then writes enabled target files.

## Import Existing Instructions

If a project already has scattered files:

```bash
agentsync scan
agentsync import
agentsync sync
```

`import` reads existing agent files and creates a consolidated `agent.md`. If `agent.md` already exists, AgentSync writes `.agent/imported-context.md` for review unless you pass `--append` or `--force`.

## Profiles

Keep mode-specific instructions in the `# Profiles` section of `agent.md`:

```md
# Profiles

## frontend

Emphasize component conventions, accessibility, and visual verification.

## security

Treat auth, secrets, permissions, and data access as high-risk.
```

Switch and sync:

```bash
agentsync use frontend
agentsync use security
```

## Templates

Templates are instruction snippets, not app scaffolds:

```bash
agentsync add nextjs-supabase
agentsync add rails
agentsync add monorepo-turborepo
agentsync add python-fastapi
agentsync add ai-saas
```

## Studio

Generate a tiny static dashboard for the current repo:

```bash
agentsync studio
```

This writes `.agent/studio.html`. It shows enabled targets, sync status, profiles, templates, and copyable commands without shipping React, Tauri, or a local server.

## Safety Model

AgentSync only overwrites files that it previously generated. If a target file exists without an AgentSync marker, `sync` skips it. Use `agentsync import` to consolidate manual files first, or pass `--force` when you intentionally want to replace a target.

Writes are atomic: content is written to a temporary file in the same directory and then renamed into place.

## Commands

```bash
agentsync init [--agents=claude,codex,cursor] [--yes]
agentsync scan
agentsync import [--append|--force]
agentsync sync [--force|--dry-run]
agentsync use <profile> [--no-sync]
agentsync add <template> [--no-sync]
agentsync studio [--output=.agent/studio.html]
agentsync list [agents|templates]
```
