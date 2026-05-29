import http from "node:http";
import path from "node:path";
import { spawn } from "node:child_process";
import { loadConfig, readSource, writeConfig } from "./config.js";
import { TARGET_ORDER, TARGETS } from "./constants.js";
import { resolveProjectPath, readTextIfExists, writeTextAtomic } from "./files.js";
import { importProject } from "./importer.js";
import { scanProject } from "./scanner.js";
import { syncProject } from "./sync.js";
import { addTemplate, listTemplates } from "./templates.js";
import { parseAgentDocument, renderKnownSections } from "./markdown.js";

export async function startApp(cwd, options = {}) {
  const host = String(options.host || "127.0.0.1");
  const port = Number(options.port || 8787);
  const server = createAppServer(cwd);

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, resolve);
  });

  const address = server.address();
  const resolvedPort = typeof address === "object" && address ? address.port : port;
  const url = `http://${host}:${resolvedPort}/`;

  if (options.open) {
    openBrowser(url);
  }

  return { server, url };
}

export function createAppServer(cwd) {
  return http.createServer(async (request, response) => {
    try {
      const url = new URL(request.url || "/", "http://127.0.0.1");

      if (request.method === "GET" && url.pathname === "/") {
        return sendHtml(response, renderAppHtml());
      }

      if (request.method === "GET" && url.pathname === "/api/state") {
        return sendJson(response, await buildAppState(cwd));
      }

      if (request.method === "GET" && url.pathname === "/api/target") {
        const targetPath = url.searchParams.get("path");
        if (!targetPath) return sendError(response, 400, "Missing target path.");
        const filePath = safeProjectPath(cwd, targetPath);
        const content = (await readTextIfExists(filePath)) || "";
        return sendJson(response, { path: targetPath, content });
      }

      if (request.method === "PUT" && url.pathname === "/api/source") {
        const body = await readJson(request);
        if (typeof body.content !== "string") {
          return sendError(response, 400, "Expected JSON body with string field `content`.");
        }
        const config = await loadConfig(cwd);
        const sourcePath = resolveProjectPath(cwd, config.source);
        await writeTextAtomic(sourcePath, body.content);
        return sendJson(response, await buildAppState(cwd, { message: "Source saved." }));
      }

      if (request.method === "POST" && url.pathname === "/api/sync") {
        const body = await readOptionalJson(request);
        const result = await syncProject(cwd, { force: Boolean(body.force) });
        return sendJson(response, await buildAppState(cwd, { message: "Synced target files.", result }));
      }

      if (request.method === "POST" && url.pathname === "/api/import") {
        const body = await readOptionalJson(request);
        const result = await importProject(cwd, {
          append: Boolean(body.append),
          force: Boolean(body.force),
        });
        return sendJson(response, await buildAppState(cwd, { message: "Imported existing instructions.", result }));
      }

      if (request.method === "POST" && url.pathname === "/api/use") {
        const body = await readJson(request);
        if (!body.profile || typeof body.profile !== "string") {
          return sendError(response, 400, "Expected JSON body with string field `profile`.");
        }
        const config = await loadConfig(cwd);
        config.activeProfile = body.profile;
        await writeConfig(cwd, config);
        let result = null;
        if (body.sync !== false) {
          result = await syncProject(cwd, { config, force: Boolean(body.force) });
        }
        return sendJson(response, await buildAppState(cwd, { message: `Active profile set to ${body.profile}.`, result }));
      }

      if (request.method === "POST" && url.pathname === "/api/template") {
        const body = await readJson(request);
        if (!body.name || typeof body.name !== "string") {
          return sendError(response, 400, "Expected JSON body with string field `name`.");
        }
        const result = await addTemplate(cwd, body.name);
        return sendJson(response, await buildAppState(cwd, { message: `Added template ${body.name}.`, result }));
      }

      return sendError(response, 404, "Not found.");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return sendError(response, 500, message);
    }
  });
}

export async function buildAppState(cwd, extra = {}) {
  const config = await loadConfig(cwd);
  const scan = await scanProject(cwd, { config });

  let source = "";
  let sourceExists = true;
  try {
    source = (await readSource(cwd, config)).content;
  } catch {
    sourceExists = false;
  }

  const document = source ? parseAgentDocument(source) : null;
  const entriesByPath = new Map(scan.entries.map((entry) => [entry.relativePath, entry]));
  const targets = TARGET_ORDER.map((id) => {
    const targetConfig = config.targets[id];
    const target = TARGETS[id];
    const targetPath = targetConfig?.path || target.path;
    const entry = entriesByPath.get(targetPath);
    return {
      id,
      label: target.label,
      path: targetPath,
      enabled: Boolean(targetConfig?.enabled),
      exists: Boolean(entry),
      managed: Boolean(entry?.generated),
      manual: Boolean(entry && !entry.generated),
      outdated: Boolean(entry?.outdated),
      empty: Boolean(entry?.empty),
      status: getTargetStatus(Boolean(targetConfig?.enabled), entry),
      size: entry?.size || 0,
    };
  });

  return {
    cwd,
    generatedAt: new Date().toISOString(),
    config,
    source,
    sourceExists,
    scan: {
      count: scan.entries.length,
      manualCount: scan.manual.length,
      managedCount: scan.managed.length,
      outdatedCount: scan.outdated.length,
      hasConflicts: scan.hasConflicts,
      distinctManualVariants: scan.distinctManualVariants,
    },
    targets,
    profiles: document ? Array.from(document.profiles.keys()) : [],
    sections: document ? renderKnownSections(document).map((section) => section.title) : [],
    templates: listTemplates(),
    ...extra,
  };
}

function getTargetStatus(enabled, entry) {
  if (!enabled) return "disabled";
  if (!entry) return "missing";
  if (entry.outdated) return "needs sync";
  if (entry.generated) return "synced";
  return "manual";
}

function safeProjectPath(cwd, relativePath) {
  const resolved = path.resolve(cwd, relativePath);
  const relative = path.relative(cwd, resolved);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`Path escapes project root: ${relativePath}`);
  }
  return resolved;
}

async function readJson(request) {
  const raw = await readRequestBody(request);
  try {
    return JSON.parse(raw || "{}");
  } catch {
    throw new Error("Request body is not valid JSON.");
  }
}

async function readOptionalJson(request) {
  const raw = await readRequestBody(request);
  if (!raw.trim()) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error("Request body is not valid JSON.");
  }
}

function readRequestBody(request) {
  return new Promise((resolve, reject) => {
    let raw = "";
    request.setEncoding("utf8");
    request.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 5_000_000) {
        request.destroy(new Error("Request body is too large."));
      }
    });
    request.on("end", () => resolve(raw));
    request.on("error", reject);
  });
}

function sendHtml(response, html) {
  response.writeHead(200, {
    "content-type": "text/html; charset=utf-8",
    "cache-control": "no-store",
  });
  response.end(html);
}

function sendJson(response, payload) {
  response.writeHead(200, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  response.end(JSON.stringify(payload));
}

function sendError(response, statusCode, message) {
  response.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  response.end(JSON.stringify({ error: message }));
}

function openBrowser(url) {
  const opener =
    process.platform === "darwin"
      ? "open"
      : process.platform === "win32"
        ? "cmd"
        : "xdg-open";
  const args =
    process.platform === "win32"
      ? ["/c", "start", "", url]
      : [url];
  const child = spawn(opener, args, {
    detached: true,
    stdio: "ignore",
  });
  child.unref();
}

function renderAppHtml() {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Sync Agents</title>
  <style>${APP_CSS}</style>
</head>
<body>
  <div class="app-shell">
    <aside class="sidebar">
      <div class="brand">
        <div class="brand-mark">SA</div>
        <div>
          <h1>Sync Agents</h1>
          <p>Local instructions switchboard</p>
        </div>
      </div>
      <nav class="nav">
        <a href="#editor">Editor</a>
        <a href="#agents">Agent files</a>
        <a href="#profiles">Profiles</a>
        <a href="#templates">Templates</a>
      </nav>
      <div class="sidebar-card">
        <span>Local only</span>
        <strong>127.0.0.1</strong>
      </div>
    </aside>
    <main class="workspace">
      <header class="topbar">
        <div>
          <p class="eyebrow">Workspace</p>
          <h2 id="projectTitle">Loading...</h2>
        </div>
        <div class="top-actions">
          <button id="refreshBtn" type="button">Refresh</button>
          <button id="importBtn" type="button">Import existing</button>
          <button id="syncBtn" type="button" class="primary">Sync targets</button>
        </div>
      </header>

      <section class="metrics" id="metrics"></section>
      <p class="notice" id="notice" hidden></p>

      <section class="split" id="editor">
        <div class="panel editor-panel">
          <div class="panel-head">
            <div>
              <p class="eyebrow">Source of truth</p>
              <h3 id="sourceName">agent.md</h3>
            </div>
            <div class="inline-actions">
              <button id="saveBtn" type="button">Save</button>
              <button id="saveSyncBtn" type="button" class="primary">Save + Sync</button>
            </div>
          </div>
          <textarea id="sourceEditor" spellcheck="false"></textarea>
        </div>

        <div class="panel">
          <div class="panel-head">
            <div>
              <p class="eyebrow">Read from project</p>
              <h3>Agent files</h3>
            </div>
            <span class="count" id="agentCount">0 files</span>
          </div>
          <div class="agent-list" id="agentList"></div>
        </div>
      </section>

      <section class="split lower">
        <div class="panel" id="agents">
          <div class="panel-head">
            <div>
              <p class="eyebrow">Selected target</p>
              <h3 id="selectedTarget">No file selected</h3>
            </div>
          </div>
          <pre id="targetPreview">Select an agent file to inspect what this project currently contains.</pre>
        </div>

        <div class="side-stack">
          <div class="panel" id="profiles">
            <div class="panel-head">
              <div>
                <p class="eyebrow">Profiles</p>
                <h3>Switch context</h3>
              </div>
            </div>
            <div class="pill-row" id="profileList"></div>
          </div>

          <div class="panel" id="templates">
            <div class="panel-head">
              <div>
                <p class="eyebrow">Templates</p>
                <h3>Add instruction packs</h3>
              </div>
            </div>
            <div class="template-list" id="templateList"></div>
          </div>
        </div>
      </section>
    </main>
  </div>
  <script>${APP_JS}</script>
</body>
</html>`;
}

const APP_CSS = `
:root {
  color-scheme: light;
  --ink: #202528;
  --muted: #63706f;
  --line: #d9dedb;
  --paper: #f6f3ec;
  --panel: #fffefa;
  --sidebar: #1f2825;
  --sidebar-soft: #303b36;
  --accent: #1f8a70;
  --accent-strong: #14624f;
  --amber: #d98b2b;
  --danger: #a84632;
  --mint: #e4f3ec;
  --shadow: 0 22px 54px rgba(30, 36, 39, .12);
}
* { box-sizing: border-box; }
body {
  margin: 0;
  min-height: 100vh;
  color: var(--ink);
  font-family: ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  letter-spacing: 0;
  background:
    linear-gradient(90deg, rgba(31,40,37,.06) 1px, transparent 1px) 0 0 / 42px 42px,
    linear-gradient(0deg, rgba(31,40,37,.045) 1px, transparent 1px) 0 0 / 42px 42px,
    var(--paper);
}
button, textarea { font: inherit; letter-spacing: 0; }
button {
  border: 1px solid var(--line);
  background: var(--panel);
  color: var(--ink);
  border-radius: 8px;
  padding: 9px 12px;
  cursor: pointer;
}
button:hover { border-color: var(--accent); box-shadow: 0 0 0 3px rgba(31, 138, 112, .12); }
button.primary { background: var(--accent); border-color: var(--accent); color: white; }
button.primary:hover { background: var(--accent-strong); }
.app-shell { display: grid; grid-template-columns: 270px minmax(0, 1fr); min-height: 100vh; }
.sidebar {
  position: sticky;
  top: 0;
  height: 100vh;
  padding: 24px;
  background: var(--sidebar);
  color: #eef4ee;
  display: flex;
  flex-direction: column;
  gap: 28px;
}
.brand { display: flex; align-items: center; gap: 12px; }
.brand-mark {
  width: 42px;
  height: 42px;
  border-radius: 8px;
  display: grid;
  place-items: center;
  background: #e7efe8;
  color: var(--sidebar);
  font-weight: 800;
}
.brand h1, .brand p, .topbar h2, .panel h3 { margin: 0; }
.brand h1 { font-size: 20px; }
.brand p { color: #afbbb4; font-size: 12px; margin-top: 3px; }
.nav { display: grid; gap: 6px; }
.nav a {
  color: #d5ddd8;
  text-decoration: none;
  padding: 10px 12px;
  border-radius: 8px;
}
.nav a:hover { background: var(--sidebar-soft); color: white; }
.sidebar-card {
  margin-top: auto;
  border-top: 1px solid rgba(255,255,255,.14);
  padding-top: 18px;
  display: grid;
  gap: 6px;
}
.sidebar-card span, .eyebrow, .metrics span {
  color: var(--muted);
  text-transform: uppercase;
  font-size: 11px;
  font-weight: 800;
}
.sidebar-card span { color: #98a8a0; }
.workspace { min-width: 0; padding: 28px; display: grid; gap: 18px; }
.topbar { display: flex; align-items: center; justify-content: space-between; gap: 18px; }
.topbar h2 { font-size: clamp(30px, 4vw, 46px); line-height: 1; }
.top-actions, .inline-actions { display: flex; gap: 8px; flex-wrap: wrap; justify-content: flex-end; }
.metrics {
  display: grid;
  grid-template-columns: repeat(5, minmax(130px, 1fr));
  gap: 1px;
  border: 1px solid #cbded5;
  border-radius: 8px;
  overflow: hidden;
  background: #cbded5;
  box-shadow: var(--shadow);
}
.metrics div { background: var(--mint); padding: 18px; }
.metrics strong { display: block; font-size: 25px; margin-top: 5px; }
.notice {
  margin: 0;
  border-radius: 8px;
  padding: 12px 14px;
  border: 1px solid #cbded5;
  background: #eef8f2;
}
.split { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(360px, .75fr); gap: 18px; }
.split.lower { grid-template-columns: minmax(0, 1fr) minmax(330px, .65fr); }
.panel {
  min-width: 0;
  background: rgba(255,254,250,.94);
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 18px;
  box-shadow: var(--shadow);
}
.panel-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; margin-bottom: 16px; }
.panel h3 { font-size: 20px; margin-top: 4px; }
.count { color: var(--muted); font-size: 13px; white-space: nowrap; }
#sourceEditor {
  width: 100%;
  height: min(62vh, 650px);
  min-height: 430px;
  resize: vertical;
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 16px;
  background: #202725;
  color: #edf4ef;
  line-height: 1.55;
  font-family: "SFMono-Regular", Consolas, "Liberation Mono", monospace;
  font-size: 13px;
}
.agent-list, .template-list, .side-stack { display: grid; gap: 10px; }
.agent-row, .template-row {
  width: 100%;
  text-align: left;
  border: 1px solid var(--line);
  background: #fbfaf5;
  border-radius: 8px;
  padding: 13px;
  display: grid;
  gap: 8px;
}
.agent-row strong, .template-row strong { font-size: 15px; }
.agent-row code, .template-row code {
  color: #31514a;
  overflow-wrap: anywhere;
  font-size: 12px;
}
.agent-meta { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.badge {
  border-radius: 999px;
  padding: 4px 8px;
  font-size: 12px;
  background: #e8ece7;
  color: #26312d;
}
.badge.synced { background: var(--accent); color: white; }
.badge.manual, .badge.needs-sync { background: var(--amber); color: #211609; }
.badge.missing { background: var(--danger); color: white; }
.badge.disabled { opacity: .66; }
.pill-row { display: flex; flex-wrap: wrap; gap: 10px; }
.pill-row button.active { background: var(--accent); border-color: var(--accent); color: white; }
pre {
  margin: 0;
  min-height: 360px;
  max-height: 620px;
  overflow: auto;
  border-radius: 8px;
  background: #202725;
  color: #edf4ef;
  padding: 16px;
  white-space: pre-wrap;
  font-family: "SFMono-Regular", Consolas, "Liberation Mono", monospace;
  font-size: 12px;
  line-height: 1.55;
}
@media (max-width: 1100px) {
  .app-shell { grid-template-columns: 1fr; }
  .sidebar { position: static; height: auto; }
  .split, .split.lower, .metrics { grid-template-columns: 1fr; }
  .topbar { align-items: flex-start; flex-direction: column; }
  .top-actions { justify-content: flex-start; }
}
@media (max-width: 560px) {
  .workspace, .sidebar { padding: 18px; }
  .inline-actions { justify-content: flex-start; }
  .panel-head { flex-direction: column; }
}
`;

const APP_JS = `
let state = null;
let selectedPath = null;

const els = {
  projectTitle: document.getElementById("projectTitle"),
  sourceName: document.getElementById("sourceName"),
  sourceEditor: document.getElementById("sourceEditor"),
  metrics: document.getElementById("metrics"),
  notice: document.getElementById("notice"),
  agentList: document.getElementById("agentList"),
  agentCount: document.getElementById("agentCount"),
  selectedTarget: document.getElementById("selectedTarget"),
  targetPreview: document.getElementById("targetPreview"),
  profileList: document.getElementById("profileList"),
  templateList: document.getElementById("templateList"),
};

document.getElementById("refreshBtn").addEventListener("click", loadState);
document.getElementById("saveBtn").addEventListener("click", saveSource);
document.getElementById("saveSyncBtn").addEventListener("click", async () => {
  await saveSource(false);
  await postAction("/api/sync", {});
});
document.getElementById("syncBtn").addEventListener("click", () => postAction("/api/sync", {}));
document.getElementById("importBtn").addEventListener("click", () => postAction("/api/import", { append: true }));

loadState();

async function loadState() {
  const response = await fetch("/api/state");
  state = await parseResponse(response);
  render();
}

async function saveSource(showSaved = true) {
  const response = await fetch("/api/source", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ content: els.sourceEditor.value }),
  });
  state = await parseResponse(response);
  render();
  if (showSaved) showNotice("Saved source file.");
}

async function postAction(url, payload) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  state = await parseResponse(response);
  render();
  showNotice(state.message || "Done.");
}

async function selectTarget(target) {
  selectedPath = target.path;
  els.selectedTarget.textContent = target.path;
  if (!target.exists) {
    els.targetPreview.textContent = "This target file does not exist yet.";
    return;
  }
  const response = await fetch("/api/target?path=" + encodeURIComponent(target.path));
  const payload = await parseResponse(response);
  els.targetPreview.textContent = payload.content || "File is empty.";
}

function render() {
  els.projectTitle.textContent = basename(state.cwd);
  els.sourceName.textContent = state.config.source;
  if (document.activeElement !== els.sourceEditor) {
    els.sourceEditor.value = state.source || defaultSourceText();
  }
  els.metrics.innerHTML = [
    metric("Active profile", state.config.activeProfile),
    metric("Agent files", state.scan.count),
    metric("Managed", state.scan.managedCount),
    metric("Manual", state.scan.manualCount),
    metric("Needs sync", state.scan.outdatedCount),
  ].join("");
  renderAgents();
  renderProfiles();
  renderTemplates();
}

function renderAgents() {
  const enabledTargets = state.targets.filter((target) => target.enabled);
  els.agentCount.textContent = enabledTargets.length + " enabled";
  els.agentList.innerHTML = state.targets.map((target) => {
    const disabled = target.enabled ? "" : " disabled";
    return \`<button class="agent-row" data-path="\${escapeHtml(target.path)}">
      <strong>\${escapeHtml(target.label)}</strong>
      <code>\${escapeHtml(target.path)}</code>
      <div class="agent-meta">
        <span class="badge \${escapeHtml(target.status.replace(/\\\\s+/g, "-"))}\${disabled}">\${escapeHtml(target.status)}</span>
        <span class="badge">\${target.exists ? target.size + " bytes" : "not created"}</span>
      </div>
    </button>\`;
  }).join("");
  document.querySelectorAll(".agent-row").forEach((button) => {
    button.addEventListener("click", () => {
      const target = state.targets.find((item) => item.path === button.dataset.path);
      selectTarget(target);
    });
  });
  const next = state.targets.find((target) => target.path === selectedPath) || state.targets.find((target) => target.exists);
  if (next) selectTarget(next);
}

function renderProfiles() {
  const profiles = state.profiles.length ? state.profiles : ["frontend", "backend", "security", "refactor", "docs"];
  els.profileList.innerHTML = profiles.map((profile) => {
    const active = profile === state.config.activeProfile ? " active" : "";
    return \`<button class="\${active}" data-profile="\${escapeHtml(profile)}">\${escapeHtml(profile)}</button>\`;
  }).join("");
  document.querySelectorAll("[data-profile]").forEach((button) => {
    button.addEventListener("click", () => postAction("/api/use", { profile: button.dataset.profile }));
  });
}

function renderTemplates() {
  els.templateList.innerHTML = state.templates.map((template) => \`<button class="template-row" data-template="\${escapeHtml(template.id)}">
    <strong>\${escapeHtml(template.title)}</strong>
    <code>agentsync add \${escapeHtml(template.id)}</code>
  </button>\`).join("");
  document.querySelectorAll("[data-template]").forEach((button) => {
    button.addEventListener("click", () => postAction("/api/template", { name: button.dataset.template }));
  });
}

function metric(label, value) {
  return \`<div><span>\${escapeHtml(label)}</span><strong>\${escapeHtml(value)}</strong></div>\`;
}

function defaultSourceText() {
  return "# Project Overview\\\\n\\\\nDescribe this project.\\\\n\\\\n# Setup\\\\n\\\\n- Add setup commands.\\\\n\\\\n# Build\\\\n\\\\n- Add build commands.\\\\n\\\\n# Test\\\\n\\\\n- Add test commands.\\\\n";
}

async function parseResponse(response) {
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || "Request failed");
  return payload;
}

function showNotice(message) {
  els.notice.hidden = false;
  els.notice.textContent = message;
  setTimeout(() => {
    els.notice.hidden = true;
  }, 2600);
}

function basename(value) {
  return String(value).split(/[\\\\/]/).filter(Boolean).pop() || value;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
`;
