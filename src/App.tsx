// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 qimeimeiqi

import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import './App.css'
import ErrorBoundary from './components/ErrorBoundary'
import HistoryPanel from './components/HistoryPanel'
import ItineraryView from './components/ItineraryView'
import LanguageSwitcher from './components/LanguageSwitcher'
import LoadingSkeleton from './components/LoadingSkeleton'
import OnboardingCard from './components/OnboardingCard'
import SettingsPanel from './components/SettingsPanel'
import TripForm from './components/TripForm'
import { callAi } from './lib/aiClient'
import { AUTHOR, COPYRIGHT_YEAR, LICENSE_URL, SOURCE_URL } from './lib/authorship'
import { describeAiError } from './lib/describeAiError'
import {
  buildBudgetTrimInstruction,
  buildPrompt,
  buildTweakPrompt,
  parseItineraryResponse,
} from './lib/prompt'
import { useSettingsStore } from './store/settingsStore'
import { useTripStore } from './store/tripStore'
import type { Itinerary, TripInput, TripRecord } from './types/itinerary'

type Tab = 'plan' | 'history' | 'settings'

function App() {
  const { t, i18n } = useTranslation()
  const [tab, setTab] = useState<Tab>('plan')
  const [isGenerating, setIsGenerating] = useState(false)
  const [retryStatus, setRetryStatus] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<{ itinerary: Itinerary; input: TripInput; id: string } | null>(
    null,
  )
  const [isTweaking, setIsTweaking] = useState(false)
  const [tweakRetryStatus, setTweakRetryStatus] = useState<string | null>(null)
  const [tweakError, setTweakError] = useState<string | null>(null)
  const [tweakLog, setTweakLog] = useState<string[]>([])

  const language = useSettingsStore((s) => s.language)
  const settings = useSettingsStore()
  const setProvider = useSettingsStore((s) => s.setProvider)
  const addTrip = useTripStore((s) => s.addTrip)
  const updateTripItinerary = useTripStore((s) => s.updateTripItinerary)
  const renameTrip = useTripStore((s) => s.renameTrip)

  useEffect(() => {
    i18n.changeLanguage(language)
  }, [language, i18n])

  async function handleGenerate(input: TripInput) {
    setError(null)
    if (!settings.apiKey) {
      setError(t('errors.missingApiKey'))
      return
    }

    setIsGenerating(true)
    setRetryStatus(null)
    try {
      const { systemPrompt, userPrompt } = buildPrompt(input, language)
      const raw = await callAi({
        baseUrl: settings.baseUrl,
        apiKey: settings.apiKey,
        model: settings.model,
        flavor: settings.flavor,
        systemPrompt,
        userPrompt,
        onRetry: (attempt, maxAttempts, delayMs) => {
          setRetryStatus(
            t('errors.retrying', { attempt, maxAttempts, seconds: Math.round(delayMs / 1000) }),
          )
        },
      })
      const itinerary = parseItineraryResponse(raw, input.destination)
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      setResult({ itinerary, input, id })
      setTweakLog([])

      const record: TripRecord = { id, createdAt: Date.now(), input, itinerary }
      addTrip(record)
    } catch (err) {
      setError(describeAiError(err, t))
    } finally {
      setIsGenerating(false)
      setRetryStatus(null)
    }
  }

  async function handleTweak(instruction: string) {
    if (!result) return
    setTweakError(null)
    if (!settings.apiKey) {
      setTweakError(t('errors.missingApiKey'))
      return
    }

    setIsTweaking(true)
    setTweakRetryStatus(null)
    try {
      const { systemPrompt, userPrompt } = buildTweakPrompt(
        result.itinerary,
        result.input,
        instruction,
        language,
      )
      const raw = await callAi({
        baseUrl: settings.baseUrl,
        apiKey: settings.apiKey,
        model: settings.model,
        flavor: settings.flavor,
        systemPrompt,
        userPrompt,
        onRetry: (attempt, maxAttempts, delayMs) => {
          setTweakRetryStatus(
            t('errors.retrying', { attempt, maxAttempts, seconds: Math.round(delayMs / 1000) }),
          )
        },
      })
      const itinerary = parseItineraryResponse(raw, result.input.destination)
      setResult({ itinerary, input: result.input, id: result.id })
      updateTripItinerary(result.id, itinerary)
      setTweakLog((prev) => [...prev, instruction])
    } catch (err) {
      setTweakError(describeAiError(err, t))
    } finally {
      setIsTweaking(false)
      setTweakRetryStatus(null)
    }
  }

  function handleAutoTrimBudget() {
    if (!result?.input.budget) return
    handleTweak(buildBudgetTrimInstruction(result.input.budget, result.input.currency, language))
  }

  function handleUseGemini() {
    setProvider('gemini')
    setTab('settings')
  }

  function handleViewHistory(trip: TripRecord) {
    setResult({ itinerary: trip.itinerary, input: trip.input, id: trip.id })
    setTweakLog([])
    setTweakError(null)
    setTab('plan')
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div>
          <h1>
            <svg
              className="title-icon"
              width="26"
              height="26"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M12 21c-4-3-7-6.5-7-10.5A5.5 5.5 0 0 1 12 6a5.5 5.5 0 0 1 7 4.5C19 14.5 16 18 12 21Z"
                fill="currentColor"
              />
              <path d="M12 21V10" stroke="var(--surface)" strokeWidth="1.4" strokeLinecap="round" />
            </svg>
            {t('app.title')}
          </h1>
          <p className="tagline">{t('app.tagline')}</p>
        </div>
        <LanguageSwitcher />
      </header>

      <nav className="tab-nav">
        <button
          type="button"
          className={tab === 'plan' ? 'tab-active' : ''}
          onClick={() => setTab('plan')}
        >
          {t('nav.plan')}
        </button>
        <button
          type="button"
          className={tab === 'history' ? 'tab-active' : ''}
          onClick={() => setTab('history')}
        >
          {t('nav.history')}
        </button>
        <button
          type="button"
          className={tab === 'settings' ? 'tab-active' : ''}
          onClick={() => setTab('settings')}
        >
          {t('nav.settings')}
        </button>
      </nav>

      <main className="app-main">
        {tab === 'plan' && (
          <>
            {!settings.apiKey && <OnboardingCard onUseGemini={handleUseGemini} />}
            <TripForm onSubmit={handleGenerate} isGenerating={isGenerating} />
            {isGenerating && <LoadingSkeleton retryStatus={retryStatus} />}
            {error && <p className="error-banner">{error}</p>}
            {result && (
              <ErrorBoundary key={result.id} fallbackMessage={t('errors.renderFailed')}>
                <ItineraryView
                  itinerary={result.itinerary}
                  input={result.input}
                  onTweak={handleTweak}
                  onAutoTrimBudget={handleAutoTrimBudget}
                  isTweaking={isTweaking}
                  tweakRetryStatus={tweakRetryStatus}
                  tweakError={tweakError}
                  tweakLog={tweakLog}
                />
              </ErrorBoundary>
            )}
          </>
        )}
        {tab === 'history' && <HistoryPanel onView={handleViewHistory} onRename={renameTrip} />}
        {tab === 'settings' && <SettingsPanel />}
      </main>

      <footer className="app-footer">
        <span>
          © {COPYRIGHT_YEAR}{' '}
          <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer">
            {AUTHOR}
          </a>
        </span>
        <span>
          {t('footer.license')}{' '}
          <a href={LICENSE_URL} target="_blank" rel="noopener noreferrer">
            PolyForm Noncommercial 1.0.0
          </a>
        </span>
      </footer>
    </div>
  )
}

export default App
