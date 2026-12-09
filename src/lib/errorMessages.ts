// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 qimeimeiqi

/**
 * Maps AI request failures to user-facing, translatable messages instead of showing the
 * provider's raw HTTP response body (see `AiCallError` in `aiClient.ts`, whose message for an
 * HTTP failure always has the form `HTTP_<status>: <raw response body>`).
 */

export interface HttpErrorPresentation {
  /** i18n key for the short, plain-language explanation of what went wrong. */
  messageKey: string
  /** i18n key for the suggested next action the user can take. */
  actionKey: string
}

/**
 * Extracts the numeric HTTP status code from an `AiCallError` message, if it carries one.
 * Returns null for non-HTTP failures (e.g. `EMPTY_RESPONSE`, `MISSING_API_KEY`) or any other
 * error message that doesn't match the `HTTP_<status>: ...` shape.
 */
export function extractHttpStatus(message: string): number | null {
  const match = message.match(/^HTTP_(\d+):/)
  return match ? Number(match[1]) : null
}

const INVALID_API_KEY_BODY_PATTERN = /valid API key|API_KEY_INVALID/i

/**
 * Like `extractHttpStatus`, but corrects providers that report a bad key with a non-401
 * status. Google Gemini answers an invalid key with HTTP 400 ("Please pass a valid API key" /
 * reason API_KEY_INVALID); without this the user would see a generic "unknown error" instead
 * of "your API key is invalid" — on the very provider the onboarding card recommends.
 */
export function resolveEffectiveHttpStatus(message: string): number | null {
  const status = extractHttpStatus(message)
  if (status === 400 && INVALID_API_KEY_BODY_PATTERN.test(message)) {
    return 401
  }
  return status
}

/**
 * Maps an HTTP status code (or null, for a non-HTTP failure) to the i18n keys for a
 * user-facing message and a suggested next action. Unrecognized status codes — and null —
 * fall back to a generic "unknown error" message rather than surfacing raw provider output.
 */
export function getHttpErrorMessage(status: number | null): HttpErrorPresentation {
  if (status === 401) {
    return {
      messageKey: 'errors.http.unauthorized.message',
      actionKey: 'errors.http.unauthorized.action',
    }
  }
  if (status === 403) {
    return {
      messageKey: 'errors.http.forbidden.message',
      actionKey: 'errors.http.forbidden.action',
    }
  }
  if (status === 404) {
    return {
      messageKey: 'errors.http.notFound.message',
      actionKey: 'errors.http.notFound.action',
    }
  }
  if (status === 429) {
    return {
      messageKey: 'errors.http.rateLimited.message',
      actionKey: 'errors.http.rateLimited.action',
    }
  }
  if (status !== null && status >= 500 && status < 600) {
    return {
      messageKey: 'errors.http.server.message',
      actionKey: 'errors.http.server.action',
    }
  }
  return {
    messageKey: 'errors.http.unknown.message',
    actionKey: 'errors.http.unknown.action',
  }
}

/**
 * True when the request never got an HTTP answer at all — offline, DNS failure, or the
 * provider refusing a direct browser call via CORS. `fetch` signals all of these by rejecting
 * with a TypeError (worded differently per browser), so the type is the reliable signal.
 */
export function isNetworkFailure(err: unknown): boolean {
  return err instanceof TypeError
}
