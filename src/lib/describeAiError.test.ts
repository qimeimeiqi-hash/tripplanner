// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 qimeimeiqi

import type { TFunction } from 'i18next'
import { describe, expect, it } from 'vitest'
import { AiCallError } from './aiClient'
import { describeAiError } from './describeAiError'

// A fake translator that echoes the key plus any interpolation values, so each test can assert
// exactly which message key was chosen and with which parameters.
const fakeTranslate = ((key: string, options?: Record<string, unknown>) =>
  options ? `${key}${JSON.stringify(options)}` : key) as unknown as TFunction

describe('describeAiError', () => {
  it('maps a missing API key to the dedicated missingApiKey message', () => {
    expect(describeAiError(new AiCallError('MISSING_API_KEY'), fakeTranslate)).toBe(
      'errors.missingApiKey',
    )
  })

  it('maps unparseable or wrongly-shaped AI output to invalidResponse', () => {
    expect(describeAiError(new Error('AI_RESPONSE_NOT_JSON'), fakeTranslate)).toBe(
      'errors.invalidResponse',
    )
    expect(describeAiError(new Error('AI_RESPONSE_SHAPE_INVALID'), fakeTranslate)).toBe(
      'errors.invalidResponse',
    )
  })

  it('lists each missing core section by its translated heading', () => {
    const err = new Error('AI_RESPONSE_MISSING_CORE_SECTIONS:mustEatFood,pitfallWarnings')
    expect(describeAiError(err, fakeTranslate)).toBe(
      'errors.missingCoreSections{"sections":"itinerary.mustEatFood, itinerary.pitfallWarnings"}',
    )
  })

  it('maps an HTTP 401 to the unauthorized message followed by its action, never the raw body', () => {
    const err = new AiCallError('HTTP_401: {"error":"secret raw body"}')
    expect(describeAiError(err, fakeTranslate)).toBe(
      'errors.http.unauthorized.message errors.http.unauthorized.action',
    )
  })

  it('maps Gemini\'s invalid-key HTTP 400 to the unauthorized message, not unknown', () => {
    const err = new AiCallError('HTTP_400: [{"error":{"message":"Please pass a valid API key"}}]')
    expect(describeAiError(err, fakeTranslate)).toBe(
      'errors.http.unauthorized.message errors.http.unauthorized.action',
    )
  })

  it('maps a fetch TypeError (offline or CORS-blocked provider) to the networkFailed message', () => {
    expect(describeAiError(new TypeError('Failed to fetch'), fakeTranslate)).toBe(
      'errors.networkFailed',
    )
  })

  it('falls back to requestFailed with the raw message for any other error', () => {
    expect(describeAiError(new Error('something odd'), fakeTranslate)).toBe(
      'errors.requestFailed{"message":"something odd"}',
    )
  })

  it('stringifies a non-Error thrown value in the fallback message', () => {
    expect(describeAiError('plain string', fakeTranslate)).toBe(
      'errors.requestFailed{"message":"plain string"}',
    )
  })
})
