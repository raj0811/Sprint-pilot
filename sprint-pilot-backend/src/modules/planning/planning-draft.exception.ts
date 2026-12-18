import { BadGatewayException, BadRequestException } from '@nestjs/common';

const messages = {
  timeout: 'AI planning timed out. Try again with a smaller request.',
  transport: 'The planner could not reach OpenAI. Try again shortly.',
  quota: 'The OpenAI account has reached its quota or billing limit.',
  rate_limit: 'OpenAI is rate-limiting AI planning. Try again shortly.',
  configuration:
    'OpenAI rejected the planner configuration. Ask your administrator to check the API key, model access, and planner settings.',
  provider_unavailable: 'OpenAI is temporarily unavailable. Try again shortly.',
  provider_rejected: 'OpenAI could not accept the planning request.',
  response_json: 'OpenAI returned an unreadable response. Try again.',
  response_shape: 'OpenAI returned an incomplete response. Try again.',
  output_limit:
    'The AI draft exceeded the output limit. Ask for a smaller plan.',
  refusal: 'The AI could not draft this plan. Try rephrasing the request.',
  output_json: 'The AI returned an unreadable draft. Try again.',
  plan_validation:
    'The AI returned a draft with invalid fields or dates. Try again or specify clearer dates and limits.',
  schedule_reference:
    'The AI draft referenced a task outside the provided sprint context. Try again.',
} satisfies Record<string, string>;

export type PlanningFailure = keyof typeof messages;

export class PlanningDraftException extends BadGatewayException {
  readonly publicMessage: string;

  constructor(reason: PlanningFailure) {
    const message = messages[reason];
    super(message);
    this.publicMessage = message;
  }
}

const quotaCodes = new Set([
  'insufficient_quota',
  'billing_hard_limit_reached',
  'organization_spend_limit_exceeded',
  'project_spend_limit_exceeded',
  'api_key_spend_limit_exceeded',
  'organization_usage_limit_exceeded',
]);
const providerCodes = new Set([
  ...quotaCodes,
  'invalid_api_key',
  'model_not_found',
  'invalid_json_schema',
  'unsupported_value',
  'unsupported_parameter',
  'invalid_value',
  'invalid_request_error',
  'rate_limit_exceeded',
  'slow_down',
  'server_is_overloaded',
  'context_length_exceeded',
  'content_filter',
  'server_error',
  'service_unavailable_error',
  'rate_limit_error',
]);
const networkCodes = new Set([
  'ENOTFOUND',
  'EAI_AGAIN',
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT',
  'CERT_HAS_EXPIRED',
  'SELF_SIGNED_CERT_IN_CHAIN',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
]);
const providerParameters = new Set([
  'model',
  'response_format',
  'response_format.json_schema',
  'max_completion_tokens',
]);

function allowed(value: unknown, values: Set<string>) {
  return typeof value === 'string' && values.has(value) ? value : undefined;
}

export function providerFailure(status: number, body: unknown) {
  const error = (
    body as {
      error?: { code?: unknown; type?: unknown; param?: unknown };
    } | null
  )?.error;
  const code = allowed(error?.code, providerCodes);
  const type = allowed(error?.type, providerCodes);
  const parameter = allowed(error?.param, providerParameters);
  let reason: PlanningFailure = 'provider_rejected';
  if (quotaCodes.has(code ?? '') || type === 'insufficient_quota')
    reason = 'quota';
  else if (status === 429) reason = 'rate_limit';
  else if (status === 408 || status === 504) reason = 'timeout';
  else if (status >= 500) reason = 'provider_unavailable';
  else if (
    status === 401 ||
    status === 403 ||
    status === 404 ||
    parameter !== undefined ||
    code === 'invalid_json_schema' ||
    code === 'unsupported_parameter' ||
    code === 'unsupported_value'
  )
    reason = 'configuration';
  return { reason, code, type, parameter };
}

export function networkFailureCode(error: unknown) {
  const failure = error as {
    cause?: { code?: unknown };
    code?: unknown;
  } | null;
  return allowed(failure?.cause?.code ?? failure?.code, networkCodes);
}

export function planValidationRule(error: unknown) {
  if (!(error instanceof BadRequestException)) return undefined;
  const { message } = error;
  if (/must fall within/i.test(message)) return 'date_outside_parent_window';
  if (/date order|on or after/i.test(message)) return 'invalid_date_order';
  if (/valid date|YYYY-MM-DD|date fields/i.test(message)) return 'invalid_date';
  if (/schedule update|valid identifier/i.test(message))
    return 'invalid_schedule_update';
  if (/^Provide up to/.test(message)) return 'invalid_collection';
  if (/at least one sprint/.test(message)) return 'missing_required_work';
  return 'invalid_field';
}
