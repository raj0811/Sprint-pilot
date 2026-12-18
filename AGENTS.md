# SprintPilot AI

SprintPilot AI is an AI-assisted project management and engineering intelligence SaaS for teams planning and delivering software. The goal is a secure, scalable multi-tenant product.

## Workspace and status

- `sprint-pilot-backend/` is a standalone npm and Git project using NestJS 12, Express and TypeScript 6. It uses Mongoose for MongoDB and requires a server-side `MONGODB_URI` at startup. See its `AGENTS.md` and `.env.example` for local configuration.
- `sprint-pilot-frontend/` is a standalone npm and Git project using Next.js 16 App Router, React 19, TypeScript 5 and Tailwind CSS 4. It renders the starter home page.
- The parent directory has no Git repository, shared npm workspace or root scripts. Read the relevant nested `AGENTS.md` before modifying either app. Run commands and inspect Git status in each affected app.

Planned capabilities include organizations, teams, roles, project leads, sprints, tasks, subtasks, backlogs, Kanban boards, editable project/sprint/task diagrams, and member skills, experience and workloads. Planned AI workflows include natural-language planning, stack and architecture recommendations, editable diagram generation, assignment and learning recommendations, dependencies, blockers, critical paths, execution order, sprint health and delivery forecasts, recovery options, standups, summaries and what-if simulations. Planned integrations include OpenAI, GitHub, Slack, Discord, Telegram and MCP for external agents.

## Engineering rules

- Use strict TypeScript, justify any `any`, and favor clear, cohesive code with simple boundaries. Preserve existing behavior and user changes. Keep changes scoped. Ask when important requirements are ambiguous. Get approval before installing packages, committing or pushing.
- Treat backend request/response schemas as the contract. Coordinate changes across repositories, preserve backward compatibility, and document intentional breaking changes and rollout order. Define error shapes and identifiers consistently. Verify both consumers and producers when the contract changes.
- Keep credentials out of source, client code, logs and evidence. Document configuration names, defaults and visibility without values. Enforce least privilege and organization isolation across requests, database access, caches, jobs, exports and AI context. Derive access from verified identity and membership.
- Treat prompts, external content and model output as untrusted. Validate output and references against schemas and domain rules before persistence. Require explicit user approval for significant AI-driven writes. Keep critical scheduling, permissions and calculations deterministic and testable.
- Run relevant lint, type, test and build checks using each app's commands. Cover behavior, failures and tenant boundaries where applicable. Record actual results and skipped checks. Keep setup, API contracts and consequential decisions current. Review each app's diff and keep approved commits focused.

## Codex One-Month Build Challenge

Track meaningful work across Understand, Plan, Build, Test, Review, Document, Ship and Automate. Use Codex capabilities where they fit the task, choose model and reasoning effort deliberately, and verify a working result grounded in a real delivery problem.

Judging weights provided for this project are Lifecycle Coverage and Depth (30), Codex Capability Use and Fit (25), Model and Reasoning-Effort Discipline (20), Working Result and Engineering Craft (15), and Problem Worth Solving and Originality (10).

For meaningful work in Codex Desktop or CLI, record the stage, objective, actual model and reasoning effort when available, selection rationale, capabilities used, changed files, engineering decisions, commands, checks and outcomes, errors and resolutions, human interventions, and commit or PR references when available. Use unknown for unavailable facts. Exclude credentials and sensitive information. Capture evidence alongside the work and use the established evidence destination when one exists.
