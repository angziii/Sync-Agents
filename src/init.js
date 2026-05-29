import path from "node:path";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { ensureConfig } from "./config.js";
import { TARGET_ORDER, TARGETS } from "./constants.js";
import { pathExists, writeTextAtomic } from "./files.js";
import { syncProject } from "./sync.js";

export async function initProject(cwd, options = {}) {
  const enabledTargets = options.enabledTargets || (await chooseTargets(options));
  const { config, created } = await ensureConfig(cwd, {
    force: options.force,
    enabledTargets,
  });

  const sourcePath = path.resolve(cwd, config.source);
  let sourceCreated = false;
  if (!(await pathExists(sourcePath)) || options.force) {
    await writeTextAtomic(sourcePath, defaultAgentSource());
    sourceCreated = true;
  }

  const syncResult = options.skipSync
    ? null
    : await syncProject(cwd, { config, force: options.force, dryRun: options.dryRun });

  return {
    config,
    configCreated: created,
    sourceCreated,
    syncResult,
  };
}

async function chooseTargets(options) {
  if (options.yes) return TARGET_ORDER;

  if (!process.stdin.isTTY) {
    return TARGET_ORDER.filter((id) => TARGETS[id].enabledByDefault);
  }

  const rl = readline.createInterface({ input, output });
  const selected = [];
  try {
    output.write("Which agents do you use?\n");
    for (const id of TARGET_ORDER) {
      const target = TARGETS[id];
      const defaultAnswer = target.enabledByDefault ? "Y/n" : "y/N";
      const answer = (await rl.question(`  ${target.label} (${target.path}) [${defaultAnswer}] `))
        .trim()
        .toLowerCase();
      const enabled = answer
        ? ["y", "yes"].includes(answer)
        : target.enabledByDefault;
      if (enabled) selected.push(id);
    }
  } finally {
    rl.close();
  }

  return selected;
}

export function defaultAgentSource() {
  return [
    "# Project Overview",
    "",
    "Describe what this repository does, who uses it, and the architectural shape agents should understand before editing code.",
    "",
    "# Setup",
    "",
    "- Add dependency installation and local environment setup commands.",
    "",
    "# Build",
    "",
    "- Add build, type-check, and packaging commands.",
    "",
    "# Test",
    "",
    "- Add focused and full test commands.",
    "- Explain which checks are required before changes are considered done.",
    "",
    "# Code Style",
    "",
    "- Follow existing project patterns before introducing new abstractions.",
    "- Keep changes scoped to the requested behavior.",
    "- Prefer structured parsers and framework helpers over ad hoc string manipulation.",
    "",
    "# Security Rules",
    "",
    "- Do not commit secrets, tokens, private keys, or `.env` values.",
    "- Do not bypass authentication, authorization, or data access controls.",
    "- Call out security-sensitive changes in the final summary.",
    "",
    "# Monorepo Notes",
    "",
    "- Add package, app, and workspace ownership notes if this repository is a monorepo.",
    "",
    "# Profiles",
    "",
    "## frontend",
    "",
    "- Emphasize component conventions, design system usage, accessibility, and UI verification.",
    "",
    "## backend",
    "",
    "- Emphasize API contracts, database changes, background jobs, and integration tests.",
    "",
    "## security",
    "",
    "- Treat auth, permissions, secrets, dependency updates, and data handling as high-risk.",
    "",
    "## refactor",
    "",
    "- Preserve behavior, keep diffs mechanical where possible, and verify with existing tests.",
    "",
    "## docs",
    "",
    "- Optimize for accuracy, examples, and keeping documentation close to current code.",
    "",
    "# Agent-Specific Overrides",
    "",
    "<!-- Optional examples:",
    "## claude",
    "Use longer reasoning summaries when explaining architecture tradeoffs.",
    "",
    "## copilot",
    "Keep suggestions concise and focused on style, tests, and security.",
    "-->",
    "",
  ].join("\n");
}

