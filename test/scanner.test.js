import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createDefaultConfig, writeConfig } from "../src/config.js";
import { syncProject } from "../src/sync.js";
import { scanProject } from "../src/scanner.js";

test("scan does not treat adapted managed targets as manual conflicts", async () => {
  const cwd = await mkdtemp(path.join(os.tmpdir(), "agentsync-scan-"));
  const config = createDefaultConfig(["claude", "codex", "gemini"]);
  await writeConfig(cwd, config);
  await writeFile(path.join(cwd, "agent.md"), "# Project Overview\n\nHello\n", "utf8");
  await syncProject(cwd, { config });

  const scan = await scanProject(cwd, { config });

  assert.equal(scan.entries.length, 3);
  assert.equal(scan.hasConflicts, false);
  assert.equal(scan.distinctManualVariants, 0);
  assert.equal(scan.outdated.length, 0);
});

