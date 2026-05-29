import path from "node:path";
import { loadConfig, readSource } from "./config.js";
import { TARGET_ORDER, TARGETS } from "./constants.js";
import { pathExists, writeTextAtomic } from "./files.js";
import { parseAgentDocument, renderKnownSections } from "./markdown.js";
import { scanProject } from "./scanner.js";
import { listTemplates } from "./templates.js";

export async function writeStudio(cwd, options = {}) {
  const model = await buildStudioModel(cwd);
  const html = renderStudioHtml(model);
  const outputPath = path.resolve(cwd, options.output || ".agent/studio.html");
  await writeTextAtomic(outputPath, html);
  return { outputPath, model };
}

export async function buildStudioModel(cwd) {
  const config = await loadConfig(cwd);
  const scan = await scanProject(cwd, { config });

  let source = null;
  let document = null;
  try {
    const read = await readSource(cwd, config);
    source = read.content;
    document = parseAgentDocument(read.content);
  } catch {
    source = null;
    document = null;
  }

  const entriesByPath = new Map(scan.entries.map((entry) => [entry.relativePath, entry]));
  const targetRows = [];

  for (const id of TARGET_ORDER) {
    const targetConfig = config.targets[id];
    const target = TARGETS[id];
    const targetPath = targetConfig?.path || target.path;
    const entry = entriesByPath.get(targetPath);
    targetRows.push({
      id,
      label: target.label,
      path: targetPath,
      enabled: Boolean(targetConfig?.enabled),
      exists: Boolean(entry),
      managed: Boolean(entry?.generated),
      outdated: Boolean(entry?.outdated),
      manual: Boolean(entry && !entry.generated),
      status: getTargetStatus(Boolean(targetConfig?.enabled), entry),
    });
  }

  const profiles = document ? Array.from(document.profiles.keys()) : [];
  const sections = document ? renderKnownSections(document) : [];

  return {
    generatedAt: new Date().toISOString(),
    cwd,
    config,
    scan,
    sourceExists: await pathExists(path.resolve(cwd, config.source)),
    sourcePreview: source ? source.slice(0, 12000) : "",
    sections,
    profiles,
    targetRows,
    templates: listTemplates(),
  };
}

export function renderStudioHtml(model) {
  const enabledCount = model.targetRows.filter((row) => row.enabled).length;
  const syncedCount = model.targetRows.filter(
    (row) => row.enabled && row.managed && !row.outdated,
  ).length;
  const manualCount = model.scan.manual.length;
  const outdatedCount = model.scan.outdated.length;
  const statusTone = model.scan.hasConflicts || outdatedCount > 0 ? "warn" : "ok";

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>AgentSync Studio</title>
  <style>
${CSS}
  </style>
</head>
<body>
  <div class="shell">
    <aside class="sidebar">
      <div class="brand">
        <div class="brand-mark">AS</div>
        <div>
          <h1>AgentSync</h1>
          <p>Instructions switchboard</p>
        </div>
      </div>
      <nav class="nav" aria-label="Studio sections">
        <a href="#overview" class="active">Overview</a>
        <a href="#agents">Agents</a>
        <a href="#profiles">Profiles</a>
        <a href="#templates">Templates</a>
        <a href="#source">Source</a>
      </nav>
      <div class="side-note">
        <span>Source</span>
        <strong>${escapeHtml(model.config.source)}</strong>
      </div>
    </aside>

    <main class="main">
      <header class="topbar">
        <div>
          <p class="eyebrow">Project</p>
          <h2>${escapeHtml(path.basename(model.cwd))}</h2>
        </div>
        <div class="actions">
          <button data-copy="agentsync sync">agentsync sync</button>
          <button data-copy="agentsync import">agentsync import</button>
        </div>
      </header>

      <section id="overview" class="status-strip ${statusTone}">
        <div>
          <span>Active profile</span>
          <strong>${escapeHtml(model.config.activeProfile)}</strong>
        </div>
        <div>
          <span>Enabled agents</span>
          <strong>${enabledCount}</strong>
        </div>
        <div>
          <span>Synced targets</span>
          <strong>${syncedCount}</strong>
        </div>
        <div>
          <span>Manual files</span>
          <strong>${manualCount}</strong>
        </div>
        <div>
          <span>Needs sync</span>
          <strong>${outdatedCount}</strong>
        </div>
      </section>

      <section class="workspace-band">
        <div class="panel command-panel">
          <div class="panel-head">
            <div>
              <p class="eyebrow">Next actions</p>
              <h3>Command board</h3>
            </div>
          </div>
          <div class="command-list">
            ${renderCommand("Scan current instructions", "agentsync scan")}
            ${renderCommand("Import scattered files", "agentsync import")}
            ${renderCommand("Sync every enabled agent", "agentsync sync")}
            ${renderCommand("Switch to frontend profile", "agentsync use frontend")}
          </div>
        </div>

        <div class="panel">
          <div class="panel-head">
            <div>
              <p class="eyebrow">Health</p>
              <h3>${model.scan.hasConflicts ? "Manual conflicts found" : "No manual conflicts"}</h3>
            </div>
          </div>
          <p class="summary">${escapeHtml(renderHealthSummary(model))}</p>
        </div>
      </section>

      <section id="agents" class="panel">
        <div class="panel-head">
          <div>
            <p class="eyebrow">Adapters</p>
            <h3>Agent targets</h3>
          </div>
          <span class="count">${model.targetRows.length} targets</span>
        </div>
        <div class="agent-grid">
          ${model.targetRows.map(renderAgentRow).join("")}
        </div>
      </section>

      <section id="profiles" class="panel">
        <div class="panel-head">
          <div>
            <p class="eyebrow">Modes</p>
            <h3>Profiles</h3>
          </div>
          <span class="count">${model.profiles.length || 0} found</span>
        </div>
        <div class="profile-row">
          ${renderProfiles(model)}
        </div>
      </section>

      <section id="templates" class="panel">
        <div class="panel-head">
          <div>
            <p class="eyebrow">Instruction templates</p>
            <h3>Starter packs</h3>
          </div>
        </div>
        <div class="template-grid">
          ${model.templates.map(renderTemplate).join("")}
        </div>
      </section>

      <section id="source" class="source-layout">
        <div class="panel">
          <div class="panel-head">
            <div>
              <p class="eyebrow">Sections</p>
              <h3>Source map</h3>
            </div>
          </div>
          <div class="section-list">
            ${renderSections(model)}
          </div>
        </div>
        <div class="panel source-panel">
          <div class="panel-head">
            <div>
              <p class="eyebrow">Preview</p>
              <h3>${escapeHtml(model.config.source)}</h3>
            </div>
          </div>
          <pre>${escapeHtml(model.sourcePreview || "Run agentsync init or agentsync import to create agent.md.")}</pre>
        </div>
      </section>
    </main>
  </div>
  <script>
${JS}
  </script>
</body>
</html>
`;
}

function getTargetStatus(enabled, entry) {
  if (!enabled) return "disabled";
  if (!entry) return "missing";
  if (entry.outdated) return "needs sync";
  if (entry.generated) return "synced";
  return "manual";
}

function renderHealthSummary(model) {
  if (!model.sourceExists) {
    return "No shared source exists yet. Run `agentsync init` for a new project or `agentsync import` for a project with existing instructions.";
  }
  if (model.scan.hasConflicts) {
    return `There are ${model.scan.distinctManualVariants} different manual instruction bodies. Import them before forcing sync so no context is lost.`;
  }
  if (model.scan.outdated.length > 0) {
    return `${model.scan.outdated.length} generated target file(s) no longer match ${model.config.source}. Run agentsync sync.`;
  }
  return "The shared source and generated targets are aligned. Manual files, if any, are protected from overwrite.";
}

function renderCommand(label, command) {
  return `<button class="command" data-copy="${escapeHtml(command)}">
    <span>${escapeHtml(label)}</span>
    <code>${escapeHtml(command)}</code>
  </button>`;
}

function renderAgentRow(row) {
  const classes = ["agent-row", row.enabled ? "enabled" : "disabled", row.status.replace(/\s+/g, "-")].join(" ");
  return `<div class="${classes}">
    <div>
      <strong>${escapeHtml(row.label)}</strong>
      <code>${escapeHtml(row.path)}</code>
    </div>
    <span>${escapeHtml(row.status)}</span>
  </div>`;
}

function renderProfiles(model) {
  if (model.profiles.length === 0) {
    return `<p class="empty">No profiles defined in ${escapeHtml(model.config.source)}.</p>`;
  }

  return model.profiles
    .map((profile) => {
      const active = profile === model.config.activeProfile ? " active" : "";
      return `<button class="profile-pill${active}" data-copy="agentsync use ${escapeHtml(profile)}">${escapeHtml(profile)}</button>`;
    })
    .join("");
}

function renderTemplate(template) {
  return `<button class="template" data-copy="agentsync add ${escapeHtml(template.id)}">
    <span>${escapeHtml(template.title)}</span>
    <code>agentsync add ${escapeHtml(template.id)}</code>
  </button>`;
}

function renderSections(model) {
  if (model.sections.length === 0) {
    return `<p class="empty">No canonical sections found yet.</p>`;
  }
  return model.sections
    .map(
      (section) => `<div class="section-row">
        <strong>${escapeHtml(section.title)}</strong>
        <span>${escapeHtml(firstLine(section.content))}</span>
      </div>`,
    )
    .join("");
}

function firstLine(text) {
  return (
    text
      .split("\n")
      .map((line) => line.trim())
      .find(Boolean) || "Empty section"
  );
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const CSS = `
:root {
  color-scheme: light;
  --ink: #1e2427;
  --muted: #64706f;
  --line: #d9dedb;
  --paper: #f5f2ea;
  --panel: #fffefa;
  --sidebar: #202725;
  --sidebar-soft: #303936;
  --accent: #1f8a70;
  --accent-2: #d68a2d;
  --danger: #a84432;
  --ok-bg: #e3f2eb;
  --warn-bg: #f6ead7;
  --shadow: 0 20px 50px rgba(30, 36, 39, 0.12);
}
* { box-sizing: border-box; }
html { scroll-behavior: smooth; }
body {
  margin: 0;
  min-height: 100vh;
  background:
    linear-gradient(90deg, rgba(32,39,37,.06) 1px, transparent 1px) 0 0 / 42px 42px,
    linear-gradient(0deg, rgba(32,39,37,.045) 1px, transparent 1px) 0 0 / 42px 42px,
    var(--paper);
  color: var(--ink);
  font-family: ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  letter-spacing: 0;
}
button {
  font: inherit;
  letter-spacing: 0;
}
.shell {
  display: grid;
  grid-template-columns: 260px minmax(0, 1fr);
  min-height: 100vh;
}
.sidebar {
  position: sticky;
  top: 0;
  height: 100vh;
  padding: 24px;
  background: var(--sidebar);
  color: #eef3ed;
  display: flex;
  flex-direction: column;
  gap: 28px;
}
.brand {
  display: flex;
  align-items: center;
  gap: 12px;
}
.brand-mark {
  width: 42px;
  height: 42px;
  display: grid;
  place-items: center;
  border: 1px solid rgba(255,255,255,.2);
  background: #e7efe8;
  color: var(--sidebar);
  font-weight: 800;
  border-radius: 8px;
}
.brand h1, .brand p, .topbar h2, .panel h3 { margin: 0; }
.brand h1 { font-size: 20px; }
.brand p { color: #aebbb4; font-size: 12px; margin-top: 2px; }
.nav {
  display: grid;
  grid-template-columns: 1fr;
  gap: 6px;
}
.nav a {
  color: #cbd6d0;
  text-decoration: none;
  padding: 10px 12px;
  border-radius: 8px;
  font-size: 14px;
}
.nav a:hover, .nav a.active {
  color: #fff;
  background: var(--sidebar-soft);
}
.side-note {
  margin-top: auto;
  border-top: 1px solid rgba(255,255,255,.12);
  padding-top: 18px;
  display: grid;
  gap: 6px;
}
.side-note span, .eyebrow, .status-strip span {
  color: var(--muted);
  text-transform: uppercase;
  font-size: 11px;
  font-weight: 700;
}
.side-note span { color: #91a099; }
.side-note strong {
  font-size: 13px;
  overflow-wrap: anywhere;
}
.main {
  min-width: 0;
  padding: 28px;
  display: grid;
  gap: 18px;
}
.topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
}
.topbar h2 {
  font-size: clamp(28px, 4vw, 44px);
  line-height: 1;
}
.actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  justify-content: flex-end;
}
.actions button, .profile-pill {
  border: 1px solid var(--line);
  background: var(--panel);
  color: var(--ink);
  border-radius: 8px;
  padding: 9px 12px;
  cursor: pointer;
}
.actions button:hover, .profile-pill:hover, .command:hover, .template:hover {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px rgba(31, 138, 112, .12);
}
.status-strip {
  display: grid;
  grid-template-columns: repeat(5, minmax(120px, 1fr));
  gap: 1px;
  background: var(--line);
  border: 1px solid var(--line);
  border-radius: 8px;
  overflow: hidden;
  box-shadow: var(--shadow);
}
.status-strip > div {
  background: var(--ok-bg);
  padding: 18px;
}
.status-strip.warn > div { background: var(--warn-bg); }
.status-strip strong {
  display: block;
  font-size: 24px;
  margin-top: 5px;
}
.workspace-band, .source-layout {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(320px, .9fr);
  gap: 18px;
}
.panel {
  background: rgba(255,254,250,.92);
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 18px;
  box-shadow: var(--shadow);
}
.panel-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  margin-bottom: 16px;
}
.panel h3 {
  font-size: 20px;
  margin-top: 4px;
}
.count {
  color: var(--muted);
  font-size: 13px;
  white-space: nowrap;
}
.summary {
  margin: 0;
  color: #3f4947;
  line-height: 1.6;
}
.command-list, .agent-grid, .template-grid, .section-list {
  display: grid;
  gap: 10px;
}
.command, .template {
  width: 100%;
  text-align: left;
  border: 1px solid var(--line);
  background: #fbfaf5;
  border-radius: 8px;
  padding: 13px;
  display: grid;
  gap: 8px;
  cursor: pointer;
}
code {
  font-family: "SFMono-Regular", Consolas, "Liberation Mono", monospace;
  font-size: 12px;
  color: #31514a;
}
.agent-row {
  min-height: 72px;
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 13px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 14px;
  background: #fbfaf5;
}
.agent-row div {
  min-width: 0;
  display: grid;
  gap: 7px;
}
.agent-row code {
  overflow-wrap: anywhere;
}
.agent-row span {
  border-radius: 999px;
  padding: 5px 9px;
  font-size: 12px;
  white-space: nowrap;
  background: #e9ece7;
}
.agent-row.synced span, .profile-pill.active {
  background: var(--accent);
  color: #fff;
}
.agent-row.manual span, .agent-row.needs-sync span {
  background: var(--accent-2);
  color: #1f160b;
}
.agent-row.missing span {
  background: var(--danger);
  color: #fff;
}
.agent-row.disabled {
  opacity: .58;
}
.profile-row {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
.template-grid {
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
}
.section-row {
  display: grid;
  gap: 4px;
  border-bottom: 1px solid var(--line);
  padding: 11px 0;
}
.section-row:first-child { padding-top: 0; }
.section-row:last-child { border-bottom: 0; padding-bottom: 0; }
.section-row span, .empty {
  color: var(--muted);
  font-size: 13px;
  line-height: 1.5;
}
.source-panel {
  min-width: 0;
}
pre {
  margin: 0;
  max-height: 520px;
  overflow: auto;
  padding: 14px;
  border-radius: 8px;
  background: #202725;
  color: #edf4ef;
  font-size: 12px;
  line-height: 1.55;
  white-space: pre-wrap;
}
@media (max-width: 1020px) {
  .shell { grid-template-columns: 1fr; }
  .sidebar {
    position: static;
    height: auto;
  }
  .nav a { padding: 9px 10px; }
  .workspace-band, .source-layout, .status-strip { grid-template-columns: 1fr; }
  .topbar { align-items: flex-start; flex-direction: column; }
  .actions { justify-content: flex-start; }
}
@media (max-width: 560px) {
  .main, .sidebar { padding: 18px; }
  .agent-row { align-items: flex-start; flex-direction: column; }
  .agent-row span { align-self: flex-start; }
}
`;

const JS = `
document.querySelectorAll("[data-copy]").forEach((button) => {
  button.addEventListener("click", async () => {
    const command = button.getAttribute("data-copy");
    try {
      await navigator.clipboard.writeText(command);
      button.classList.add("copied");
      setTimeout(() => button.classList.remove("copied"), 900);
    } catch {
      window.prompt("Copy command", command);
    }
  });
});
`;
