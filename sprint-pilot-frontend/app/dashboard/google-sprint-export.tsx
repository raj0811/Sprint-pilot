'use client';

import { backendFetch } from '@/lib/api/client';
import Link from 'next/link';
import { useState } from 'react';

type Format = 'docs' | 'sheets';

export function GoogleSprintExport({ projectId, sprintId }: { projectId: string; sprintId: string }) {
  const [busy, setBusy] = useState<Format>();
  const [result, setResult] = useState<{ url: string; name: string }>();
  const [error, setError] = useState('');
  const [needsConnection, setNeedsConnection] = useState(false);

  async function exportSprint(format: Format) {
    setBusy(format);
    setError('');
    setResult(undefined);
    setNeedsConnection(false);
    try {
      const response = await backendFetch(`/projects/${projectId}/sprints/${sprintId}/google-export`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ format }),
      });
      const data = await response.json() as { message?: string; url?: string; name?: string };
      if (!response.ok || !data.url) {
        setNeedsConnection(response.status === 403);
        throw new Error(data.message ?? 'Could not export this sprint.');
      }
      setResult({ url: data.url, name: data.name ?? 'sprint export' });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not export this sprint.');
    } finally {
      setBusy(undefined);
    }
  }

  return <details className="board-disclosure google-export">
    <summary>Export to Google</summary>
    <p className="attachment-note">Creates a copy of this sprint’s task titles and statuses in your Google Drive.</p>
    <div className="project-heading-actions">
      <button type="button" className="button-secondary" disabled={Boolean(busy)} onClick={() => void exportSprint('docs')}>{busy === 'docs' ? 'Creating…' : 'Create Google Doc'}</button>
      <button type="button" className="button-secondary" disabled={Boolean(busy)} onClick={() => void exportSprint('sheets')}>{busy === 'sheets' ? 'Creating…' : 'Create Google Sheet'}</button>
    </div>
    {error && <p className="form-error" role="alert">{error} {needsConnection && <Link href="/dashboard/connections">Manage Google access</Link>}</p>}
    {result && <p role="status"><a href={result.url} target="_blank" rel="noreferrer">Open {result.name} in Google</a></p>}
  </details>;
}
