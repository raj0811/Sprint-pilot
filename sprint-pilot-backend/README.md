<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## Project setup

```bash
$ npm install
```

## Compile and run the project

Use `.env.example` as a reference for your local `.env`. Set `MONGODB_URI` to
your MongoDB connection URI or provide it through the process environment. Set
`PORT` to override the default HTTP port of 4005. The backend validates the URI
and connects to MongoDB before it starts listening for HTTP requests. Set
`JWT_SECRET` to a random secret of at least 32 bytes; it signs 30-day access
tokens and must remain server-side.

```bash
# development
$ npm run start

# watch mode
$ npm run start:dev

# production mode
$ npm run start:prod
```

See [Foundation architecture](docs/architecture.md) for the tenant design, API conventions and rollout order. Set `CORS_ORIGINS` to a comma-separated list of allowed browser origins. It defaults to the local frontend at port 3005. An empty value denies cross-origin access.

## Health check

`GET /api/v1/health` is an unauthenticated liveness check. A responding server
returns HTTP 200 with `{"status":"ok"}` and `Cache-Control: no-store`.
The check covers the HTTP server only. The legacy `GET /health` alias is also supported.

```bash
curl http://localhost:4005/api/v1/health
```

## Authentication

- `POST /auth/register` accepts `{ "name", "email", "password" }`; passwords must be 12–128 characters. It returns a public user profile and an `accessToken`.
- `POST /auth/login` accepts `{ "email", "password" }` and returns the same response shape.
- `GET /auth/me` requires `Authorization: Bearer <accessToken>` and returns the signed-in user ID and email.

Passwords are stored as salted Node.js scrypt hashes. JWTs use HS256 and expire 30 days after issuance. Previously issued tokens keep their original expiration. User database models are defined under `src/database/schema` and accessed by feature services through `DatabaseService`.

## Project planning API

All project planning routes require `Authorization: Bearer <accessToken>`. The authenticated account owns every returned and created resource; ownership is taken from the JWT and cannot be supplied in the request body.

| Method and route | Purpose | Request fields |
| --- | --- | --- |
| `GET /projects` | List owned projects | — |
| `POST /projects` | Create a project | `name`, optional `description` |
| `PATCH /projects/:projectId` | Edit an owned project and return its updated details | `name`, optional `description` |
| `DELETE /projects/:projectId` | Remove an owned project from the workspace and return 204 | — |
| `POST /projects/:projectId/logo` | Replace the project logo and return its image metadata | Multipart form with a single `image` file |
| `POST /projects/:projectId/links` | Attach a link and return its ID, label, URL, and optional icon | `label`, `url` (HTTP or HTTPS), optional `icon` (lowercase Lucide name, such as `git-fork`), optional `iconColor` |
| `PATCH /projects/:projectId/links/:linkId` | Save the link and return the updated record | `label`, `url`, optional `icon` and `iconColor` |
| `DELETE /projects/:projectId/links/:linkId` | Remove a project link and return 204 | None |
| `GET /projects/:projectId/canvases/:scope/:scopeId` | List canvas titles and revisions for an owned parent | — |
| `POST /projects/:projectId/canvases/:scope/:scopeId` | Create an empty canvas | `title` |
| `GET /projects/:projectId/canvases/:scope/:scopeId/:canvasId` | Read a canvas and its elements | — |
| `PATCH /projects/:projectId/canvases/:scope/:scopeId/:canvasId` | Save the drawing and increment its revision | `title`, `revision`, `scene` or legacy `elements`, optional `previewSvg` |
| `DELETE /projects/:projectId/canvases/:scope/:scopeId/:canvasId` | Delete an owned canvas and return 204 | — |
| `POST /projects/:projectId/canvases/:scope/:scopeId/:canvasId/draft` | Return a reviewable AI diagram without saving it | `prompt`, `mode` (`add` or `replace`), optional `current` diagram |
| `GET /projects/:projectId/sprints` | List project sprints | — |
| `POST /projects/:projectId/sprints` | Create a sprint | `name`, optional `goal`, `startDate`, `endDate` (`YYYY-MM-DD`) |
| `PATCH /projects/:projectId/sprints/:sprintId` | Save sprint details and return the updated sprint | `name`, `status` (`planned`, `active`, `completed`), optional `goal`, `startDate`, `endDate` (`YYYY-MM-DD`). Empty or omitted dates clear the corresponding date. |
| `PATCH /projects/:projectId/sprints/order` | Save display order and return the ordered list | `sprintIds`, a non-empty array of distinct sprint IDs in display order |
| `POST /projects/:projectId/sprints/:sprintId/images` | Attach an image and return its metadata | Multipart form with a single `image` file |
| `POST /projects/:projectId/tasks/:taskId/images` | Attach an image and return its metadata | Multipart form with a single `image` file |
| `GET /projects/:projectId/tasks` | List project tasks and subtasks | — |
| `POST /projects/:projectId/tasks` | Create a task or subtask | `title`, `sprintId` for a task, optional `description`, `priority`, `status`, `parentTaskId` |
| `PATCH /projects/:projectId/tasks/:taskId` | Update task or subtask status/description | `status` and/or `description` |
| `POST /projects/:projectId/tasks/:taskId/comments` | Add a comment to a task or subtask | `body` |

Sprint updates require an owned project and sprint and return 404 when either is unavailable to the current account. Invalid sprint details or order IDs return 400. Sprints outside the saved order appear first, newest to oldest. Deploy the backend before the dashboard to enable the new project and sprint controls.

Project removal sets a deletion timestamp. The project and its nested data become unavailable through the application API. The database retains their records, and ImgBB continues to host any previously uploaded images.

Canvas scope is `project`, `sprint`, or `task`. For project scope, `scopeId` equals `projectId`. Task canvases follow their tasks when they move projects. A stale save returns 409. The Excalidraw editor saves `scene` with elements, raster image data, and background, plus an optional `previewSvg` that the dashboard renders as an image. Scenes are limited to 8 MiB. The save endpoint also accepts the earlier `elements` format, and the editor converts those drawings on open. Deploy the backend canvas routes before the frontend.

Set backend-only `OPENAI_API_KEY` to enable diagram drafts. `OPENAI_MODEL` defaults to `gpt-4.1-mini`. The draft endpoint sends the user’s prompt, canvas title, and, when editing a diagram, its labels and connections to OpenAI. The drawing changes only after the user chooses **Apply diagram** in the editor.

Project reads include saved `links`. Workspace owners and editors for the project can attach, edit, or remove links. The optional icon color uses six-digit hex notation, such as `#7c3aed`. Omitting the icon or icon color in an edit restores its default. A project can hold up to 30 links. Labels support up to 80 characters and URLs up to 2,048 characters. URLs with embedded credentials are rejected.

AI planning uses the same backend OpenAI settings. Failed draft requests log `ai_planning_draft_failed` in the backend with the HTTP request ID, a failure reason, and available allowlisted OpenAI diagnostics. For provider-side troubleshooting use the logged `providerRequestId` or the SprintPilot request ID sent as `X-Client-Request-Id`. When draft dates are invalid or out of order, the planner logs `ai_planning_date_retry` and makes one regeneration attempt within the original 45-second OpenAI timeout. The replacement undergoes the same validation. Draft errors retain HTTP 502 with a safe explanation for the UI. `POST /planning/draft` accepts a `target` and plain-language `prompt` and returns an editable `plan` with a `requestId`. The target uses level `project`, `sprint`, or `task`; specify the project and sprint for nested work and the item ID when revising existing work. `POST /planning/apply` accepts the reviewed `plan`, original `target`, and `requestId`. It updates the selected item's fields, adds the proposed children, and adds editable workflow canvases when steps are provided. Tasks and subtasks accept optional `startDate` and `endDate` in YYYY-MM-DD format on create and patch. Omitted patch fields preserve stored dates, and empty strings or null clear them. End dates are mirrored in the legacy `dueDate` field. Existing records with only a due date use it as the end date. For an existing sprint, approved `scheduleUpdates` entries can change dates on existing tasks and subtasks in that sprint. A repeated request ID returns the previous result. Plan application and task moves with subtasks use transactions and require a MongoDB replica set or sharded cluster.

Set `IMGBB_API_KEY` in the backend environment to enable image uploads. The server accepts PNG, JPEG, GIF, and WebP files up to 5 MB, with a limit of 20 per sprint or task and one current logo per project. List responses expose attachments as `images` and projects expose their current `logo`, when set. Image metadata includes `url`, `name`, and `createdAt`. ImgBB hosts files at direct links accessible to anyone who has the link. The dashboard displays this before upload. Unconfigured uploads return 503 and provider failures return 502.

Tasks must belong to a sprint in their project. A subtask supplies `parentTaskId` and inherits its parent task's sprint. Statuses are `todo`, `progress`, `done`, `blocked`, `hold`, `qa`, `review`, and `rollbacked`; the existing `in-progress` value remains accepted for compatibility. Priorities are `low`, `medium`, `high`. Comments store the authenticated author's identity and timestamp, never client-supplied author details.

## Workspace collaboration

Each account owns a personal workspace. Send `X-Workspace-Id` to select a workspace for a collaboration request. Omitting the header selects the signed-in account's personal workspace. The server verifies membership on every shared-workspace request.

| Route | Behavior |
| --- | --- |
| `GET /workspaces` | List the actor's personal and joined workspaces |
| `GET /workspaces/current` | List the selected workspace's members and teams |
| `POST /workspaces/teams` | Create a team with `{ name }` as the workspace owner |
| `POST /workspaces/invites` | Generate a seven-day shareable invite for selected `projectIds` with `email` and `access` as the workspace owner. Single-project and legacy workspace invitations remain supported. |
| `POST /workspaces/join` | Accept `{ token }` while signed in with the invited email |
| `POST /workspaces/members` | Change access with `{ action: "access", userId, access, projectId? }` or team membership with `{ action: "team", userId, teamId, add }` as the workspace owner. Use `access: null` to revoke the selected grant. Use `{ action: "project-access", userId, projectAccess }` to replace workspace-wide access with per-project grants. An empty map revokes access to all projects. |
| `PATCH /projects/:projectId/tasks/:taskId/assignee` | Replace a task or subtask's assignees using `{ assigneeIds }` as the workspace owner |
| `PATCH /projects/:projectId/sprints/:id/leader` | Set or clear a sprint leader using `{ leaderId }` as the workspace owner |

The workspace invite form requires one or more selected projects. Accepting a selected-project invitation sets the recipient?s access to exactly those projects with the chosen Viewer or Editor role. Owners can replace an existing member?s grants under Manage project access. Pending invitations created before a scope change can no longer change that member?s access. Owners share invitation links with teammates. An invitation can add the recipient to one team when accepted. MongoDB must support transactions for invitation acceptance, which uses a replica set or a sharded cluster. Workspace members can read the shared board and comment on tasks. Task assignees and sprint leaders can update the status of tasks they are responsible for.

New invitations use `viewer` or `editor`. A workspace grant covers every project. A direct project grant covers only that project and adds to inherited access. Revoking workspace access clears team memberships and preserves direct project grants. Existing members keep their previous permissions until an owner changes their role. Editors can update project details, features, sprints, tasks, images and canvases. Owners manage collaboration, assignments, sprint leaders, project deletion, and cross-project task moves.

## Run tests

```bash
# unit tests
$ npm run test

# e2e tests
$ npm run test:e2e

# test coverage
$ npm run test:cov
```

## Deployment

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible. Check out the [deployment documentation](https://docs.nestjs.com/deployment) for more information.

If you are looking for a cloud-based platform to deploy your NestJS application, check out [Mau](https://mau.nestjs.com), our official platform for deploying NestJS applications on AWS. Mau makes deployment straightforward and fast, requiring just a few simple steps:

```bash
$ npm install -g @nestjs/mau
$ mau deploy
```

With Mau, you can deploy your application in just a few clicks, allowing you to focus on building features rather than managing infrastructure.

## Observability

In production applications, observability is essential for understanding how your system behaves, detecting issues early, and maintaining reliable performance.

[NestJS Observe](https://observe.nestjs.com) automatically instruments your NestJS application, giving you deep visibility into your system with minimal setup:

- **Distributed tracing:** Follow requests across services and understand how they flow through your system.
- **Waterfall analysis:** Visualize request execution and identify slow operations, bottlenecks, and unexpected delays.
- **Performance analysis:** Analyze application performance in real time and quickly pinpoint areas that need optimization.
- **Metrics:** Track key application and infrastructure metrics to understand system health and performance trends.
- **Logging:** Centralize and correlate logs with traces and other telemetry to make debugging easier.
- **Error tracking:** Detect errors quickly and investigate their root causes with the surrounding context.
- **SLA monitoring:** Track service-level objectives and identify when your application is approaching or exceeding defined thresholds.
- **Alarms and alerts:** Set up alerts for critical errors, performance degradation, SLA violations, and other anomalies so your team can react quickly.

To add it to this project, run this and approve the code it prints at [observe.nestjs.com/link](https://observe.nestjs.com/link) - signing up for free if you have no account:

```bash
$ npx @nestjs/observe link
```

It installs `@nestjs/observe`, wires it into `AppModule` and `main.ts`, and writes the app key and secret into `.env`, which every `nest start` script (`start`, `start:dev`, `start:debug`) then loads. In production, set `OBSERVE_APP_KEY` and `OBSERVE_APP_SECRET` in the environment instead.

Or do it by hand:

```bash
$ npm install @nestjs/observe
```

Then follow the [setup guide](https://docs.nestjs.com/observability/sdk) - it takes a single import and an app key.

The free plan needs no payment details and covers 300,000 events a month. You can also browse the [live demo](https://www.observe-demo.nestjs.com/dashboard) first - the whole dashboard over a busy service's data, with nothing to install.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Deploy your application to AWS with the help of [NestJS Mau](https://mau.nestjs.com) in just a few clicks.
- Auto-instrument your application with [NestJS Observe](https://observe.nestjs.com). Distributed tracing, metrics, and logging made easy. Error tracking and performance monitoring for your NestJS applications.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).

## Slack notifications

Install one distributed SprintPilot Slack app. Configure workspace-level bot scopes
`chat:write`, `im:write`, `channels:read`, `groups:read`, `users:read`, and `users:read.email`.
Register the public **frontend** OAuth redirect URL ending in `/api/slack/callback`.
Use unlisted distribution for testing and follow Slack Marketplace requirements before commercial distribution.
See [Slack OAuth](https://docs.slack.dev/authentication/installing-with-oauth/)
and [app distribution](https://docs.slack.dev/app-management/distribution/).

Set these backend-only environment variables to enable the integration:

| Variable | Purpose |
| --- | --- |
| `SLACK_CLIENT_ID` | Slack app OAuth client ID |
| `SLACK_CLIENT_SECRET` | Slack app OAuth client secret |
| `SLACK_REDIRECT_URI` | The exact registered frontend callback URL, such as `https://app.example.com/api/slack/callback` |
| `SLACK_TOKEN_ENCRYPTION_KEY` | A random 32-byte key encoded as 64 hexadecimal characters |

Keep the encryption key stable across releases and instances. Changing it without migrating existing encrypted tokens requires reauthorization. The integration uses workspace-level bot tokens without Slack token rotation. A SprintPilot workspace can connect to one Slack workspace. Multiple projects can use that installation and choose their own channels.

A SprintPilot workspace owner opens a project, selects **Slack**, authorizes the app,
invites the app to an internal channel, and saves the channel and notification preferences.
The settings and OAuth callback are scoped to that owner. Private assignment messages
match the member's SprintPilot work email in the connected Slack workspace and require
the user to still hold project access. Unmatched assignees are skipped. SprintPilot opens a private bot DM with Slack first. Existing installations must add the `im:write` bot scope and use **Reauthorize Slack** in project settings. The worker logs `slack_notification_failed` and `slack_notification_skipped` with safe provider codes or skip reasons.

Project endpoints are `GET/PATCH/DELETE /projects/:projectId/slack`,
`POST /projects/:projectId/slack/authorize`, and `GET /projects/:projectId/slack/channels?cursor=...`.
For troubleshooting, call `POST /projects/:projectId/slack/test` with the workspace owner's SprintPilot bearer token. It sends a private test to the owner's saved email and returns `{ delivered: true }` on Slack confirmation. Allow 30 seconds between attempts. Use the response's `X-Request-Id` to look up `slack_test_delivery_sent` or `slack_test_delivery_failed` in the backend logs.
The frontend callback passes the authorization code and state to the authenticated
`POST /slack/callback` endpoint. The callback state expires after ten minutes and is consumed once.
The project settings patch accepts `channelId`, `announceSprints`, `announceTasks`, `notifyAssignees`, and optional `mentionAssignees`. Channel mentions are off until a project owner enables them and are queued independently of private messages.

After manual or AI-planned work is saved, SprintPilot queues channel announcements for new
sprints, tasks and subtasks. On assignment it queues one private message per newly added
assignee. The backend worker processes jobs asynchronously, retries transient Slack
errors, honors rate-limit delays, and discards completed job records after seven days.
A task save can succeed if enqueueing fails. A retry after an ambiguous Slack response
may occasionally duplicate a notification. Slack actions only open SprintPilot links.
## Google sign-in and Workspace apps

1. In a Google Cloud project, enable the Google Calendar API and Google Drive API. SprintPilot creates native Docs and Sheets through Drive file conversion.
2. Configure the Google Auth Platform consent screen and create a **Web application** OAuth client. Add pilot accounts as test users when using an External app in Testing. For production, configure the production callback and follow Google's publishing and verification requirements for the scopes used.
3. Add `http://localhost:3005/api/google/callback` as an authorized redirect URI for local development. In production use the frontend's HTTPS URL with the same path. The registered URI and `GOOGLE_REDIRECT_URI` must match exactly.
4. Set backend-only `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, and `GOOGLE_TOKEN_KEY`. Generate a persistent 32-byte key encoded as 64 hexadecimal characters and keep it in your secret store. Deploy the same key to every backend instance. Replacing the key requires users to reconnect. Leave all four unset to disable the integration.
5. Restart the backend. On the frontend, select **Continue with Google**, then **Connected apps** in the dashboard. Connect Calendar and Drive using the Google account matching your SprintPilot email. If you already have a password account, sign in with that password before connecting.

Sign-in uses OpenID Connect and an authorization code with PKCE. It identifies the account by Google's stable subject. The app connection requests Calendar free/busy and per-file Drive access separately from sign-in. SprintPilot saves only granted app scopes and an encrypted refresh token on the user account. Disconnect clears these permissions and attempts revocation while preserving the SprintPilot sign-in association. Calendar returns busy ranges for the next seven days on the primary calendar. Drive lists up to 25 files available to this app. Sprint exports require workspace ownership and create a new Doc or Sheet in the owner's connected Drive from persisted sprint tasks.

The frontend owns the OAuth redirect and browser-session binding. Its internal API requests map to `POST /google/{login,apps}/{start,finish}`. Authenticated `GET /google/apps`, `DELETE /google/apps`, `GET /google/apps/files`, and `GET /google/apps/availability` apply to the signed-in user. `POST /projects/:projectId/sprints/:sprintId/google-export` accepts `{"format":"docs"}` or `{"format":"sheets"}` and returns the created file's ID, name, MIME type, and URL. Missing grants or expired authorization return a permission error. The backend returns the existing JSON error shape.

- [Google OAuth web server flow](https://developers.google.com/identity/protocols/oauth2/web-server)
- [Google Drive upload and conversion](https://developers.google.com/workspace/drive/api/guides/manage-uploads)
- [Google Calendar free/busy authorization](https://developers.google.com/workspace/calendar/api/v3/reference/freebusy/query)
## Sprint planning and recovery

Open a project to create and rank backlog tasks, and to manage prerequisite links. In a draft sprint, the workspace owner or assigned sprint lead can pull ranked tasks into the sprint, classify them as committed or stretch, set estimates and assignees, and enter each person's available hours and optional role for the sprint. Shared estimates divide equally among assignees. Top-level estimates include subtask effort. Capacity uses manually entered sprint hours.

Use **Start sprint** to capture the goal, dates, and top-level scope. The plan compares the current scope with that snapshot and keeps the latest 1,000 additions, removals, estimate edits, and commitment edits in the scope change log. For sprints started before this feature, **Record starting snapshot** uses the current plan. **Close sprint** records goal attainment and notes, archives the final scope, and moves incomplete top-level tasks and their subtasks to the backlog or a draft sprint in the same project in one transaction.

A dependency links a task to an unfinished prerequisite and identifies the resolver and next action. The sprint panel lists affected tasks downstream. While a sprint is active, leads can preview deferring stretch work, splitting an estimated unlinked deliverable, or replacing a reviewer. Previews compare capacity before and after. Approval submits a preview revision that the server recomputes against the current plan. An outdated revision is rejected without moving work.

- `POST /projects/:projectId/tasks` accepts an explicit `sprintId: null` for a top-level backlog task. The normal task route lists sprint and backlog tasks together. Subtasks inherit backlog or sprint placement. Task PATCH accepts `estimateHours` (number or null), `commitment` (`committed` or `stretch`), and explicit null sprint placement.
- `POST /projects/:projectId/backlog/rank` accepts `taskId` and `direction` (`up` or `down`). `PATCH /projects/:projectId/tasks/:taskId/dependency` accepts prerequisite `taskId`, `resolverId`, and `nextAction`, or prerequisite `taskId` with `remove: true`.
- `GET /projects/:projectId/sprints/:sprintId/plan` returns the authorized plan, capacity warnings, dependency impact, and scope differences. POST on the same path accepts `action` of `capacity`, `pull`, `return`, `task`, `start`, `close`, `preview`, or `apply`. Start and close replace status transitions through the generic sprint PATCH endpoint. Deploy the backend and frontend together for that transition.
- MongoDB must support transactions for task creation, placement, dependency writes, ranking, and sprint plan writes. Deploy to a replica set or a sharded cluster. Existing tasks inherit committed scope when their commitment is absent. Existing projects need no migration.

## Coding agents over MCP

Build with `npm.cmd run build` in the backend. Run the existing API separately.
Each stdio MCP client launches its own Node process. Use Node 24 or newer.
For clients using mcpServers, adjust the absolute path for your checkout.

```json
{
  "mcpServers": {
    "sprintpilot": {
      "command": "node",
      "args": ["D:/raj/SprintPilot AI/sprint-pilot-backend/dist/mcp.js"]
    }
  }
}
```

For Codex, the equivalent user config.toml entry is

```toml
[mcp_servers.sprintpilot]
command = "node"
args = ["D:/raj/SprintPilot AI/sprint-pilot-backend/dist/mcp.js"]
env_vars = ["SPRINTPILOT_TOKEN", "SPRINTPILOT_API_URL", "SPRINTPILOT_WORKSPACE_ID"]
```

Provide these variables to the MCP child process via client secret settings or environment forwarding. The adapter does not load the backend .env.

- Required `SPRINTPILOT_TOKEN` is the raw accessToken from POST /auth/login. Renew it and restart the adapter on 401. Never use JWT_SECRET. Keep tokens out of prompts and shared configuration.
- Optional `SPRINTPILOT_API_URL` defaults to http://127.0.0.1:4005. Use a trusted HTTPS API for remote access. Redirects are disabled.
- Optional `SPRINTPILOT_WORKSPACE_ID` selects a shared workspace by owner ID. Omit for personal access. A 403 indicates denied access.

Ask the agent to list projects, then summarize backlog tasks for a specific project.
`list_projects` takes no arguments. `get_project`, `list_tasks` and `list_sprints` take projectId. `get_sprint_plan` takes projectId and sprintId. IDs are 24 hexadecimal characters. Results contain API JSON as text. Invalid arguments return JSON-RPC -32602. API failures return isError with no upstream body.

By default only GET tools are exposed. The underlying login token retains account permissions, so use a dedicated least-privilege account and only trusted clients. The agent provider may receive project data. Treat returned content as untrusted. There is no public /mcp endpoint.

### Approving changes from coding agents

Set `SPRINTPILOT_ALLOW_WRITES=true` in the MCP process environment and restart the client. For Codex add the following line under the existing [mcp_servers.sprintpilot] section.

```toml
env = { SPRINTPILOT_ALLOW_WRITES = "true" }
```

Use a trusted client that supports MCP form elicitation and presents the form to a human. Clients without form support retain five read tools. The adapter trusts the client to collect approval. Never auto-accept forms. Check the workspace, path and JSON before checking the approval box and submitting. One change can await approval at a time for up to two minutes. A decline, cancellation or timeout before approval sends nothing. If a request fails after approval, check current state before retrying. Normal API permissions and validation apply.

| Tool | Arguments |
| --- | --- |
| create_project | name, optional description |
| create_sprint | projectId, name, optional goal, startDate and endDate (YYYY-MM-DD) |
| create_task | projectId, title, optional description, status, priority and either sprintId or parentTaskId. Omit both for backlog. |
| update_task | projectId, taskId and one or more of status, description or sprintId. Null sprintId returns a task to backlog. Moving a parent moves its subtasks. |
| comment_task | projectId, taskId, body |
| create_feature | projectId, title, optional description |
| set_feature_completed | projectId, featureId, completed (boolean) |

Example request: “Create a high-priority backlog task to fix login redirects in the web project.” No delete or bulk tools are provided.
