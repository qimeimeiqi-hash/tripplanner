// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 qimeimeiqi

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { testAiConnection } from '../lib/aiClient'
import { describeAiError } from '../lib/describeAiError'
import { PROVIDER_PRESETS, useSettingsStore } from '../store/settingsStore'

export default function SettingsPanel() {
  const { t } = useTranslation()
  const providerId = useSettingsStore((s) => s.providerId)
  const baseUrl = useSettingsStore((s) => s.baseUrl)
  const apiKey = useSettingsStore((s) => s.apiKey)
  const model = useSettingsStore((s) => s.model)
  const setProvider = useSettingsStore((s) => s.setProvider)
  const setBaseUrl = useSettingsStore((s) => s.setBaseUrl)
  const setApiKey = useSettingsStore((s) => s.setApiKey)
  const setModel = useSettingsStore((s) => s.setModel)
  const flavor = useSettingsStore((s) => s.flavor)
  const [isTesting, setIsTesting] = useState(false)
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null)

  async function handleTestConnection() {
    setIsTesting(true)
    setTestResult(null)
    try {
      await testAiConnection({ baseUrl, apiKey, model, flavor })
      setTestResult({ ok: true, message: t('settings.testSuccess') })
    } catch (err) {
      setTestResult({ ok: false, message: describeAiError(err, t) })
    } finally {
      setIsTesting(false)
    }
  }

  return (
    <div className="settings-panel">
      <label className="field">
        <span>{t('settings.provider')}</span>
        <select value={providerId} onChange={(e) => setProvider(e.target.value)}>
          {PROVIDER_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </label>

      <label className="field">
        <span>{t('settings.baseUrl')}</span>
        <input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} />
      </label>

      <label className="field">
        <span>{t('settings.model')}</span>
        <input value={model} onChange={(e) => setModel(e.target.value)} />
      </label>

      <label className="field">
        <span>{t('settings.apiKey')}</span>
        <input
          type="password"
          autoComplete="off"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
        />
      </label>
      <p className="hint">{t('settings.apiKeyHint')}</p>

      <div className="connection-test">
        <button
          type="button"
          className="secondary-btn"
          onClick={handleTestConnection}
          disabled={isTesting}
        >
          {isTesting ? t('settings.testing') : t('settings.testConnection')}
        </button>
        {testResult && (
          <p
            className={testResult.ok ? 'connection-test-ok' : 'error-banner'}
            role="status"
          >
            {testResult.message}
          </p>
        )}
      </div>
    </div>
  )
}
