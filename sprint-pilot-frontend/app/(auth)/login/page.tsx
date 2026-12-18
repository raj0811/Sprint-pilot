import type { Metadata } from 'next';
import { AuthForm } from '../auth-form';

export const metadata: Metadata = { title: 'Sign in · SprintPilot AI' };
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ registered?: string; google?: string }> }) {
  const params = await searchParams;
  return <AuthForm mode="login" registered={params.registered === '1'} google={params.google} />;
}
