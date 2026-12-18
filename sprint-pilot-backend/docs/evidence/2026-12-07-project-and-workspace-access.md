# Project and workspace access

## Objective and design

Understand, plan, build, test, review and document scoped invitations, Viewer and Editor roles, and team membership management. The Codex desktop coding agent used repository inspection, source patches, TypeScript builds and HTTP tests across both repositories. Exact model and reasoning effort unknown.

## Changes and review

- Workspace membership records now carry independent workspace and project grants. Invitation acceptance applies the chosen scope inside the existing transaction. Existing members retain their original permissions until an owner changes them.
- The access guard filters project-only listings and authorizes project reads and writes against the requested project. Scoped editor endpoints retain the authenticated actor for comments and reject cross-project task moves. Assignment targets must be eligible for the project.
- The dashboard adds project sharing, role selection and grant revocation. Workspace team controls add and remove existing members. The API proxy and backend README reflect the updated contract.
- Reviewed the authorization routes and ownership predicates. Repository status showed preexisting changes and untracked files. No package installation, commit, push or deployment occurred.

## Verification

- Both production builds and frontend ESLint passed. The first backend build found a widened Mongo filter literal, corrected before the successful build.
- Backend Vitest passed 44 unit tests and 28 HTTP tests. The new tests cover a filtered project listing, denied access to a different project, denied Viewer writes, scoped Editor writes, and denied cross-project moves and member management.
- Backend Oxlint could not start because Windows Application Control blocked its native binding.
- Browser interactions and live MongoDB invitation acceptance were not verified.
