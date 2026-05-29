import crypto from "node:crypto";
import { AGENT_ALIASES, SECTION_ALIASES, SOURCE_SECTION_ORDER } from "./constants.js";

export function ensureTrailingNewline(text) {
  return text.endsWith("\n") ? text : `${text}\n`;
}

export function normalizeNewlines(text) {
  return text.replace(/\r\n?/g, "\n");
}

export function slugify(text) {
  return text
    .trim()
    .toLowerCase()
    .replace(/[`*_~]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function hashText(text) {
  return crypto.createHash("sha256").update(normalizeNewlines(text)).digest("hex");
}

export function stripGeneratedEnvelope(text) {
  return normalizeNewlines(text)
    .replace(/<!-- agentsync:start[\s\S]*?-->\n?/g, "")
    .replace(/<!-- agentsync:end -->\n?/g, "")
    .trim();
}

export function hasGeneratedEnvelope(text) {
  return /<!-- agentsync:start\b/.test(text) && /<!-- agentsync:end -->/.test(text);
}

export function stripMarkdownFrontmatter(text) {
  const normalized = normalizeNewlines(text);
  if (!normalized.startsWith("---\n")) return normalized;
  const end = normalized.indexOf("\n---\n", 4);
  if (end === -1) return normalized;
  return normalized.slice(end + 5);
}

export function cleanImportedMarkdown(text) {
  return stripMarkdownFrontmatter(stripGeneratedEnvelope(text)).trim();
}

export function equivalentText(a, b) {
  return stripGeneratedEnvelope(a).trim() === stripGeneratedEnvelope(b).trim();
}

export function normalizeForComparison(text) {
  return cleanImportedMarkdown(text)
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .toLowerCase();
}

export function parseAgentDocument(markdown) {
  const normalized = normalizeNewlines(markdown);
  const h1Groups = splitByHeading(normalized, 1);
  const sections = new Map();
  const profiles = new Map();
  const agentOverrides = new Map();

  for (const group of h1Groups) {
    const groupSlug = slugify(group.title);
    if (isProfilesHeading(groupSlug)) {
      for (const child of splitByHeading(group.content, 2)) {
        profiles.set(slugify(stripProfilePrefix(child.title)), child.content.trim());
      }
      continue;
    }

    if (isAgentOverridesHeading(groupSlug)) {
      for (const child of splitByHeading(group.content, 2)) {
        const childSlug = slugify(child.title);
        const target = Object.entries(AGENT_ALIASES).find(([, aliases]) =>
          aliases.includes(childSlug),
        );
        if (target) {
          agentOverrides.set(target[0], child.content.trim());
        }
      }
      continue;
    }

    sections.set(groupSlug, {
      title: group.title,
      content: group.content.trim(),
    });
  }

  return {
    raw: normalized.trim(),
    sections,
    profiles,
    agentOverrides,
    getSection: (canonical) => getSection(sections, canonical),
    getProfile: (profileName) => profiles.get(slugify(profileName)),
    getAgentOverride: (agentId) => agentOverrides.get(agentId),
  };
}

export function splitByHeading(markdown, level) {
  const normalized = normalizeNewlines(markdown);
  const lines = normalized.split("\n");
  const headingPattern = new RegExp(`^#{${level}}\\s+(.+?)\\s*$`);
  const groups = [];
  let current = null;

  for (const line of lines) {
    const match = line.match(headingPattern);
    if (match) {
      if (current) groups.push(current);
      current = { title: match[1].trim(), contentLines: [] };
      continue;
    }

    if (current) {
      current.contentLines.push(line);
    }
  }

  if (current) groups.push(current);

  return groups.map((group) => ({
    title: group.title,
    content: group.contentLines.join("\n").trim(),
  }));
}

export function renderKnownSections(document) {
  return SOURCE_SECTION_ORDER.map((title) => {
    const slug = slugify(title);
    const section = document.getSection(slug);
    if (!section || !section.content.trim()) return null;
    return { title, content: section.content.trim() };
  }).filter(Boolean);
}

export function fenceImportedContent(title, content) {
  return [`## ${title}`, "", content.trim()].join("\n");
}

function getSection(sections, canonical) {
  const aliases = SECTION_ALIASES[canonical] || [canonical];
  for (const alias of aliases) {
    if (sections.has(alias)) return sections.get(alias);
  }
  return null;
}

function isProfilesHeading(slug) {
  return ["profiles", "profile", "profile-overrides", "mode-profiles"].includes(slug);
}

function isAgentOverridesHeading(slug) {
  return [
    "agent-specific-overrides",
    "agent-overrides",
    "agent-specific",
    "target-overrides",
  ].includes(slug);
}

function stripProfilePrefix(title) {
  return title.replace(/^profile\s*:\s*/i, "").trim();
}

