import path from "node:path";
import { loadConfig } from "./config.js";
import { readTextIfExists, writeTextAtomic } from "./files.js";

export const TEMPLATES = {
  "nextjs-supabase": {
    title: "Next.js + Supabase",
    content: [
      "# Template: nextjs-supabase",
      "",
      "## Setup",
      "",
      "- Use the package manager already present in the repo.",
      "- Keep local environment values in `.env.local`; never commit service keys.",
      "- Run Supabase migrations through the project-approved workflow before touching production data.",
      "",
      "## Build",
      "",
      "- Build with the existing Next.js script before shipping shared UI or route changes.",
      "- Treat App Router server/client component boundaries as intentional.",
      "",
      "## Test",
      "",
      "- Run unit tests for touched components, API routes, and database helpers.",
      "- For auth or RLS changes, add a focused regression test or manual verification note.",
      "",
      "## Code Style",
      "",
      "- Prefer server components for data loading unless interactivity requires a client component.",
      "- Keep Supabase queries typed and scoped; avoid broad `select('*')` in new code.",
      "",
      "## Security Rules",
      "",
      "- Never expose Supabase service-role keys to the browser.",
      "- Do not bypass row-level security in application code.",
    ].join("\n"),
  },
  rails: {
    title: "Rails",
    content: [
      "# Template: rails",
      "",
      "## Setup",
      "",
      "- Use the checked-in Ruby and package manager versions.",
      "- Run database setup and migrations through the existing Rails tasks.",
      "",
      "## Test",
      "",
      "- Run focused model, request, job, or system tests for changed behavior.",
      "- Add regression coverage for validations, callbacks, policies, and migrations.",
      "",
      "## Code Style",
      "",
      "- Keep business rules in models, services, policies, or jobs according to existing patterns.",
      "- Avoid introducing new gems unless the value is clear and the maintenance cost is small.",
      "",
      "## Security Rules",
      "",
      "- Treat strong parameters, authorization policies, and SQL fragments as high-risk.",
    ].join("\n"),
  },
  "monorepo-turborepo": {
    title: "Turborepo Monorepo",
    content: [
      "# Template: monorepo-turborepo",
      "",
      "## Monorepo Notes",
      "",
      "- Identify the affected app or package before editing shared code.",
      "- Respect package boundaries and existing workspace dependency direction.",
      "- Prefer workspace-aware commands and filters when running builds or tests.",
      "",
      "## Build",
      "",
      "- Use the repo's Turborepo tasks for build, lint, and test pipelines.",
      "",
      "## Code Style",
      "",
      "- Keep shared packages framework-neutral unless they are already app-specific.",
    ].join("\n"),
  },
  "python-fastapi": {
    title: "Python FastAPI",
    content: [
      "# Template: python-fastapi",
      "",
      "## Setup",
      "",
      "- Use the existing virtual environment, dependency manager, and settings module.",
      "- Keep secrets in environment variables or the configured secret store.",
      "",
      "## Test",
      "",
      "- Add or update tests for routes, dependencies, validation, and persistence changes.",
      "- Prefer focused pytest targets during development, then run the broader suite before delivery.",
      "",
      "## Code Style",
      "",
      "- Keep request and response models explicit with Pydantic.",
      "- Put side effects behind services or dependencies rather than route bodies when complexity grows.",
      "",
      "## Security Rules",
      "",
      "- Validate auth dependencies and tenant/data ownership checks for protected routes.",
    ].join("\n"),
  },
  "ai-saas": {
    title: "AI SaaS",
    content: [
      "# Template: ai-saas",
      "",
      "## Security Rules",
      "",
      "- Never log API keys, prompts containing secrets, private files, or customer data.",
      "- Keep model/provider configuration isolated from user-controlled input.",
      "- Treat billing, quota, org membership, and permission checks as high-risk.",
      "",
      "## Test",
      "",
      "- Cover provider failures, retries, cancellation, rate limits, and streaming edge cases.",
      "",
      "## Code Style",
      "",
      "- Keep provider adapters behind a stable interface.",
      "- Make prompt templates versioned, reviewable, and testable when they affect product behavior.",
    ].join("\n"),
  },
};

export async function addTemplate(cwd, templateName) {
  const template = TEMPLATES[templateName];
  if (!template) {
    const known = Object.keys(TEMPLATES).join(", ");
    throw new Error(`unknown template "${templateName}". Available templates: ${known}`);
  }

  const config = await loadConfig(cwd);
  const sourcePath = path.resolve(cwd, config.source);
  const existing = (await readTextIfExists(sourcePath)) || "";
  const marker = `<!-- agentsync:template ${templateName} -->`;

  if (existing.includes(marker)) {
    return { status: "unchanged", templateName, sourcePath };
  }

  const nextContent = [
    existing.trim(),
    "",
    marker,
    template.content.trim(),
    `<!-- /agentsync:template ${templateName} -->`,
    "",
  ]
    .filter(Boolean)
    .join("\n");

  await writeTextAtomic(sourcePath, nextContent);
  return { status: existing ? "appended" : "created", templateName, sourcePath };
}

export function listTemplates() {
  return Object.entries(TEMPLATES).map(([id, template]) => ({
    id,
    title: template.title,
  }));
}

