import { promises as fs } from "node:fs";
import path from "node:path";
import { renderTargets } from "./adapters.js";
import { loadConfig, readSource } from "./config.js";
import { readTextIfExists, listFilesRecursive, toPosixPath } from "./files.js";
import {
  cleanImportedMarkdown,
  hasGeneratedEnvelope,
  hashText,
  normalizeForComparison,
} from "./markdown.js";

const SCAN_DEFINITIONS = [
  { agent: "codex", path: "AGENTS.md" },
  { agent: "claude", path: "CLAUDE.md" },
  { agent: "gemini", path: "GEMINI.md" },
  { agent: "copilot", path: ".github/copilot-instructions.md" },
  { agent: "cursor", dir: ".cursor/rules", extensions: [".md", ".mdc"] },
  { agent: "windsurf", dir: ".windsurf/rules", extensions: [".md", ".mdc"] },
  { agent: "opencode", dir: ".opencode", extensions: [".md", ".mdc", ".txt"] },
];

export async function scanProject(cwd, options = {}) {
  const entries = [];
  const seen = new Set();

  for (const definition of SCAN_DEFINITIONS) {
    if (definition.path) {
      await maybeAddEntry(cwd, definition.agent, path.join(cwd, definition.path), entries, seen);
      continue;
    }

    const dir = path.join(cwd, definition.dir);
    const files = await listFilesRecursive(dir, {
      maxDepth: 3,
      includeExtensions: new Set(definition.extensions),
    });

    for (const file of files) {
      await maybeAddEntry(cwd, definition.agent, file, entries, seen);
    }
  }

  const config = options.config || (await loadConfig(cwd));
  const renderedByPath = new Map();
  try {
    const { content: sourceText } = await readSource(cwd, config);
    for (const target of renderTargets(sourceText, config)) {
      renderedByPath.set(toPosixPath(target.path), cleanImportedMarkdown(target.content));
    }
  } catch {
    // A project can be scanned before AgentSync is initialized.
  }

  const groups = groupEntries(entries);
  const manualGroups = groupEntries(entries.filter((entry) => !entry.generated));
  const distinctVariants = groups.size;
  const distinctManualVariants = manualGroups.size;

  for (const entry of entries) {
    const planned = renderedByPath.get(toPosixPath(entry.relativePath));
    entry.outdated = Boolean(
      planned &&
        hasGeneratedEnvelope(entry.content) &&
        normalizeForComparison(planned) !== normalizeForComparison(entry.content),
    );
  }

  return {
    entries: entries.sort((a, b) => a.relativePath.localeCompare(b.relativePath)),
    distinctVariants,
    distinctManualVariants,
    hasConflicts: distinctManualVariants > 1,
    outdated: entries.filter((entry) => entry.outdated),
    managed: entries.filter((entry) => entry.generated),
    manual: entries.filter((entry) => !entry.generated),
  };
}

function groupEntries(entries) {
  const groups = new Map();
  for (const entry of entries) {
    if (entry.empty) continue;
    const normalized = normalizeForComparison(entry.content);
    if (!normalized) continue;
    const key = hashText(normalized);
    const existing = groups.get(key) || [];
    existing.push(entry);
    groups.set(key, existing);
  }
  return groups;
}

async function maybeAddEntry(cwd, agent, filePath, entries, seen) {
  const relativePath = toPosixPath(path.relative(cwd, filePath));
  if (seen.has(relativePath)) return;
  seen.add(relativePath);

  const content = await readTextIfExists(filePath);
  if (content === null) return;

  const stat = await fs.stat(filePath);
  entries.push({
    agent,
    path: filePath,
    relativePath,
    content,
    size: stat.size,
    mtimeMs: stat.mtimeMs,
    generated: hasGeneratedEnvelope(content),
    empty: cleanImportedMarkdown(content).trim().length === 0,
    hash: hashText(cleanImportedMarkdown(content)),
  });
}
