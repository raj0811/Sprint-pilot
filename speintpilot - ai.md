# SprintPilot AI

SprintPilot AI is an AI-assisted project management and engineering intelligence platform for software teams. It brings agile boards, sprint planning, architectural diagrams, team collaboration and AI-assisted delivery planning into one workspace.

It is built for developers, project managers, engineering leads and teams who want to turn an idea into actionable work, understand delivery risks and keep technical context close to their tasks.

## Features

- **Agile project management** — create projects, prioritize backlog items, organize sprints, break tasks into subtasks and manage work on Kanban boards.
- **AI-assisted planning** — generate editable project, sprint or task plans from natural-language prompts, including proposed schedules and workflow diagrams. Review and approve changes before applying them.
- **Visual engineering workspace** — create and edit Excalidraw canvases for architecture, workflows and technical designs at project, sprint and task level.
- **Sprint delivery intelligence** — estimate workload, track team capacity, distinguish committed and stretch work, manage prerequisites and compare recovery options when delivery is at risk.
- **Team collaboration** — invite members, organize teams, grant project-level access, assign tasks and sprint leads, and discuss work through comments.
- **Connected tools** — send Slack notifications, connect Google Workspace for calendar availability and sprint exports, and attach supporting images via ImgBB.
- **Coding-agent integration** — use the Model Context Protocol (MCP) to give compatible coding agents project and sprint context, with optional human-approved writes.

## How does SprintPilot AI compare with Jira?

Teams familiar with Jira will recognize SprintPilot AI's boards, backlog, sprint planning, task hierarchy, priorities and collaboration workflows. Jira is an established agile platform with configurable workflows, reporting, a large integration ecosystem and Rovo AI capabilities.

SprintPilot AI focuses on moving from a project idea to a technical plan, managing execution and recovering when a sprint falls behind.

| Capability | Jira | SprintPilot AI |
| --- | --- | --- |
| Agile boards | Scrum and Kanban boards | Kanban boards with engineering workflow statuses |
| Backlog and sprints | Prioritization, estimation and sprint planning | Ranked backlog, sprint goals, estimates and committed/stretch scope |
| AI assistance | Rovo AI for planning and work-item assistance | Prompt-to-project, sprint and task drafts with explicit approval |
| Technical design | Work-item context and connected tools | Editable Excalidraw canvases attached directly to projects, sprints and tasks |
| Delivery risks | Agile metrics, dependency visibility and reporting | Capacity warnings, prerequisite impact, scope-change tracking and recovery previews |
| Team collaboration | Configurable permissions and workflows | Workspace teams, project-level viewer/editor access and sprint leads |
| Coding agents | AI agent integrations and enterprise controls | Local stdio MCP adapter with read tools and opt-in approved writes |
| Deployment | Atlassian-managed and enterprise offerings | Run the frontend, backend and database on your own infrastructure |

### Where SprintPilot AI can be a better fit

- Engineering teams can draft a plan and technical diagrams from the same project context, reducing manual translation from design into work items.
- Sprint leads can preview the impact of recovery decisions on capacity before approving a change to the sprint.
- Developers can keep diagrams alongside implementation tasks and let trusted coding agents retrieve relevant context through MCP.
- Self-hosting gives teams direct control of their deployment and database and allows them to customize the application code, subject to the project's licensing terms.

SprintPilot AI is under active development. Jira's mature reporting, workflow customization, enterprise administration and integration ecosystem may suit teams with broader requirements.

Jira references: [Agile tools](https://www.atlassian.com/software/jira/agile) · [Jira features](https://www.atlassian.com/software/jira/features) · [Rovo AI in Jira](https://support.atlassian.com/organization-administration/docs/atlassian-intelligence-features-in-jira-software/)

## Technology stack

| Layer | Technology |
| --- | --- |
| Frontend | Next.js 16, React 19, TypeScript, Tailwind CSS 4, Excalidraw |
| Backend | NestJS 12, Express, TypeScript, REST API |
| Database | MongoDB, Mongoose |
| Authentication | JWT, salted password hashing, optional Google OAuth |
| AI | OpenAI API |
| Integrations | Slack, Google Calendar and Drive, ImgBB, MCP |
| Development tools | npm, ESLint, Oxlint, Vitest |

```text
SprintPilot AI/
├── sprint-pilot-frontend/   # Web application
└── sprint-pilot-backend/    # API, database models and MCP adapter
```

## Getting started

### Prerequisites

- Git and Node.js 24 or newer with npm.
- A running MongoDB deployment that supports transactions, such as a replica set (including a single-node development replica set) or a sharded cluster. MongoDB Atlas is also an option.
- An OpenAI API key if you want to use AI features. Other external integrations are optional.

Download or clone the repository, then open a terminal in the directory containing both application folders. Install and run each app separately.

### 1. Set up MongoDB

For a hosted database, create a MongoDB Atlas cluster, add a database user with read/write access to the application database, allow connections from your development machine and obtain the driver connection string. Use `sprintpilot` as the database name in the URI.

For local development with MongoDB Community Server and `mongosh` installed, create an empty data directory and launch a single-node replica set bound to your own machine. Run these commands from a directory outside the Git checkout in a separate terminal.

```bash
mkdir mongo-data
mongod --dbpath ./mongo-data --replSet rs0 --bind_ip localhost --port 27017
```

In another terminal, initialize the replica set once, then wait for it to elect a primary.

```bash
mongosh --port 27017 --eval 'rs.initiate({_id:"rs0",members:[{_id:0,host:"localhost:27017"}]})'
mongosh --port 27017 --eval 'rs.status()'
```

Use the following connection URI after initialization.

```dotenv
MONGODB_URI=mongodb://localhost:27017/sprintpilot?replicaSet=rs0
```

See [MongoDB replica set setup](https://www.mongodb.com/docs/manual/tutorial/deploy-replica-set/) for local database configuration. A transaction-capable database is important for task creation, moving work, sprint planning, AI plan application and workspace invitations.

### 2. Install and configure the backend

From the project directory, run:

```bash
cd sprint-pilot-backend
npm ci
```

Copy the environment template to `.env`.

```bash
# macOS / Linux
cp .env.example .env
```

```powershell
# Windows PowerShell
Copy-Item .env.example .env
```

Generate a private JWT signing secret locally:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Edit `sprint-pilot-backend/.env` with your database URI and the generated secret. The example below assumes a local replica set named `rs0`.

```dotenv
MONGODB_URI=mongodb://localhost:27017/sprintpilot?replicaSet=rs0
PORT=4005
JWT_SECRET=replace-with-your-generated-secret
CORS_ORIGINS=http://localhost:3005

OPENAI_API_KEY=
OPENAI_MODEL=gpt-4.1-mini
IMGBB_API_KEY=
```

| Variable | Required? | Purpose |
| --- | --- | --- |
| `MONGODB_URI` | Yes | MongoDB connection string |
| `JWT_SECRET` | Yes | Private signing secret of at least 32 bytes |
| `PORT` | No | API port, defaults to `4005` |
| `CORS_ORIGINS` | No | Comma-separated browser origins, defaults to `http://localhost:3005` |
| `OPENAI_API_KEY` | For AI features | Enables AI planning and diagram drafts |
| `OPENAI_MODEL` | No | AI model, defaults to `gpt-4.1-mini` |
| `IMGBB_API_KEY` | For image uploads | Enables project logos and sprint/task image attachments |

Start the backend in development mode:

```bash
npm run start:dev
```

The API waits for a database connection before listening at `http://localhost:4005`. Open [the health endpoint](http://localhost:4005/api/v1/health) in your browser. A healthy HTTP server returns `{"status":"ok"}`.

### 3. Install and configure the frontend

Open a second terminal in the project directory:

```bash
cd sprint-pilot-frontend
npm ci
```

Copy the frontend environment template to `.env.local`.

```bash
# macOS / Linux
cp .env.example .env.local
```

```powershell
# Windows PowerShell
Copy-Item .env.example .env.local
```

Set these values in `sprint-pilot-frontend/.env.local`:

```dotenv
BACKEND_BASE_URL=http://localhost:4005
NEXT_PUBLIC_BACKEND_BASE_URL=http://localhost:4005
```

| Variable | Purpose |
| --- | --- |
| `BACKEND_BASE_URL` | Server-side backend URL for OAuth and session handlers |
| `NEXT_PUBLIC_BACKEND_BASE_URL` | Browser-accessible backend URL used by the application |

Start the frontend:

```bash
npm run dev
```

Open **[http://localhost:3005](http://localhost:3005)**. Register an account, sign in and create your first project.

On Windows, use `npm.cmd` in place of `npm` if PowerShell blocks the npm script shim.

### 4. Enable optional integrations

Add the following settings to the backend `.env` when enabling each integration. Keep unused settings empty and restart the backend after changes.

| Integration | Environment variables | Setup |
| --- | --- | --- |
| OpenAI | `OPENAI_API_KEY`, `OPENAI_MODEL` | Create an API key in your OpenAI account and choose an available model. API usage may incur costs. |
| ImgBB | `IMGBB_API_KEY` | Generate an ImgBB API key. Uploaded image links can be accessed by anyone with the URL. |
| Slack | `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET`, `SLACK_REDIRECT_URI`, `SLACK_TOKEN_ENCRYPTION_KEY` | Configure a Slack OAuth app and register a frontend callback ending in `/api/slack/callback`. The encryption key must be 64 hexadecimal characters. |
| Google | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `GOOGLE_TOKEN_KEY` | Enable the Google Calendar and Drive APIs, create a web OAuth client and register `http://localhost:3005/api/google/callback`. Set all four variables together. |

Generate a separate persistent 32-byte hexadecimal encryption key for each OAuth integration using the same Node.js command shown in step 2. Keep these keys stable across deployments.

For provider scopes, redirect configuration, integration behavior and MCP setup, see the [backend documentation](sprint-pilot-backend/README.md).

Keep all credentials in server-side environment variables or ignored local environment files. Commit the `.env.example` templates only. Frontend variables prefixed with `NEXT_PUBLIC_` are available to browsers.

## Try your first sprint

1. Create a project, such as **Customer support portal**.
2. Add and prioritize backlog tasks, or use AI planning to draft the initial work.
3. Create a sprint with goals, dates and an estimate of each team member's capacity.
4. Move backlog tasks into the sprint, assign members and identify dependencies.
5. Add architecture or workflow diagrams, then start the sprint.
6. Move tasks across the Kanban board as work progresses. Review capacity, scope changes and dependency risks, then evaluate recovery options if needed.
7. Close the sprint, record the outcome and carry unfinished work to the next sprint or backlog.

## Development and production commands

Run commands inside the appropriate application folder.

| Command | Backend | Frontend |
| --- | --- | --- |
| Install | `npm ci` | `npm ci` |
| Development | `npm run start:dev` | `npm run dev` |
| Lint | `npm run lint` | `npm run lint` |
| Unit tests | `npm test` | — |
| API end-to-end tests | `npm run test:e2e` | — |
| Build | `npm run build` | `npm run build` |
| Run production build | `npm run start:prod` | `npm start` |

For deployments, configure the public backend URL before building the frontend, allow the deployed frontend origin through backend CORS, and use HTTPS URLs and the appropriate OAuth callbacks. Keep backend credentials in the deployment environment.

## Roadmap

The project aims to grow into a broader engineering intelligence platform with richer skills-aware assignments, delivery forecasting, critical-path analysis, what-if simulations, automated standups and additional integrations with GitHub, Discord and Telegram.

## Contributing

Contributions, feedback, bug reports and feature suggestions are welcome, subject to the project's licensing terms.

1. Discuss significant changes through an issue before implementation.
2. Create a focused branch for your change.
3. Follow the relevant [backend](sprint-pilot-backend/AGENTS.md) or [frontend](sprint-pilot-frontend/AGENTS.md) engineering guidelines.
4. Run relevant lint, tests and build checks. Include coverage for permissions and workspace isolation when changing protected features.
5. Open a pull request describing the change, its motivation and verification results.

Please keep credentials, real user data and private project information out of issues and pull requests.

## Documentation

- [Backend setup and API reference](sprint-pilot-backend/README.md)
- [Frontend setup](sprint-pilot-frontend/README.md)
- [Architecture and tenant boundaries](sprint-pilot-backend/docs/architecture.md)

## License

A project-wide open-source license has yet to be specified in this repository. Contact the project maintainer for licensing terms before redistributing or incorporating SprintPilot AI into another project.
