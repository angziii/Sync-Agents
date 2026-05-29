import { promises as fs } from "node:fs";
import path from "node:path";
import { CONFIG_FILE, DEFAULT_SOURCE, TARGET_ORDER, TARGETS } from "./constants.js";
import { pathExists, readTextIfExists, writeTextAtomic } from "./files.js";

export function createDefaultConfig(enabledTargets = null) {
  const enabledSet = enabledTargets ? new Set(enabledTargets) : null;
  const targets = {};

  for (const id of TARGET_ORDER) {
    const target = TARGETS[id];
    targets[id] = {
      enabled: enabledSet ? enabledSet.has(id) : target.enabledByDefault,
      path: target.path,
    };
    if (target.globs) targets[id].globs = target.globs;
    if (target.alwaysApply !== undefined) targets[id].alwaysApply = target.alwaysApply;
  }

  return {
    source: DEFAULT_SOURCE,
    activeProfile: "default",
    targets,
  };
}

export async function loadConfig(cwd) {
  const configPath = path.join(cwd, CONFIG_FILE);
  const raw = await readTextIfExists(configPath);
  if (!raw) return createDefaultConfig();

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new Error(`${CONFIG_FILE} is not valid JSON: ${error.message}`);
  }

  return normalizeConfig(parsed);
}

export function normalizeConfig(config) {
  const base = createDefaultConfig();
  const normalized = {
    ...base,
    ...config,
    source: config.source || base.source,
    activeProfile: config.activeProfile || "default",
    targets: {},
  };

  for (const id of TARGET_ORDER) {
    const targetDefaults = base.targets[id];
    const target = config.targets?.[id] || {};
    normalized.targets[id] = {
      ...targetDefaults,
      ...target,
      enabled: Boolean(target.enabled ?? targetDefaults.enabled),
      path: target.path || targetDefaults.path,
    };
  }

  return normalized;
}

export async function writeConfig(cwd, config) {
  const filePath = path.join(cwd, CONFIG_FILE);
  await writeTextAtomic(filePath, `${JSON.stringify(normalizeConfig(config), null, 2)}\n`);
}

export async function ensureConfig(cwd, options = {}) {
  const configPath = path.join(cwd, CONFIG_FILE);
  if ((await pathExists(configPath)) && !options.force) {
    return {
      created: false,
      config: await loadConfig(cwd),
    };
  }

  const config = createDefaultConfig(options.enabledTargets || null);
  await writeConfig(cwd, config);
  return { created: true, config };
}

export async function readSource(cwd, config) {
  const sourcePath = path.resolve(cwd, config.source);
  const content = await readTextIfExists(sourcePath);
  if (content === null) {
    throw new Error(`source file not found: ${config.source}`);
  }
  return { sourcePath, content };
}

export async function sourceExists(cwd, config) {
  return pathExists(path.resolve(cwd, config.source));
}

export async function updateActiveProfile(cwd, profile) {
  const config = await loadConfig(cwd);
  config.activeProfile = profile;
  await writeConfig(cwd, config);
  return config;
}

export async function loadPackageVersion() {
  const packagePath = path.resolve(new URL("..", import.meta.url).pathname, "package.json");
  try {
    const raw = await fs.readFile(packagePath, "utf8");
    return JSON.parse(raw).version || "0.0.0";
  } catch {
    return "0.0.0";
  }
}

