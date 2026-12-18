# SprintPilot AI foundation

## Runtime and API

NestJS runs a feature-based modular monolith on Express. `src/modules/health` owns HTTP liveness. The existing `src/auth` module owns account registration, login and identity. Keep new feature controllers, DTOs, services and tests together under `src/modules`. Keep shared Mongoose schema definitions and model wiring under `src/database`, following the existing DatabaseModule and DatabaseService conventions. Controllers delegate to services and services enforce domain rules.

| Route | Contract |
| --- | --- |
| GET /api/v1/health | Public liveness, HTTP 200 with `{"status":"ok"}` and `Cache-Control: no-store` |
| GET /health | Legacy liveness alias |
| GET / | Legacy plain-text scaffold response |
| POST /auth/register, POST /auth/login, GET /auth/me | Existing account contracts documented in the backend README |

Use `/api/v1` for new API routes. Deploy the backend health alias before the frontend. Success bodies are endpoint-specific. Preserve standard HTTP status codes and body semantics. Errors use `{statusCode, message, error}` with a string or array of public messages. Unexpected errors, routing failures and parser exceptions receive generic text. A server-generated `X-Request-Id` ties responses to structured request logs. Logs allowlist method, status, duration and request ID.

The global pipe verifies that whole request bodies are objects. Feature DTO validation applies field rules and normalization before service calls. Express applies basic API security headers, disables its framework header and uses an explicit CORS origin allowlist. Configure HTTPS and HSTS at the deployment edge. Nest waits for MongoDB at startup and closes the Mongoose connection on shutdown. Liveness covers HTTP only. Add a distinct readiness check when deployment routing needs ongoing database health.

## Project delivery modules

| Module | Responsibility |
| --- | --- |
| `projects` | Project lifecycle, features, logos, and shared checks for owned, active projects. Stores sprint ordering on the project document. |
| `sprints` | Sprint lifecycle, ordering rules, and sprint attachments. Uses the project service to check ownership and read or save sprint order. |
| `tasks` | Tasks, subtasks, comments, attachments, and placement across projects and sprints. Uses the project service for access checks and scoped sprint lookups through the database service. |
| `image-uploads` | Shared multipart limits, file validation, ImgBB transport, and attachment rules. Each feature writes attachment metadata through its own scoped database operation. |
| `canvases` | Named drawings for owned projects, sprints, and tasks. Each canvas records an owner and parent, while access checks use the parent’s current project. Revision checks prevent overwriting saved edits from another session. |

Each feature controller owns its existing route prefix and extracts the caller from the verified JWT. Business rules live in the feature services. Shared request field validators live in `src/common/validation`. Image uploads have no database dependency. These modules run in the same Nest application and use the existing database schemas.

## Configuration

| Setting | Location | Behavior |
| --- | --- | --- |
| MONGODB_URI | Backend only | Required, syntax checked at startup |
| JWT_SECRET | Backend only | Required, minimum 32 bytes |
| PORT | Backend only | Validated integer, defaults to 4005 |
| CORS_ORIGINS | Backend only | Comma-separated HTTP(S) origins. Defaults to localhost port 3005. An explicit empty value denies all cross-origin browser access |
| BACKEND_BASE_URL | Frontend server only | HTTP(S) origin, defaults to localhost port 4005 |
| IMGBB_API_KEY | Backend only | Enables image uploads for project logos, sprints, and tasks |

Next stays in its root `app/` layout with Tailwind and the existing `@/*` alias. Keep feature UI near routes and move shared logic to `lib/` or shared components when a second consumer needs it. The server-side API client blocks redirects, bounds request time, avoids shared caching and checks the liveness payload at the boundary. Add route groups and providers alongside features that need them.

## Tenant authorization and data model

1. Verify identity. Treat a route organization ID as a requested scope. Load active membership by verified user ID and organization ID. Derive effective permissions from organization role and applicable project or team grants. A JWT establishes identity.
2. Pass the verified organization scope into every tenant service and database operation. Filter lookups, updates and deletes by both tenant key and resource ID. Scope referenced teams, projects, sprints and tasks to the same organization, including bulk and nested writes. Use uniform responses for resources a caller cannot see.
3. Store a required, immutable organization ID on tenant-owned documents. Use a unique membership key on `{organizationId, userId}`, tenant-prefixed indexes for scoped reads and tenant-scoped business keys. Use transactions for invariants spanning multiple documents. Add tests for absent, revoked and wrong-tenant membership, wrong-tenant references and concurrent writes.
4. Scope jobs, exports, events, files, caches and AI context to the verified tenant. Recheck permissions when delayed jobs or integrations perform a write. Record actor, organization, action, resource, outcome and correlation ID in an audit record. Use bounded retention and keep payload secrets out of records.
5. Validate AI drafts, including referenced IDs and graph invariants. Route approved revisions through the same use cases as manual writes and recheck authorizations and invariants on apply. Run dependency cycle detection, critical paths, capacity modeling and forecasting over measurable data in deterministic services. Use AI for semantic suggestions and explanations.

Tenant authorization is a design for the first organization-scoped feature. This foundation exposes public liveness and existing account endpoints.

## Planned module sequence

- Organizations, membership, users, teams and audit establish tenant boundaries, roles, skills and availability.
- Projects, sprints, tasks and dependencies deliver backlogs, board operations and deterministic scheduling.
- Canvas, standups, analytics and notifications add editable diagrams, reporting, sprint health and capacity simulations.
- AI, integrations and automation add reviewable planning and assignment recommendations, external adapters and scheduled workflows.

Add background workers, queues, caches, collaboration transports and object storage when a feature has a concrete need. Swagger/OpenAPI setup requires approval.
