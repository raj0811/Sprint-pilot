import type { Metadata } from 'next';
import { GoogleConnections } from './google-connections';

export const metadata: Metadata = { title: 'Connected apps · SprintPilot AI' };

export default async function ConnectionsPage({ searchParams }: { searchParams: Promise<{ google?: string }> }) {
  const { google } = await searchParams;
  return <GoogleConnections feedback={google} />;
}
