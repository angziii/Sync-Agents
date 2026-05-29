import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createDefaultConfig, writeConfig } from "../src/config.js";
import { writeStudio } from "../src/studio.js";

test("studio writes a static dashboard", async () => {
  const cwd = await mkdtemp(path.join(os.tmpdir(), "agentsync-studio-"));
  const config = createDefaultConfig(["claude"]);
  await writeConfig(cwd, config);
  await writeFile(path.join(cwd, "agent.md"), "# Project Overview\n\nHello\n", "utf8");

  const result = await writeStudio(cwd);
  const html = await readFile(result.outputPath, "utf8");

  assert.match(html, /AgentSync Studio/);
  assert.match(html, /Claude Code/);
  assert.match(html, /agentsync sync/);
});

