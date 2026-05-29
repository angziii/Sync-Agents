import { promises as fs } from "node:fs";
import path from "node:path";

export function resolveProjectPath(cwd, relativePath) {
  return path.resolve(cwd, relativePath);
}

export async function pathExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

export async function readTextIfExists(filePath) {
  try {
    return await fs.readFile(filePath, "utf8");
  } catch (error) {
    if (error && error.code === "ENOENT") return null;
    throw error;
  }
}

export async function writeTextAtomic(filePath, content) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tempPath = path.join(
    path.dirname(filePath),
    `.${path.basename(filePath)}.${process.pid}.${Date.now()}.tmp`,
  );
  await fs.writeFile(tempPath, content, "utf8");
  await fs.rename(tempPath, filePath);
}

export async function listFilesRecursive(root, options = {}) {
  const {
    maxDepth = 3,
    includeExtensions = null,
    ignoreNames = new Set([".git", "node_modules", "dist", "coverage"]),
  } = options;

  const results = [];

  async function walk(current, depth) {
    if (depth > maxDepth) return;

    let entries;
    try {
      entries = await fs.readdir(current, { withFileTypes: true });
    } catch (error) {
      if (error && error.code === "ENOENT") return;
      throw error;
    }

    for (const entry of entries) {
      if (ignoreNames.has(entry.name)) continue;
      const entryPath = path.join(current, entry.name);

      if (entry.isDirectory()) {
        await walk(entryPath, depth + 1);
        continue;
      }

      if (!entry.isFile()) continue;
      if (includeExtensions && !includeExtensions.has(path.extname(entry.name))) continue;
      results.push(entryPath);
    }
  }

  await walk(root, 0);
  return results.sort();
}

export function toPosixPath(filePath) {
  return filePath.split(path.sep).join("/");
}

