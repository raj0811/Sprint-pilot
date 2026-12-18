import mongoose from 'mongoose';

export function validateEnvironment(environment: Record<string, unknown>) {
  const jwtSecret = environment.JWT_SECRET;
  if (
    typeof jwtSecret !== 'string' ||
    Buffer.byteLength(jwtSecret, 'utf8') < 32
  ) {
    throw new Error('JWT_SECRET is required and must be at least 32 bytes.');
  }

  const value = environment.MONGODB_URI;
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(
      'MONGODB_URI is required. Set it in the environment or .env.',
    );
  }
  const uri = value.trim();
  try {
    // The constructor parses the URI without connecting to the server.
    new mongoose.mongo.MongoClient(uri);
  } catch {
    throw new Error('MONGODB_URI must be a valid MongoDB connection URI.');
  }

  const rawPort = environment.PORT ?? '4005';
  const port = Number(rawPort);
  if (
    typeof rawPort !== 'string' ||
    !/^\d+$/.test(rawPort) ||
    port < 1 ||
    port > 65535
  ) {
    throw new Error('PORT must be an integer between 1 and 65535.');
  }

  const rawOrigins = environment.CORS_ORIGINS ?? 'http://localhost:3005';
  if (typeof rawOrigins !== 'string') {
    throw new Error(
      'CORS_ORIGINS must contain comma-separated HTTP(S) origins.',
    );
  }
  const origins = rawOrigins.trim()
    ? rawOrigins.split(',').map(parseOrigin)
    : [];

  validateGoogleEnvironment(environment);

  return {
    ...environment,
    MONGODB_URI: uri,
    JWT_SECRET: jwtSecret,
    PORT: port,
    CORS_ORIGINS: [...new Set(origins)],
  };
}

function validateGoogleEnvironment(environment: Record<string, unknown>) {
  const {
    GOOGLE_CLIENT_ID: clientId,
    GOOGLE_CLIENT_SECRET: secret,
    GOOGLE_REDIRECT_URI: redirect,
    GOOGLE_TOKEN_KEY: key,
  } = environment;
  if (![clientId, secret, redirect, key].some(Boolean)) return;
  if (
    typeof clientId !== 'string' ||
    !clientId.trim() ||
    typeof secret !== 'string' ||
    !secret.trim() ||
    typeof key !== 'string' ||
    !/^[\da-f]{64}$/i.test(key)
  ) {
    throw new Error(
      'Google OAuth requires a client ID, client secret, redirect URI, and a 64-character hexadecimal GOOGLE_TOKEN_KEY.',
    );
  }
  const url = typeof redirect === 'string' ? URL.parse(redirect) : null;
  if (
    !url ||
    url.username ||
    url.password ||
    url.href !== url.origin + '/api/google/callback' ||
    !(
      url.protocol === 'https:' ||
      (url.protocol === 'http:' &&
        ['localhost', '127.0.0.1'].includes(url.hostname))
    )
  ) {
    throw new Error(
      'GOOGLE_REDIRECT_URI must point to /api/google/callback on the frontend, with HTTPS except on loopback.',
    );
  }
}

function parseOrigin(value: string): string {
  try {
    const origin = value.trim();
    const url = new URL(origin);
    if (
      ['http:', 'https:'].includes(url.protocol) &&
      (origin === url.origin || origin === url.origin + '/')
    ) {
      return url.origin;
    }
  } catch {
    // Avoid leaking the configured value through a URL parsing error.
  }
  throw new Error('CORS_ORIGINS must contain comma-separated HTTP(S) origins.');
}
