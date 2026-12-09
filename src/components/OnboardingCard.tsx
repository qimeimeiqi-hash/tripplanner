// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 qimeimeiqi

import { useTranslation } from 'react-i18next'

const GEMINI_API_KEY_PAGE = 'https://aistudio.google.com/apikey'

interface OnboardingCardProps {
  /** Switches the provider to the Gemini preset and opens the Settings tab. */
  onUseGemini: () => void
}

/**
 * Shown on the plan tab until an API key is saved, so a first-time user (e.g. someone who just
 * downloaded the offline package) learns what a key is and how to get a free one before they
 * fill in the whole form and hit a "missing API key" error.
 */
export default function OnboardingCard({ onUseGemini }: OnboardingCardProps) {
  const { t } = useTranslation()

  return (
    <section className="onboarding-card">
      <h2>{t('onboarding.title')}</h2>
      <p>{t('onboarding.intro')}</p>
      <ol>
        <li>{t('onboarding.step1')}</li>
        <li>{t('onboarding.step2')}</li>
        <li>{t('onboarding.step3')}</li>
      </ol>
      <div className="onboarding-actions">
        <a
          className="secondary-btn"
          href={GEMINI_API_KEY_PAGE}
          target="_blank"
          rel="noopener noreferrer"
        >
          {t('onboarding.getKey')}
        </a>
        <button type="button" className="primary-btn" onClick={onUseGemini}>
          {t('onboarding.useGemini')}
        </button>
      </div>
    </section>
  )
}
