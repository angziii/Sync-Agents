import path from "node:path";
import { loadPackageVersion, loadConfig, updateActiveProfile } from "./config.js";
import { TARGET_ORDER, TARGETS } from "./constants.js";
import { initProject } from "./init.js";
import { scanProject } from "./scanner.js";
import { importProject } from "./importer.js";
import { syncProject } from "./sync.js";
import { addTemplate, listTemplates } from "./templates.js";
import { writeStudio } from "./studio.js";
import { startApp } from "./app.js";

export async function run(argv) {
  const { command, args, flags } = parseArgv(argv);
  const cwd = process.cwd();

  switch (command) {
    case "init":
      return printInit(await initProject(cwd, initOptions(flags)));
    case "scan":
      return printScan(await scanProject(cwd));
    case "import":
      return printImport(await importProject(cwd, flags));
    case "sync":
      return printSync(await syncProject(cwd, flags));
    case "use":
      return useProfile(cwd, args[0], flags);
    case "add":
      return addInstructionTemplate(cwd, args[0], flags);
    case "studio":
      return printStudio(await writeStudio(cwd, flags));
    case "app":
      return serveApp(cwd, flags);
    case "list":
      return printList(args[0]);
    case "help":
    case undefined:
      return printHelp();
    case "--help":
    case "-h":
      return printHelp();
    case "--version":
    case "-v":
      console.log(await loadPackageVersion());
      return;
    default:
      throw new Error(`unknown command "${command}". Run agentsync help.`);
  }
}

function parseArgv(argv) {
  const flags = {};
  const positionals = [];

  for (const arg of argv) {
    if (arg.startsWith("--")) {
      const [key, rawValue] = arg.slice(2).split("=", 2);
      flags[toCamelCase(key)] = rawValue === undefined ? true : rawValue;
      continue;
    }
    positionals.push(arg);
  }

  return {
    command: positionals[0],
    args: positionals.slice(1),
    flags,
  };
}

function initOptions(flags) {
  const enabledTargets =
    typeof flags.agents === "string"
      ? flags.agents
          .split(",")
          .map((value) => value.trim())
          .filter(Boolean)
      : undefined;

  for (const target of enabledTargets || []) {
    if (!TARGETS[target]) {
      throw new Error(`unknown agent "${target}". Known agents: ${TARGET_ORDER.join(", ")}`);
    }
  }

  return {
    yes: Boolean(flags.yes),
    force: Boolean(flags.force),
    dryRun: Boolean(flags.dryRun),
    skipSync: Boolean(flags.noSync),
    enabledTargets,
  };
}

async function useProfile(cwd, profile, flags) {
  if (!profile) throw new Error("missing profile name. Usage: agentsync use <profile>");
  const config = await updateActiveProfile(cwd, profile);
  console.log(`Active profile set to "${profile}".`);
  if (flags.noSync) return;
  printSync(await syncProject(cwd, { config, force: Boolean(flags.force) }));
}

async function addInstructionTemplate(cwd, templateName, flags) {
  if (!templateName) throw new Error("missing template name. Usage: agentsync add <template>");
  const result = await addTemplate(cwd, templateName);
  console.log(`${formatStatus(result.status)} ${templateName} -> ${path.relative(cwd, result.sourcePath)}`);
  if (flags.noSync) return;
  printSync(await syncProject(cwd, { force: Boolean(flags.force) }));
}

function printInit(result) {
  console.log(`${result.configCreated ? "Created" : "Using"} agentsync.config.json`);
  console.log(`${result.sourceCreated ? "Created" : "Using"} ${result.config.source}`);
  if (result.syncResult) printSync(result.syncResult);
}

function printSync(result) {
  console.log(`Profile: ${result.profile}`);
  for (const item of result.results) {
    const suffix = item.reason ? ` (${item.reason})` : "";
    console.log(`${formatStatus(item.status)} ${item.path}${suffix}`);
  }
}

function printScan(scan) {
  console.log(`Found ${scan.entries.length} agent instruction file(s).`);
  if (scan.entries.length === 0) return;

  for (const entry of scan.entries) {
    const flags = [
      entry.generated ? "managed" : "manual",
      entry.empty ? "empty" : null,
      entry.outdated ? "outdated" : null,
    ]
      .filter(Boolean)
      .join(", ");
    console.log(`- ${entry.relativePath} [${entry.agent}; ${flags}]`);
  }

  console.log(`Distinct instruction variants: ${scan.distinctVariants}`);
  console.log(`Manual instruction variants: ${scan.distinctManualVariants}`);
  if (scan.hasConflicts) {
    console.log("Possible conflicts: multiple manual files contain different instruction bodies.");
  }
  if (scan.outdated.length > 0) {
    console.log(`Outdated managed files: ${scan.outdated.map((entry) => entry.relativePath).join(", ")}`);
  }
}

function printImport(result) {
  if (result.message) console.log(result.message);
  console.log(`${formatStatus(result.status)} imported ${result.importedCount} file(s)`);
  if (result.writtenPath) console.log(`Wrote ${path.relative(process.cwd(), result.writtenPath)}`);
}

function printStudio(result) {
  console.log(`Wrote ${path.relative(process.cwd(), result.outputPath)}`);
}

async function serveApp(cwd, flags) {
  const result = await startApp(cwd, {
    host: flags.host || "127.0.0.1",
    port: flags.port || 8787,
    open: Boolean(flags.open),
  });
  console.log(`Sync Agents app running at ${result.url}`);
  console.log("Press Ctrl+C to stop.");
}

function printList(kind) {
  if (!kind || kind === "agents") {
    console.log("Agents:");
    for (const id of TARGET_ORDER) {
      const target = TARGETS[id];
      console.log(`- ${id}: ${target.label} -> ${target.path}`);
    }
  }

  if (!kind || kind === "templates") {
    console.log("Templates:");
    for (const template of listTemplates()) {
      console.log(`- ${template.id}: ${template.title}`);
    }
  }
}

function printHelp() {
  console.log(`AgentSync

Write once, sync everywhere for AI coding agents.

Usage:
  agentsync init [--agents=claude,codex,cursor] [--yes]
  agentsync scan
  agentsync import [--append|--force]
  agentsync sync [--force|--dry-run]
  agentsync use <profile> [--no-sync]
  agentsync add <template> [--no-sync]
  agentsync studio [--output=.agent/studio.html]
  agentsync app [--port=8787] [--open]
  agentsync list [agents|templates]

Core files:
  agent.md                 shared source of truth
  agentsync.config.json    enabled targets and active profile

Supported agents:
  ${TARGET_ORDER.join(", ")}
`);
}

function formatStatus(status) {
  const labels = {
    created: "CREATE",
    updated: "UPDATE",
    unchanged: "OK    ",
    protected: "SKIP  ",
    "would-create": "PLAN  ",
    "would-update": "PLAN  ",
    replaced: "WRITE ",
    appended: "APPEND",
    "review-file": "REVIEW",
    empty: "EMPTY ",
  };
  return labels[status] || status.toUpperCase();
}

function toCamelCase(value) {
  return value.replace(/-([a-z])/g, (_, char) => char.toUpperCase());
}
