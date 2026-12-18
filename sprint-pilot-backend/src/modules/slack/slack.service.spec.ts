import { Types } from 'mongoose';
import { DatabaseService } from '../../database/database.service.js';
import { SlackService } from './slack.service.js';
import { SlackNotificationsService } from './slack-notifications.service.js';
import { slackScopes } from './slack-api.js';

const owner = new Types.ObjectId();
const anotherOwner = new Types.ObjectId();
const project = new Types.ObjectId();
const item = new Types.ObjectId();
const assignee = new Types.ObjectId();
const teamId = 'T123456';
const channelId = 'C123456';
const token = 'xoxb-test-only';

function query<T>(result: T) {
  return {
    select: vi.fn().mockReturnThis(),
    lean: vi.fn().mockReturnThis(),
    exec: vi.fn().mockResolvedValue(result),
  };
}

describe('Slack integration', () => {
  beforeEach(() => {
    vi.stubEnv('SLACK_CLIENT_ID', 'test-client');
    vi.stubEnv('SLACK_CLIENT_SECRET', 'test-secret');
    vi.stubEnv(
      'SLACK_REDIRECT_URI',
      'https://app.example.test/api/slack/callback',
    );
    vi.stubEnv('SLACK_TOKEN_ENCRYPTION_KEY', 'a1'.repeat(32));
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('binds the one-time authorization state to the owner and encrypts the issued bot token', async () => {
    let stateRecord:
      | { digest: string; ownerId: Types.ObjectId; projectId: Types.ObjectId }
      | undefined;
    let installation:
      | { ownerId: Types.ObjectId; teamId: string; encryptedToken: string }
      | undefined;
    const stateQuery = vi.fn(({ ownerId }: { ownerId: Types.ObjectId }) => {
      if (!stateRecord?.ownerId.equals(ownerId)) return query(null);
      const found = stateRecord;
      stateRecord = undefined;
      return query(found);
    });
    const service = new SlackService({
      ProjectSchema: { findOne: vi.fn(() => query({ name: 'Project' })) },
      SlackOAuthStateSchema: {
        create: (value: NonNullable<typeof stateRecord>) => {
          stateRecord = value;
        },
        findOneAndDelete: stateQuery,
      },
      SlackInstallationSchema: {
        findOne: () => query(installation ?? null),
        updateOne: vi.fn((scope, update) => {
          installation = {
            ...scope,
            encryptedToken: update.$set.encryptedToken,
          };
          return query({ matchedCount: 1 });
        }),
      },
    } as unknown as DatabaseService);
    const fetch = vi.fn().mockResolvedValue(
      Response.json({
        ok: true,
        team: { id: teamId, name: 'Fixture team' },
        token_type: 'bot',
        access_token: token,
        scope: slackScopes.join(','),
      }),
    );
    vi.stubGlobal('fetch', fetch);
    const { url } = await service.authorize(String(owner), String(project));
    const state = new URL(url).searchParams.get('state');
    expect(state).toHaveLength(43);
    expect(stateRecord?.digest).not.toBe(state);
    await expect(
      service.complete(String(anotherOwner), { state, code: 'fixture-code' }),
    ).rejects.toMatchObject({ status: 400 });
    expect(fetch).not.toHaveBeenCalled();
    await expect(
      service.complete(String(owner), { state, code: 'fixture-code' }),
    ).resolves.toEqual({ projectId: String(project), status: 'connected' });
    expect(installation?.encryptedToken).not.toContain(token);
    await expect(service.installation(owner)).resolves.toEqual({
      teamId,
      token,
    });
    await expect(
      service.complete(String(owner), { state, code: 'fixture-code' }),
    ).rejects.toMatchObject({ status: 400 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('uses project preferences to queue one job per eligible assignment recipient', async () => {
    const insert = vi.fn();
    const db = {
      ProjectSchema: {
        findOne: vi.fn(() =>
          query({
            slack: {
              teamId,
              channelId,
              announceSprints: true,
              announceTasks: false,
              notifyAssignees: false,
              mentionAssignees: true,
            },
          }),
        ),
      },
      SlackNotificationSchema: { bulkWrite: insert },
    } as unknown as DatabaseService;
    const notifications = new SlackNotificationsService(
      db,
      new SlackService(db),
    );
    await notifications.enqueue(owner, project, [
      { kind: 'sprint', itemId: item },
      { kind: 'task', itemId: item },
      { kind: 'assignment', itemId: item, assigneeIds: [assignee] },
    ]);
    expect(insert).toHaveBeenCalledWith(
      [
        {
          updateOne: expect.objectContaining({
            update: {
              $setOnInsert: expect.objectContaining({
                ownerId: owner,
                projectId: project,
                kind: 'sprint',
                channelId,
              }),
            },
          }),
        },
        {
          updateOne: expect.objectContaining({
            update: {
              $setOnInsert: expect.objectContaining({
                ownerId: owner,
                projectId: project,
                kind: 'assignment_channel',
                assigneeId: assignee,
              }),
            },
          }),
        },
      ],
      { ordered: false },
    );
  });

  it.each(['assignment', 'assignment_channel'] as const)(
    'delivers %s only while the member can access the project',
    async (kind) => {
      const channelMention = kind === 'assignment_channel';
      vi.useFakeTimers();
      const sprintId = new Types.ObjectId();
      const job = {
        _id: new Types.ObjectId(),
        ownerId: owner,
        projectId: project,
        itemId: item,
        assigneeId: assignee,
        kind,
        teamId,
        channelId,
        attempts: 1,
      };
      const exists = vi
        .fn()
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ _id: assignee });
      const updateOne = vi.fn(() => query({}));
      const db = {
        ProjectSchema: {
          findOne: () =>
            query({
              name: 'Project',
              slack: {
                teamId,
                channelId,
                notifyAssignees: true,
                mentionAssignees: true,
              },
            }),
        },
        SlackNotificationSchema: {
          findOneAndUpdate: () => query(job),
          updateOne,
        },
        TaskSchema: {
          findOne: () =>
            query({
              _id: item,
              title: 'Launch Task',
              sprintId,
              status: 'todo',
              priority: 'high',
              assigneeIds: [assignee],
            }),
        },
        SprintSchema: {
          findOne: () => query({ _id: sprintId, name: 'Launch' }),
        },
        UserSchema: { findById: () => query({ email: 'member@example.test' }) },
        WorkspaceMemberSchema: { exists },
      } as unknown as DatabaseService;
      const slack = new SlackService(db);
      vi.spyOn(slack, 'installation').mockResolvedValue({ teamId, token });
      const fetch = vi
        .fn()
        .mockResolvedValueOnce(
          Response.json({ ok: true, user: { id: 'U123456', team_id: teamId } }),
        )
        .mockResolvedValueOnce(
          Response.json({
            ok: true,
            channel: channelMention
              ? {
                  id: channelId,
                  name: 'engineering',
                  is_channel: true,
                  is_member: true,
                }
              : { id: 'D123456' },
          }),
        )
        .mockResolvedValueOnce(Response.json({ ok: true }));
      vi.stubGlobal('fetch', fetch);
      const worker = new SlackNotificationsService(db, slack);
      worker.onModuleInit();
      try {
        await vi.advanceTimersByTimeAsync(2000);
        expect(fetch).not.toHaveBeenCalled();
        expect(updateOne).toHaveBeenLastCalledWith(expect.anything(), {
          $set: { status: 'skipped', expiresAt: expect.any(Date) },
        });
        await vi.advanceTimersByTimeAsync(2000);
        expect(fetch).toHaveBeenCalledTimes(3);
        const [conversationUrl, conversationOptions] = fetch.mock.calls[1] as [
          URL,
          RequestInit,
        ];
        expect(conversationUrl.pathname).toBe(
          channelMention
            ? '/api/conversations.info'
            : '/api/conversations.open',
        );
        if (!channelMention)
          expect(JSON.parse(String(conversationOptions.body))).toEqual({
            users: 'U123456',
          });
        const [endpoint, options] = fetch.mock.calls[2] as [URL, RequestInit];
        expect(endpoint.pathname).toBe('/api/chat.postMessage');
        const message = JSON.parse(String(options.body));
        expect(message).toMatchObject({
          channel: channelMention ? channelId : 'D123456',
          text: channelMention ? 'Task assigned' : 'Task assigned to you',
        });
        if (channelMention)
          expect(message.blocks).toContainEqual({
            type: 'section',
            text: { type: 'mrkdwn', text: 'Assigned to <@U123456>' },
          });
        expect(updateOne).toHaveBeenLastCalledWith(expect.anything(), {
          $set: { status: 'sent', expiresAt: expect.any(Date) },
        });
      } finally {
        await worker.onModuleDestroy();
        vi.useRealTimers();
      }
    },
  );

  it('sends a test only to the stored owner email and throttles repeat calls', async () => {
    const findById = vi.fn(() => query({ email: 'owner@example.test' }));
    const service = new SlackService({
      ProjectSchema: { findOne: () => query({ name: 'Project' }) },
      UserSchema: { findById },
    } as unknown as DatabaseService);
    vi.spyOn(service, 'installation').mockResolvedValue({ teamId, token });
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ ok: true, user: { id: 'U123456', team_id: teamId } }),
      )
      .mockResolvedValueOnce(
        Response.json({ ok: true, channel: { id: 'D123456' } }),
      )
      .mockResolvedValueOnce(Response.json({ ok: true }));
    vi.stubGlobal('fetch', fetch);

    await expect(
      service.testDelivery(String(owner), String(project)),
    ).resolves.toEqual({ delivered: true });
    expect(findById).toHaveBeenCalledWith(owner);
    expect((fetch.mock.calls[0][0] as URL).searchParams.get('email')).toBe(
      'owner@example.test',
    );
    expect(
      JSON.parse(String((fetch.mock.calls[2][1] as RequestInit).body)),
    ).toMatchObject({
      channel: 'D123456',
      text: expect.stringContaining('delivery test'),
    });
    await expect(
      service.testDelivery(String(owner), String(project)),
    ).rejects.toMatchObject({ status: 429 });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('rejects external shared channels before saving project settings', async () => {
    const updateOne = vi.fn();
    const service = new SlackService({
      ProjectSchema: { findOne: () => query({ name: 'Project' }), updateOne },
    } as unknown as DatabaseService);
    vi.spyOn(service, 'installation').mockResolvedValue({ teamId, token });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        Response.json({
          ok: true,
          channel: {
            id: channelId,
            name: 'shared',
            is_channel: true,
            is_member: true,
            is_ext_shared: true,
          },
        }),
      ),
    );
    await expect(
      service.save(String(owner), String(project), {
        channelId,
        announceSprints: true,
        announceTasks: true,
        notifyAssignees: true,
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(updateOne).not.toHaveBeenCalled();
  });
});
