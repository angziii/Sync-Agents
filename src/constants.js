export const CONFIG_FILE = "agentsync.config.json";
export const DEFAULT_SOURCE = "agent.md";

export const TARGET_ORDER = [
  "codex",
  "claude",
  "gemini",
  "copilot",
  "cursor",
  "windsurf",
  "opencode",
];

export const TARGETS = {
  codex: {
    id: "codex",
    label: "Codex / AGENTS.md",
    path: "AGENTS.md",
    enabledByDefault: true,
  },
  claude: {
    id: "claude",
    label: "Claude Code",
    path: "CLAUDE.md",
    enabledByDefault: true,
  },
  gemini: {
    id: "gemini",
    label: "Gemini CLI",
    path: "GEMINI.md",
    enabledByDefault: true,
  },
  copilot: {
    id: "copilot",
    label: "GitHub Copilot",
    path: ".github/copilot-instructions.md",
    enabledByDefault: false,
  },
  cursor: {
    id: "cursor",
    label: "Cursor rules",
    path: ".cursor/rules/project.mdc",
    enabledByDefault: false,
    globs: "**/*",
    alwaysApply: true,
  },
  windsurf: {
    id: "windsurf",
    label: "Windsurf rules",
    path: ".windsurf/rules/project.md",
    enabledByDefault: false,
    globs: "**/*",
    alwaysApply: true,
  },
  opencode: {
    id: "opencode",
    label: "OpenCode",
    path: ".opencode/AGENTS.md",
    enabledByDefault: false,
  },
};

export const SOURCE_SECTION_ORDER = [
  "Project Overview",
  "Setup",
  "Build",
  "Test",
  "Code Style",
  "Security Rules",
  "Monorepo Notes",
];

export const SECTION_ALIASES = {
  "project-overview": ["project-overview", "overview", "project-context", "context"],
  setup: ["setup", "install", "installation", "bootstrap"],
  build: ["build", "compile"],
  test: ["test", "tests", "testing"],
  "code-style": ["code-style", "coding-style", "style", "conventions"],
  "security-rules": ["security-rules", "security", "safety"],
  "monorepo-notes": ["monorepo-notes", "monorepo", "repository-layout", "repo-layout"],
};

export const AGENT_ALIASES = {
  codex: ["codex", "agents", "agents-md", "agend-md", "openai-codex"],
  claude: ["claude", "claude-code", "anthropic"],
  gemini: ["gemini", "gemini-cli", "google-gemini"],
  copilot: ["copilot", "github-copilot", "github"],
  cursor: ["cursor", "cursor-rules"],
  windsurf: ["windsurf", "codeium"],
  opencode: ["opencode", "open-code"],
};

