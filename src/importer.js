import path from "node:path";
import { promises as fs } from "node:fs";
import { loadConfig } from "./config.js";
import { readTextIfExists, writeTextAtomic } from "./files.js";
import { scanProject } from "./scanner.js";
import { cleanImportedMarkdown, fenceImportedContent } from "./markdown.js";

export async function importProject(cwd, options = {}) {
  const config = options.config || (await loadConfig(cwd));
  const scan = await scanProject(cwd, { config });
  const entries = scan.entries.filter((entry) => !entry.empty);

  if (entries.length === 0) {
    return {
      status: "empty",
      writtenPath: null,
      importedCount: 0,
      message: "No existing agent instruction files found.",
    };
  }

  const importContent = buildImportedSource(entries);
  const sourcePath = path.resolve(cwd, config.source);
  const existingSource = await readTextIfExists(sourcePath);

  if (existingSource === null || options.force) {
    await writeTextAtomic(sourcePath, importContent);
    return {
      status: existingSource === null ? "created" : "replaced",
      writtenPath: sourcePath,
      importedCount: entries.length,
    };
  }

  if (options.append) {
    await backupSource(cwd, sourcePath, existingSource);
    await writeTextAtomic(
      sourcePath,
      `${existingSource.trim()}\n\n# Imported Existing Instructions\n\n${renderImportedEntries(entries)}\n`,
    );
    return {
      status: "appended",
      writtenPath: sourcePath,
      importedCount: entries.length,
    };
  }

  const reviewPath = path.resolve(cwd, ".agent/imported-context.md");
  await writeTextAtomic(reviewPath, importContent);
  return {
    status: "review-file",
    writtenPath: reviewPath,
    importedCount: entries.length,
    message: `${config.source} already exists, so imported content was written to .agent/imported-context.md.`,
  };
}

export function buildImportedSource(entries) {
  return [
    "# Project Overview",
    "",
    "TODO: Summarize this repository. The sections below were imported from existing agent instruction files.",
    "",
    "# Setup",
    "",
    "TODO: Add setup commands.",
    "",
    "# Build",
    "",
    "TODO: Add build commands.",
    "",
    "# Test",
    "",
    "TODO: Add test commands.",
    "",
    "# Code Style",
    "",
    "TODO: Consolidate coding conventions from the imported instructions.",
    "",
    "# Security Rules",
    "",
    "TODO: Add security boundaries, secrets handling, and permission rules.",
    "",
    "# Monorepo Notes",
    "",
    "TODO: Add package, app, and workspace notes if this is a monorepo.",
    "",
    "# Imported Existing Instructions",
    "",
    renderImportedEntries(entries),
    "",
    "# Profiles",
    "",
    "## frontend",
    "",
    "Focus on UI components, styling conventions, accessibility, and frontend tests.",
    "",
    "## backend",
    "",
    "Focus on APIs, persistence, migrations, background jobs, and integration tests.",
    "",
    "## security",
    "",
    "Treat authentication, authorization, secrets, and data access as high-risk areas.",
    "",
    "# Agent-Specific Overrides",
    "",
    "<!-- Add `## claude`, `## copilot`, `## cursor`, etc. when a target needs special instructions. -->",
    "",
  ].join("\n");
}

function renderImportedEntries(entries) {
  return entries
    .map((entry) => {
      const content = cleanImportedMarkdown(entry.content);
      return fenceImportedContent(`${entry.relativePath} (${entry.agent})`, content);
    })
    .join("\n\n");
}

async function backupSource(cwd, sourcePath, content) {
  const backupDir = path.resolve(cwd, ".agent/backups");
  await fs.mkdir(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupPath = path.join(backupDir, `agent.${stamp}.md`);
  await fs.writeFile(backupPath, content, "utf8");
}

