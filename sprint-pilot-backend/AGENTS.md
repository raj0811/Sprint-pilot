# SprintPilot AI backend

## Current scaffold

- `src/main.ts` starts Nest with its Express adapter and enables shutdown hooks. `AppModule` wires `AppController` and `AppService` to return `Hello World!` at `GET /`.
- Installed baseline is NestJS 12.6.3, TypeScript 6.0.3, RxJS 7.8.2 and reflect-metadata 0.2.2. The package is ESM with strict NodeNext TypeScript, ES2023 and decorator metadata. Use `.js` on relative imports and `import.meta.dirname` for module-relative paths.
- Unit tests live alongside source as `*.spec.ts`. End-to-end tests use Supertest in `test/`, with a separate Vitest config. Use Vitest globals and `vi.fn()`. Oxlint runs type-aware checks and Prettier uses single quotes and trailing commas.
- Consult the [NestJS documentation index](https://docs.nestjs.com/llms.txt) and check first-party options before proposing dependencies. Verify compatibility with the installed version. Production investigations should use authorized telemetry where available.

## Environment and MongoDB

- Global `ConfigModule` loads `.env` from the backend working directory. Process environment values take precedence. Required server-only `MONGODB_URI` accepts standard and SRV MongoDB URIs. Optional `PORT` defaults to 4005. Keep real values in the environment or ignored `.env` files and commit only the placeholders in `.env.example`.
- `src/config/environment.ts` validates URI syntax before connecting. `src/database/database.module.ts` owns the Mongoose connection, makes up to three startup attempts with a one-second retry delay, and sets five-second connection and server-selection timeouts. The pool starts at zero and allows up to ten connections per server. Keep logs free of URIs, credentials and raw driver errors.
- Nest waits for MongoDB before binding HTTP and closes the Mongoose connection on application shutdown. HTTP end-to-end tests replace `DatabaseModule` and run without a database. Verify connectivity separately with a running MongoDB server.
- Put all Mongoose schema definitions in `src/database/schema/`. Register feature models through `DatabaseModule` and inject `DatabaseService` where data access is needed. Call model methods as `this.databaseService.UserSchema.method(...)`; keep controllers out of direct database access. Export only schema/model dependencies needed by feature modules.
- Store database connection setup and model dependency wiring in `src/database/database.module.ts` and `src/database/database.service.ts`. Never put queries in schema files. Add indexes and uniqueness constraints to schemas for invariants, and handle duplicate-key races at the service boundary.
- User accounts live in `src/database/schema/user.schema.ts`. Store only salted password hashes, never plaintext passwords. Keep authentication secrets server-side in `JWT_SECRET` (minimum 32 bytes), validate them at startup, and never commit real values. Registration and login return a signed 30-day bearer JWT; protected routes must verify its signature and expiry.
- Keep project, sprint, task and subtask schema definitions in `src/database/schema/`, and expose their models through `DatabaseService.ProjectSchema`, `SprintSchema` and `TaskSchema`. Derive the workspace owner from the verified JWT and authorized workspace membership. Scope every nested lookup to that owner and project.
- The authenticated project API contract is `GET/POST /projects`, `GET /projects/:projectId`, `GET/POST /projects/:projectId/sprints`, `GET/POST /projects/:projectId/tasks`, `PATCH /projects/:projectId/tasks/:taskId`, and `POST /projects/:projectId/tasks/:taskId/comments`. Project features use `POST /projects/:projectId/features`, `PATCH /projects/:projectId/features/:featureId` (completion checkbox), and `POST /projects/:projectId/features/:featureId/comments`. Features are embedded in the project document and include a title, description, completion flag and comments. Top-level tasks may belong to a sprint or the project backlog. Explicit null sprint placement means backlog. Subtasks use `parentTaskId` and inherit their parent task's placement. Task patches may update status, description, order, sprint, parent or destination project; validate destination ownership and all nested references before moving. Moving a top-level task also moves its direct subtasks to the same project and sprint. Validate IDs, names, dates, status/priority values, and verify references belong to the same owned project before persistence. Derive comment authors from verified identity. Every project route must remain behind `JwtAuthGuard`, derive ownership from the verified JWT subject, and scope nested data to that owner and project.

## Backend design

- Start with a modular monolith. Group controllers, services and DTOs by feature. Keep controllers focused on HTTP, services on use cases and domain rules, and data access behind focused providers where persistence is needed. Inject providers through Nest and export only what other modules need.
- Validate and normalize input at the boundary, including IDs, pagination and ranges. Map domain failures to consistent HTTP statuses and documented response shapes. Keep internal details out of client errors. Document contracts, permissions and errors alongside API changes.
- Authenticate requests and enforce membership and role or project permissions server-side. Scope reads, writes and nested references to the verified organization, including bulk operations and jobs. Use tenant-aware constraints, foreign keys and indexes where applicable. Use transactions for invariants spanning writes. Examine query plans for important paths, paginate lists and avoid N+1 queries.
- Use background processing for slow or retryable work when justified. Carry verified tenant context, recheck permissions where needed, make handlers idempotent and persist completion or failure. Publish events only when their underlying writes are durable.
- Keep OpenAI calls server-side. Request schema-constrained output and validate shape, references and domain invariants again before accepting it. Handle refusals and incomplete output. Bound timeouts, concurrency, retries and token budgets per workflow and tenant. Retry transient failures with backoff and jitter. Track token usage and latency without logging sensitive prompts or output.
- Implement dependency ordering and critical path calculations deterministically. Detect cycles and invalid edges, define stable tie-breaking, and test disconnected graphs and boundary cases.
- Use structured logs and correlation IDs. Redact secrets and sensitive payloads. Test isolated domain rules, service and persistence behavior, and HTTP flows. Include denied and cross-tenant reads and writes for protected features.

## Local commands

Run from this directory. On Windows PowerShell use `npm.cmd` if the npm PowerShell shim is blocked.

- Development and runtime use `npm run start:dev`, `npm start`, `npm run start:debug` or `npm run start:prod` after a build.
- Verification uses `npm run lint`, `npm test`, `npm run test:e2e` and `npm run build`.
- Other test modes are `npm run test:watch`, `npm run test:cov` and `npm run test:debug`. `npm run format` writes source and test formatting. `npm run deploy` is a deployment action.
