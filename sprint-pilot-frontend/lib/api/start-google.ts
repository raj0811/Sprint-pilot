export async function startGoogle(mode: 'login' | 'apps') {
  const response = await fetch('/api/google/start', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-SprintPilot-OAuth': 'start' },
    body: JSON.stringify({ mode }),
  });
  const data = await response.json() as { message?: string; url?: string };
  if (!response.ok || !data.url) throw new Error(data.message ?? 'Could not start Google authorization.');
  if (mode === 'login') window.localStorage.removeItem('sprintpilot_access_token');
  window.location.assign(data.url);
}
