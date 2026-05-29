import path from "node:path";
import { loadConfig, readSource } from "./config.js";
import { resolveProjectPath, readTextIfExists, writeTextAtomic } from "./files.js";
import { equivalentText, hasGeneratedEnvelope } from "./markdown.js";
import { renderTargets } from "./adapters.js";

export async function syncProject(cwd, options = {}) {
  const config = options.config || (await loadConfig(cwd));
  const { content: sourceText } = await readSource(cwd, config);
  const renderedTargets = renderTargets(sourceText, config);
  const results = [];

  for (const target of renderedTargets) {
    const targetPath = resolveProjectPath(cwd, target.path);
    const existing = await readTextIfExists(targetPath);

    if (existing !== null && equivalentText(existing, target.content)) {
      results.push({ ...target, status: "unchanged" });
      continue;
    }

    if (existing !== null && !hasGeneratedEnvelope(existing) && !options.force) {
      results.push({
        ...target,
        status: "protected",
        reason: "existing file is not managed by AgentSync",
      });
      continue;
    }

    if (options.dryRun) {
      results.push({ ...target, status: existing === null ? "would-create" : "would-update" });
      continue;
    }

    await writeTextAtomic(targetPath, target.content);
    results.push({ ...target, status: existing === null ? "created" : "updated" });
  }

  return {
    source: path.resolve(cwd, config.source),
    profile: config.activeProfile,
    results,
  };
}

