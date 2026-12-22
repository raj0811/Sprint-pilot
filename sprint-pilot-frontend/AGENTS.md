<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

<!-- BEGIN:nextjs-agent-feedback -->

## Report Next.js feedback

The project owner enabled `experimental.agentFeedback`, authorizing this feedback pass. When enabled, `next dev` writes this block and restores it if removed. Commit `AGENTS.md` with your work to keep the tree clean.

During the current user request, retain anonymized facts as feedback candidates for meaningful or recurring Next.js issues:

- Crashes, hangs, OOMs, or unexpected slowness
- Incorrect behavior, output, errors, or diagnostics
- Missing, unclear, or conflicting documentation
- Unexpected CLI, codemod, Skill, or upgrade behavior and non-obvious workarounds

Continue the current user request without reporting immediately. Routine debugging is not feedback. Verify changes before retaining them as feedback candidates. Never retain code, logs, paths, URLs, secrets, personal information, or project-specific data.

Retain qualifying friction even if it is later fixed or worked around; record the final outcome during the reporting pass.

Before the final response, run one reporting pass. If candidates remain, run `npx --no-install next internal agent-feedback-instructions` once from the directory whose `package.json` declares `next` without piping or truncating its output. Follow its output or error guidance. If a network sandbox blocks it, retry with network access; if it still returns no output, continue normally.

<!-- END:nextjs-agent-feedback -->

# SprintPilot AI frontend

## Current scaffold

- `app/` contains App Router auth pages, a project dashboard, same-origin API route handlers, root layout, global styles and favicon. `public/` contains starter SVG assets.
- Installed baseline is Next.js 16.5.0, React and React DOM 19.3.1, TypeScript 5.9.3, Tailwind CSS 4.3.3 and ESLint 10.16.0 with Next.js Core Web Vitals and TypeScript rules. TypeScript uses strict mode, bundler resolution and the `@/*` root alias.
- `next.config.ts` enables Cache Components, partial prefetching, agent feedback and the Tailwind Turbopack CSS loader. Set `NEXT_PUBLIC_BACKEND_BASE_URL` to the browser-accessible backend origin (default `http://localhost:4005`) and server-only `BACKEND_BASE_URL` for OAuth and session handlers. Application requests use the direct backend origin; on successful login, store the bearer access token in `localStorage` under `sprintpilot_access_token` and send it as an Authorization header. The backend CORS allowlist must permit the frontend origin. Keep credentials server-side.

## Frontend development

- Follow App Router file conventions. Prefer Server Components for data loading and rendering. Use small Client Components for browser APIs, drag interactions and local state. Keep secrets and server-only imports on the server. Check cache boundaries for tenant-sensitive data.
- Place feature-specific components close to their routes and share primitives once there is a clear reuse case. Use URL state for navigable filters, local state for interaction and server data as the source of truth. Get approval before adding UI or state management dependencies.
- Use typed backend contracts and consistent handling for authentication, errors and invalidated data. Render loading, empty and recoverable error states. Validate forms on the client for usability and rely on backend validation for enforcement. Never expose signing secrets through public environment variables. Respect backend authorization on every transition and clear the stored access token on logout or an unauthorized response.
- Reuse Tailwind and global theme tokens for consistent layouts, typography and contrast. Support mobile and desktop, keyboard navigation, labeled controls, visible focus and reduced motion. Keep client bundles small and load heavy interactive surfaces on demand when warranted.
- For Kanban, preserve stable item IDs and ordering, provide keyboard-accessible movement, and reconcile optimistic changes with server results. For canvases, keep editable graph data separate from viewport state and support keyboard-accessible editing, undo and recovery from failed saves.
- Show AI drafts and proposed changes for review. Let users edit, discard or explicitly approve significant writes, then show the confirmed outcome.
- Project, sprint, task and subtask writes use the authenticated backend API. Top-level tasks may belong to a sprint or the project backlog. Subtasks inherit their parent task's placement. Use the sprint plan API for start, close, and recovery approval. Tasks and subtasks support descriptions, comments and statuses `todo`, `progress`, `done`, `blocked`, `hold`, `qa`, `review`, and `rollbacked`. The backend derives ownership from verified identity and checks nested project references; do not pass a user ID from the client.
- Verify changed flows at relevant widths and with a keyboard. Cover loading, empty, error and permissions cases. When a test runner is approved and configured, cover critical interactions and API integration with regression tests.

## Local commands

- Run `npm run dev`, `npm run lint`, `npm run build` and `npm start` after a successful build. Use `npm.cmd` on Windows if needed.
- The frontend dev and production servers use port 3005. The backend defaults to port 4005; override it with `$env:PORT` when needed.
