# Sidebar project ordering

- Stages covered include Understand, Plan, Build, Test, Review, and Document. The objective was to let users rearrange projects in the dashboard sidebar.
- Actual model and reasoning effort are unknown. A single Codex session fit the focused frontend change. Capabilities used included workspace search, local Next.js documentation, patch editing, Git review, and frontend checks.
- Changed files include `app/dashboard/dashboard.tsx`, `app/globals.css`, and this entry.
- Project order uses stable project IDs and browser storage scoped to the verified account ID. The sidebar ranks projects already in the saved order and appends other projects in API order. Drag handles and arrow buttons share the same reorder logic. Project drag events use a dedicated data type to keep task transfers distinct.
- `npm.cmd run lint`, `node_modules\.bin\tsc.cmd --noEmit`, `npm.cmd run build`, and `git diff --check` passed. Production startup on port 3005 encountered an existing listener. Authenticated drag, keyboard, and touch behavior were not exercised in a browser.
- Human intervention beyond the request and commit or PR references are unavailable.
