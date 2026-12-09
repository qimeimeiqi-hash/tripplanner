// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 qimeimeiqi

import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { createHistoryBackup, parseHistoryBackup } from '../lib/historyBackup'
import { useTripStore } from '../store/tripStore'
import type { TripRecord } from '../types/itinerary'

interface HistoryPanelProps {
  onView: (trip: TripRecord) => void
  onRename: (id: string, name: string) => void
}

function backupFileName(now: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `wanderly-backup-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`
}

export default function HistoryPanel({ onView, onRename }: HistoryPanelProps) {
  const { t, i18n } = useTranslation()
  const history = useTripStore((s) => s.history)
  const removeTrip = useTripStore((s) => s.removeTrip)
  const clearHistory = useTripStore((s) => s.clearHistory)
  const importTrips = useTripStore((s) => s.importTrips)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editValue, setEditValue] = useState('')
  const [isConfirmingClear, setIsConfirmingClear] = useState(false)
  const [importMessage, setImportMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  function startEditing(trip: TripRecord) {
    setEditingId(trip.id)
    setEditValue(trip.name ?? `${trip.input.origin} → ${trip.input.destination}`)
  }

  function confirmEditing(e: React.FormEvent) {
    e.preventDefault()
    if (editingId) onRename(editingId, editValue)
    setEditingId(null)
  }

  function handleExport() {
    const now = new Date()
    const blob = new Blob([createHistoryBackup(history, now.getTime())], {
      type: 'application/json',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = backupFileName(now)
    link.click()
    URL.revokeObjectURL(url)
  }

  async function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    // Reset so choosing the same file again still fires onChange.
    e.target.value = ''
    if (!file) return
    try {
      const { trips, skippedCount } = parseHistoryBackup(await file.text())
      const added = importTrips(trips)
      setImportMessage({
        ok: true,
        text: t('history.importResult', {
          added,
          duplicates: trips.length - added,
          skipped: skippedCount,
        }),
      })
    } catch (err) {
      const isNotJson = err instanceof Error && err.message === 'BACKUP_NOT_JSON'
      setImportMessage({
        ok: false,
        text: t(isNotJson ? 'history.importNotJson' : 'history.importUnrecognized'),
      })
    }
  }

  function handleConfirmClear() {
    clearHistory()
    setIsConfirmingClear(false)
  }

  return (
    <div className="history-panel">
      <div className="history-header">
        <button
          type="button"
          className="secondary-btn"
          onClick={handleExport}
          disabled={history.length === 0}
        >
          {t('history.exportBackup')}
        </button>
        <button type="button" className="secondary-btn" onClick={() => fileInputRef.current?.click()}>
          {t('history.importBackup')}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={handleImportFile}
        />
        {history.length > 0 && !isConfirmingClear && (
          <button type="button" className="secondary-btn" onClick={() => setIsConfirmingClear(true)}>
            {t('history.clearAll')}
          </button>
        )}
      </div>
      <p className="hint">{t('history.backupHint')}</p>

      {isConfirmingClear && (
        <div className="clear-confirm" role="alertdialog">
          <p>{t('history.clearConfirm', { count: history.length })}</p>
          <button type="button" className="danger-btn" onClick={handleConfirmClear}>
            {t('history.clearConfirmYes')}
          </button>
          <button type="button" className="secondary-btn" onClick={() => setIsConfirmingClear(false)}>
            {t('history.cancel')}
          </button>
        </div>
      )}

      {importMessage && (
        <p className={importMessage.ok ? 'connection-test-ok' : 'error-banner'} role="status">
          {importMessage.text}
        </p>
      )}

      {history.length === 0 ? (
        <p className="empty-state">{t('history.empty')}</p>
      ) : (
        <ul className="history-list">
          {history.map((trip) => (
            <li key={trip.id} className="history-item">
              <div className="history-item-main">
                {editingId === trip.id ? (
                  <form className="history-rename-form" onSubmit={confirmEditing}>
                    <input
                      value={editValue}
                      onChange={(e) => setEditValue(e.target.value)}
                      autoFocus
                    />
                    <button type="submit" className="secondary-btn">
                      {t('history.save')}
                    </button>
                    <button type="button" className="secondary-btn" onClick={() => setEditingId(null)}>
                      {t('history.cancel')}
                    </button>
                  </form>
                ) : (
                  <strong>{trip.name ?? `${trip.input.origin} → ${trip.input.destination}`}</strong>
                )}
                <p className="history-meta">
                  {t('history.createdAt')}: {new Date(trip.createdAt).toLocaleString(i18n.language)}
                </p>
              </div>
              <div className="history-item-actions">
                <button type="button" className="secondary-btn" onClick={() => onView(trip)}>
                  {t('history.view')}
                </button>
                <button type="button" className="secondary-btn" onClick={() => startEditing(trip)}>
                  {t('history.rename')}
                </button>
                <button type="button" className="secondary-btn" onClick={() => removeTrip(trip.id)}>
                  {t('history.delete')}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
