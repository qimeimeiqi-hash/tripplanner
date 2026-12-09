// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 qimeimeiqi

import type { TFunction } from 'i18next'
import { AiCallError } from './aiClient'
import { getHttpErrorMessage, isNetworkFailure, resolveEffectiveHttpStatus } from './errorMessages'
import type { CoreSectionKey } from './prompt'

/**
 * Turns any failure from generating, tweaking, or connection-testing into one localized,
 * human-readable sentence. Shared by App (generation/tweak) and SettingsPanel (connection test).
 */
export function describeAiError(err: unknown, t: TFunction): string {
  if (err instanceof AiCallError && err.message === 'MISSING_API_KEY') {
    return t('errors.missingApiKey')
  }
  if (
    err instanceof Error &&
    (err.message === 'AI_RESPONSE_NOT_JSON' || err.message === 'AI_RESPONSE_SHAPE_INVALID')
  ) {
    return t('errors.invalidResponse')
  }
  if (err instanceof Error && err.message.startsWith('AI_RESPONSE_MISSING_CORE_SECTIONS:')) {
    const missingKeys = err.message.split(':')[1].split(',') as CoreSectionKey[]
    const sections = missingKeys.map((key) => t(`itinerary.${key}`)).join(', ')
    return t('errors.missingCoreSections', { sections })
  }
  if (err instanceof AiCallError) {
    // Never show the provider's raw HTTP response body — map it to a readable,
    // localized explanation plus a suggested next action instead.
    const status = resolveEffectiveHttpStatus(err.message)
    const { messageKey, actionKey } = getHttpErrorMessage(status)
    return `${t(messageKey)} ${t(actionKey)}`
  }
  if (isNetworkFailure(err)) {
    // fetch rejected before any HTTP answer: offline, or a provider that blocks direct
    // browser calls (CORS). The raw "Failed to fetch" tells the user nothing actionable.
    return t('errors.networkFailed')
  }
  const message = err instanceof Error ? err.message : String(err)
  return t('errors.requestFailed', { message })
}
