# Workspace teams and assignments

## Objective and design

Understand, plan, build, test, review and document the owner and teammate workflows for invitations, teams, task assignments and sprint leadership. Desktop coding agent used repository inspection, source patches and native project checks. Model family GPT-6, exact model and reasoning effort unknown. The work required coordinated NestJS and Next.js changes and verification of workspace authorization.

## Changes

- Backend auth guard and planning modules scope workspace requests to authenticated owners or accepted members. Workspace Mongoose schemas and service handle teams, time-limited hashed invite tokens and transactional membership acceptance.
- Task and sprint modules support multiple assignees and one sprint leader and enforce scoped status permissions. The HTTP suite exercises verified and forged workspace selection and role-gated mutations.
- Frontend dashboard components support workspace switching, invitation acceptance, team creation and assignments. The same-origin API proxy forwards the workspace selector, and shared boards expose actions based on the member's access.
- Backend README documents the workspace contract and MongoDB transaction requirement.

## Verification

- Backend and frontend production builds passed.
- Frontend ESLint passed.
- Backend Vitest passed 44 unit tests and 26 HTTP end-to-end tests using test doubles.
- Git diff whitespace checks passed. The backend repository has no tracked baseline to compare against.
- Windows Application Control blocked the Oxlint native binding. Backend lint remains unverified.
- Browser testing and live MongoDB invitation acceptance were not performed. No human intervention, package installation, commit, push or deployment occurred.
