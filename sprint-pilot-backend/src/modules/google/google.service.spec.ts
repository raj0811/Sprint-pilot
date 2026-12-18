import { ConfigService } from '@nestjs/config';
import { Types } from 'mongoose';
import type { AuthService } from '../../auth/auth.service.js';
import type { DatabaseService } from '../../database/database.service.js';
import { GoogleService } from './google.service.js';

const userId = new Types.ObjectId().toHexString();
const projectId = new Types.ObjectId().toHexString();
const sprintId = new Types.ObjectId().toHexString();
const proof = 'a'.repeat(43);

function setup() {
  const updateOne = vi.fn().mockResolvedValue({ matchedCount: 1 });
  const findById = vi.fn().mockReturnValue({
    select: vi.fn().mockResolvedValue({ email: 'member@example.test' }),
  });
  const findSprint = vi.fn().mockReturnValue({
    select: vi.fn().mockReturnValue({ lean: vi.fn().mockResolvedValue(null) }),
  });
  const loginWithGoogle = vi
    .fn()
    .mockResolvedValue({ accessToken: 'sprintpilot-session' });
  const config = new ConfigService(
    {
      GOOGLE_CLIENT_ID: 'mock-client',
      GOOGLE_CLIENT_SECRET: 'mock-secret',
      GOOGLE_REDIRECT_URI: 'http://localhost:3005/api/google/callback',
      GOOGLE_TOKEN_KEY: 'ab'.repeat(32),
    },
    { skipProcessEnv: true },
  );
  const database = {
    UserSchema: { findById, updateOne },
    SprintSchema: { findOne: findSprint },
  } as unknown as DatabaseService;
  const auth = { loginWithGoogle } as unknown as AuthService;
  return {
    service: new GoogleService(config, database, auth),
    updateOne,
    findSprint,
    loginWithGoogle,
  };
}

function googleResponse(email: string, verified = true) {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({
        access_token: 'mock-access',
        refresh_token: 'mock-refresh',
        scope: 'openid email https://www.googleapis.com/auth/drive.file',
      }),
    )
    .mockResolvedValueOnce(
      Response.json({
        sub: 'google-subject',
        email,
        email_verified: verified,
        name: 'Example member',
      }),
    );
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

afterEach(() => vi.unstubAllGlobals());

describe('Google Workspace authorization', () => {
  it('requests data scopes only when connecting apps and uses PKCE', () => {
    const { service } = setup();
    const login = new URL(service.authorize(proof, proof, false).url)
      .searchParams;
    const apps = new URL(service.authorize(proof, proof, true).url)
      .searchParams;
    expect(login.get('scope')).toBe('openid email profile');
    expect(login.get('code_challenge_method')).toBe('S256');
    expect(apps.get('access_type')).toBe('offline');
    expect(apps.get('scope')).toContain(
      'https://www.googleapis.com/auth/calendar.freebusy',
    );
    expect(apps.get('scope')).toContain(
      'https://www.googleapis.com/auth/drive.file',
    );
  });

  it('uses the verified Google subject for sign-in and rejects unverified emails', async () => {
    const { service, loginWithGoogle } = setup();
    googleResponse('MEMBER@example.test');
    await expect(service.signIn('mock-code', proof)).resolves.toEqual({
      accessToken: 'sprintpilot-session',
    });
    expect(loginWithGoogle).toHaveBeenCalledWith(
      'google-subject',
      'member@example.test',
      'Example member',
    );
    googleResponse('member@example.test', false);
    await expect(service.signIn('mock-code', proof)).rejects.toThrow(
      'verified email',
    );
    expect(loginWithGoogle).toHaveBeenCalledTimes(1);
  });

  it('rejects a Google account with a different email before persisting a grant', async () => {
    const { service, updateOne } = setup();
    googleResponse('other@example.test');
    await expect(service.connect(userId, 'mock-code', proof)).rejects.toThrow(
      'matches your SprintPilot email',
    );
    expect(updateOne).not.toHaveBeenCalled();
  });

  it('stores only granted scopes and encrypts the refresh token', async () => {
    const { service, updateOne } = setup();
    googleResponse('member@example.test');
    await expect(service.connect(userId, 'mock-code', proof)).resolves.toEqual({
      connected: true,
    });
    expect(updateOne).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: userId,
        email: 'member@example.test',
        googleSubject: { $exists: false },
        googleRefreshToken: { $exists: false },
      }),
      {
        $set: {
          googleSubject: 'google-subject',
          googleRefreshToken: expect.not.stringContaining('mock-refresh'),
          googleScopes: ['https://www.googleapis.com/auth/drive.file'],
        },
      },
    );
  });

  it('scopes sprint export to the caller and stops before calling Google for a missing sprint', async () => {
    const { service, findSprint } = setup();
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    await expect(
      service.exportSprint(userId, projectId, sprintId, 'docs'),
    ).rejects.toThrow('Sprint not found');
    expect(findSprint).toHaveBeenCalledWith({
      ownerId: new Types.ObjectId(userId),
      projectId: new Types.ObjectId(projectId),
      _id: new Types.ObjectId(sprintId),
    });
    expect(fetch).not.toHaveBeenCalled();
  });
});
