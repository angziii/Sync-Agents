import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createDefaultConfig, writeConfig } from "../src/config.js";
import { syncProject } from "../src/sync.js";

test("sync creates generated targets and protects manual files", async () => {
  const cwd = await mkdtemp(path.join(os.tmpdir(), "agentsync-sync-"));
  const config = createDefaultConfig(["claude", "codex"]);
  await writeConfig(cwd, config);
  await writeFile(path.join(cwd, "agent.md"), "# Project Overview\n\nHello\n", "utf8");
  await writeFile(path.join(cwd, "CLAUDE.md"), "manual claude notes\n", "utf8");

  const result = await syncProject(cwd, { config });

  assert.equal(result.results.find((item) => item.targetId === "claude").status, "protected");
  assert.equal(result.results.find((item) => item.targetId === "codex").status, "created");
  assert.match(await readFile(path.join(cwd, "AGENTS.md"), "utf8"), /agentsync:start/);
});

