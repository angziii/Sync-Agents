import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createDefaultConfig, writeConfig } from "../src/config.js";
import { startApp } from "../src/app.js";

test("local app can read, edit, and sync agent instructions", async () => {
  const cwd = await mkdtemp(path.join(os.tmpdir(), "agentsync-app-"));
  const config = createDefaultConfig(["claude", "codex"]);
  await writeConfig(cwd, config);
  await writeFile(path.join(cwd, "agent.md"), "# Project Overview\n\nHello\n", "utf8");

  const { server, url } = await startApp(cwd, { port: 0 });
  try {
    const stateResponse = await fetch(new URL("/api/state", url));
    const state = await stateResponse.json();

    assert.equal(state.config.source, "agent.md");
    assert.equal(state.source.includes("Hello"), true);

    const saveResponse = await fetch(new URL("/api/source", url), {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ content: "# Project Overview\n\nChanged from app\n" }),
    });
    assert.equal(saveResponse.ok, true);

    const syncResponse = await fetch(new URL("/api/sync", url), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    assert.equal(syncResponse.ok, true);

    const claude = await readFile(path.join(cwd, "CLAUDE.md"), "utf8");
    assert.match(claude, /Changed from app/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

