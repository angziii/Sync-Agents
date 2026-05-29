import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createDefaultConfig, writeConfig } from "../src/config.js";
import { importProject } from "../src/importer.js";

test("import creates agent.md from existing instruction files", async () => {
  const cwd = await mkdtemp(path.join(os.tmpdir(), "agentsync-import-"));
  const config = createDefaultConfig(["claude"]);
  await writeConfig(cwd, config);
  await writeFile(path.join(cwd, "CLAUDE.md"), "# Claude\n\nUse tests.\n", "utf8");

  const result = await importProject(cwd, { config });
  const source = await readFile(path.join(cwd, "agent.md"), "utf8");

  assert.equal(result.status, "created");
  assert.equal(result.importedCount, 1);
  assert.match(source, /Imported Existing Instructions/);
  assert.match(source, /CLAUDE\.md \(claude\)/);
});

