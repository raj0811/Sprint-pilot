# SprintPilot AI frontend

This Next.js App Router application uses React, Tailwind CSS and the `@/*` alias. Routes live in the root `app/` directory.

## Local development

Install this repository's dependencies using its lockfile. Start the backend with its own environment configuration, then run `npm run dev` here and open http://localhost:3005. The home page routes to sign-in; the dashboard requires an authenticated session.

Set `NEXT_PUBLIC_BACKEND_BASE_URL` to the browser-accessible backend HTTP(S) origin (default `http://localhost:4005`) before starting or building Next.js. Set server-only `BACKEND_BASE_URL` for OAuth and session handlers. See `.env.example`. The backend `CORS_ORIGINS` allowlist must include the frontend origin (default `http://localhost:3005`). Browser application requests go directly to the backend. The backend must expose `/auth/*`, `/projects/*` and `GET /api/v1/health` before deploying this frontend.

The app provides `/login`, `/register`, and `/dashboard`. After registration, the user returns to sign-in; a successful login opens the dashboard and stores the 30-day bearer token in `localStorage`. Dashboard calls send it as an Authorization header directly to guarded backend routes. Frontend OAuth callback and session routes maintain the session cookie and restore the bearer token after Google sign-in. Overview summarizes projects and lists all project sprints; selecting a project opens its description, key feature checklist, sprint tabs and only the selected sprint's tasks. Project features include descriptions, persisted completion checkboxes and comments. Tasks can be reordered with drag-and-drop or keyboard reorder controls, moved to another sprint or project, and dropped onto a task to become a subtask. Top-level task moves also carry their subtasks. Tasks support descriptions, comments and workflow statuses (`todo`, `progress`, `done`, `blocked`, `hold`, `qa`, `review`, `rollbacked`). The dashboard also offers a remembered light/dark theme toggle plus sidebar sign-out.

Route failures render `app/error.tsx`, root layout failures render `app/global-error.tsx`, and transitions can show `app/loading.tsx`. Backend health calls live in `lib/api/backend.ts`; browser application calls use `lib/api/client.ts`, and server OAuth and session calls use `lib/api/proxy.ts`.

## Checks

- `npm run lint`
- `npm run build`
- `npm start` to serve the production build on port 3005
