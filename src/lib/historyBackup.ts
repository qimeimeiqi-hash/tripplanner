// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 qimeimeiqi

import type { TripRecord } from '../types/itinerary'

/**
 * History lives only in one browser's localStorage, so a backup file is how a user moves
 * their trips to another browser or computer. The format marker lets import reject unrelated
 * JSON files with a clear message instead of silently importing nothing.
 */
export const HISTORY_BACKUP_FORMAT = 'wanderly-history'
const HISTORY_BACKUP_VERSION = 1

export interface ParsedHistoryBackup {
  trips: TripRecord[]
  /** Entries in the file that were not valid trips and were left out. */
  skippedCount: number
}

export function createHistoryBackup(history: TripRecord[], exportedAt: number): string {
  return JSON.stringify(
    {
      format: HISTORY_BACKUP_FORMAT,
      version: HISTORY_BACKUP_VERSION,
      exportedAt,
      trips: history,
    },
    null,
    2,
  )
}

/**
 * Parses a backup file's text. Throws `BACKUP_NOT_JSON` or `BACKUP_UNRECOGNIZED_FORMAT` when
 * the file as a whole is unusable; otherwise keeps every structurally valid trip and counts the
 * rest as skipped, so one damaged entry doesn't block restoring all the others.
 */
export function parseHistoryBackup(text: string): ParsedHistoryBackup {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('BACKUP_NOT_JSON')
  }

  if (!isPlainObject(data) || data.format !== HISTORY_BACKUP_FORMAT || !Array.isArray(data.trips)) {
    throw new Error('BACKUP_UNRECOGNIZED_FORMAT')
  }

  const trips: TripRecord[] = []
  let skippedCount = 0
  for (const entry of data.trips) {
    const trip = toTripRecord(entry)
    if (trip) {
      trips.push(trip)
    } else {
      skippedCount++
    }
  }
  return { trips, skippedCount }
}

function toTripRecord(entry: unknown): TripRecord | null {
  if (!isPlainObject(entry)) return null
  const { id, createdAt, input, itinerary, name } = entry
  if (typeof id !== 'string' || id === '') return null
  if (typeof createdAt !== 'number') return null
  if (!isPlainObject(input) || typeof input.origin !== 'string' || typeof input.destination !== 'string') {
    return null
  }
  if (!isPlainObject(itinerary) || typeof itinerary.destination !== 'string') return null

  const trip = { ...entry } as unknown as TripRecord
  if (typeof name !== 'string') delete trip.name
  return trip
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
