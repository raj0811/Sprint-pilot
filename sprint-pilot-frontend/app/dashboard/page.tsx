import type { Metadata } from 'next';
import { WorkspaceDashboard } from './workspace-dashboard';

export const metadata: Metadata = { title: 'Dashboard · SprintPilot AI' };
export default function DashboardPage() { return <WorkspaceDashboard />; }
