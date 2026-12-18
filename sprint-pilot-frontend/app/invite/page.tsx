'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { PENDING_INVITE } from '../dashboard/workspace-types';

export default function InvitePage() {
  const router = useRouter();
  const [invalid, setInvalid] = useState(false);

  useEffect(() => {
    const token = window.location.hash.slice(1);
    if (/^[a-f0-9]{64}$/.test(token)) {
      window.sessionStorage.setItem(PENDING_INVITE, token);
      router.replace('/dashboard');
    } else {
      window.setTimeout(() => setInvalid(true), 0);
    }
  }, [router]);

  return <main className="dashboard-loading">
    {invalid ? <><span>The workspace invitation link is invalid.</span><Link href="/dashboard">Back to dashboard</Link></> : <span>Opening your workspace invitation…</span>}
  </main>;
}
