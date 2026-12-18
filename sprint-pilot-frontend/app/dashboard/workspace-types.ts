export type AccessRole = 'viewer' | 'editor';
export type WorkspaceRole = 'owner' | 'member' | 'project' | AccessRole;
export type Workspace = { id: string; name: string; role: WorkspaceRole; projectAccess?: Record<string, AccessRole> };
export type Team = { id: string; name: string };
export type WorkspaceMember = Workspace & { email: string; teamIds: string[] };
export type WorkspaceRoster = { teams: Team[]; members: WorkspaceMember[] };
export const PENDING_INVITE = 'sprintpilot_pending_workspace_invite';
export const ACTIVE_WORKSPACE = 'sprintpilot_active_workspace';
