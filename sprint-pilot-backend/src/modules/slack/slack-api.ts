import { BadGatewayException } from '@nestjs/common';

export const slackScopes = [
  'chat:write',
  'im:write',
  'channels:read',
  'groups:read',
  'users:read',
  'users:read.email',
];

export class SlackApiError extends BadGatewayException {
  constructor(
    readonly transient: boolean,
    readonly retryAfterMs?: number,
    readonly errorCode?: string,
    readonly method?: string,
    readonly providerStatus?: number,
  ) {
    super('Slack request failed.');
  }
}

export async function slackRequest<T>(
  method: string,
  token: string | undefined,
  body: URLSearchParams | Record<string, unknown>,
) {
  const endpoint = new URL(`https://slack.com/api/${method}`);
  const read = body instanceof URLSearchParams && method !== 'oauth.v2.access';
  if (read) endpoint.search = body.toString();
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: read ? 'GET' : 'POST',
      headers: {
        'Content-Type':
          body instanceof URLSearchParams
            ? 'application/x-www-form-urlencoded'
            : 'application/json',
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: read
        ? undefined
        : body instanceof URLSearchParams
          ? body
          : JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(5_000),
    });
  } catch {
    throw new SlackApiError(true, undefined, undefined, method);
  }
  if (!response.ok) {
    const retryAfter = Number(response.headers.get('retry-after'));
    throw new SlackApiError(
      response.status === 429 || response.status >= 500,
      Number.isFinite(retryAfter) && retryAfter > 0
        ? retryAfter * 1000
        : undefined,
      undefined,
      method,
      response.status,
    );
  }
  const payload = (await response.json().catch(() => null)) as
    (T & { ok?: boolean; error?: string }) | null;
  if (!payload?.ok) {
    const error = payload?.error;
    throw new SlackApiError(
      !payload ||
        ['internal_error', 'service_unavailable', 'ratelimited'].includes(
          error ?? '',
        ),
      undefined,
      error,
      method,
      response.status,
    );
  }
  return payload;
}

export type SlackChannel = {
  id: string;
  name: string;
  is_channel?: boolean;
  is_group?: boolean;
  is_member?: boolean;
  is_archived?: boolean;
  is_ext_shared?: boolean;
};

export function canPostToChannel(channel: SlackChannel) {
  return Boolean(
    /^([CG])[A-Z0-9]{2,39}$/.test(channel.id) &&
    channel.name &&
    (channel.is_channel || channel.is_group) &&
    channel.is_member &&
    !channel.is_archived &&
    !channel.is_ext_shared,
  );
}

export async function getSlackChannel(token: string, id: string) {
  const { channel } = await slackRequest<{ channel?: SlackChannel }>(
    'conversations.info',
    token,
    new URLSearchParams({ channel: id }),
  );
  return channel && channel.id === id && canPostToChannel(channel)
    ? channel
    : undefined;
}

const knownSlackErrors = new Set([
  'missing_scope',
  'invalid_auth',
  'token_revoked',
  'account_inactive',
  'channel_not_found',
  'not_in_channel',
  'cannot_dm_bot',
  'user_not_found',
  'users_not_found',
  'user_disabled',
  'restricted_action',
  'invalid_blocks',
  'messages_tab_disabled',
  'no_permission',
  'access_denied',
  'restricted_action_read_only_channel',
  'ratelimited',
  'internal_error',
  'service_unavailable',
  'invalid_dm_channel',
]);

export function slackDiagnostic(error: unknown) {
  if (!(error instanceof SlackApiError)) return {};
  return {
    method: error.method,
    providerStatus: error.providerStatus,
    providerCode: knownSlackErrors.has(error.errorCode ?? '')
      ? error.errorCode
      : undefined,
  };
}

export async function lookupSlackUser(
  token: string,
  teamId: string,
  email: string,
) {
  const { user } = await slackRequest<{
    user?: {
      id?: string;
      team_id?: string;
      deleted?: boolean;
      is_bot?: boolean;
      is_stranger?: boolean;
    };
  }>('users.lookupByEmail', token, new URLSearchParams({ email }));
  return typeof user?.id === 'string' &&
    /^[UW][A-Z0-9]{2,39}$/.test(user.id) &&
    user.team_id === teamId &&
    !user.deleted &&
    !user.is_bot &&
    !user.is_stranger
    ? user.id
    : undefined;
}

export async function openSlackDirectMessage(token: string, userId: string) {
  const { channel } = await slackRequest<{ channel?: { id?: string } }>(
    'conversations.open',
    token,
    { users: userId },
  );
  if (
    typeof channel?.id !== 'string' ||
    !/^D[A-Z0-9]{2,39}$/.test(channel.id)
  ) {
    throw new SlackApiError(
      false,
      undefined,
      'invalid_dm_channel',
      'conversations.open',
    );
  }
  return channel.id;
}
