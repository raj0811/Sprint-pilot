# Login session duration

- Understand, Plan, Build, Test, Review and Document covered changing the one-hour login session to a fixed 30 days. The model and reasoning effort are unknown. A single Codex session fit the scoped change and used workspace search, patch editing and shell verification.
- Updated `src/auth/auth.service.ts`, `README.md` and `AGENTS.md`. Login and registration share the signing path. New tokens expire 30 days after issuance. Existing tokens retain their original expiry. The frontend already stores the backend bearer token in local storage.
- `npm.cmd run build`, `npm.cmd test` and `npm.cmd run test:e2e` passed with 44 unit and 28 HTTP tests. A Node check against the compiled AuthService used an in-memory user stub to confirm both issuance paths work one millisecond before expiry and reject at the expiry boundary.
- `npm.cmd run lint` could not load the Oxlint native binding because Windows Application Control blocked it. Reviewed the scoped edits directly because the backend files are untracked. No live deployment, additional human intervention, commit or pull request occurred.
