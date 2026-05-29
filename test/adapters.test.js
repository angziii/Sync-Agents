import test from "node:test";
import assert from "node:assert/strict";
import { createDefaultConfig } from "../src/config.js";
import { renderTargets } from "../src/adapters.js";

const source = `# Project Overview

Example repo.

# Build

- npm run build

# Test

- npm test

# Code Style

- Keep changes scoped.

# Profiles

## frontend

- Verify responsive UI.

# Agent-Specific Overrides

## claude

- Explain architecture tradeoffs when relevant.
`;

test("renders adapted files for enabled targets", () => {
  const config = createDefaultConfig(["claude", "copilot", "cursor"]);
  config.activeProfile = "frontend";
  const targets = renderTargets(source, config);
  const byId = new Map(targets.map((target) => [target.targetId, target]));

  assert.equal(targets.length, 3);
  assert.match(byId.get("claude").content, /# CLAUDE\.md/);
  assert.match(byId.get("claude").content, /Active Profile: frontend/);
  assert.match(byId.get("claude").content, /Claude Code Override/);
  assert.match(byId.get("copilot").content, /# GitHub Copilot Instructions/);
  assert.match(byId.get("cursor").content, /alwaysApply: true/);
});

