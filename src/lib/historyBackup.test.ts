// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 qimeimeiqi

import { describe, expect, it } from 'vitest'
import type { TripRecord } from '../types/itinerary'
import { HISTORY_BACKUP_FORMAT, createHistoryBackup, parseHistoryBackup } from './historyBackup'

function makeTrip(id: string, createdAt: number, name?: string): TripRecord {
  return {
    id,
    createdAt,
    name,
    input: {
      origin: 'Tokyo',
      destination: 'Paris',
      budget: 300000,
      currency: 'JPY',
      days: 4,
      transportMode: 'flight',
      preferences: ['food'],
      travelerCount: 2,
      accessibilityNeeds: [],
    },
    itinerary: {
      destination: 'Paris',
      summary: 'Four days in Paris',
      highlights: [],
      route: [],
      transportPlan: [{ from: 'Tokyo', to: 'Paris', mode: 'flight' }],
      dailyPlans: [],
      budgetBreakdown: [{ category: 'Hotel', amount: 120000 }],
      mustEatFood: [{ name: 'Croissant', description: 'Flaky' }],
      pitfallWarnings: ['Watch for pickpockets'],
      equipment: [],
    },
  }
}

function backupWithTrips(trips: unknown): string {
  return JSON.stringify({ format: HISTORY_BACKUP_FORMAT, version: 1, exportedAt: 0, trips })
}

describe('createHistoryBackup', () => {
  it('writes the format marker, version, export time, and every trip verbatim', () => {
    const trips = [makeTrip('a', 1000, 'Spring trip'), makeTrip('b', 2000)]

    const parsed = JSON.parse(createHistoryBackup(trips, 1_700_000_000_000))

    expect(parsed.format).toBe('wanderly-history')
    expect(parsed.version).toBe(1)
    expect(parsed.exportedAt).toBe(1_700_000_000_000)
    expect(parsed.trips).toEqual(JSON.parse(JSON.stringify(trips)))
  })

  it('writes an empty trips array for an empty history', () => {
    expect(JSON.parse(createHistoryBackup([], 5)).trips).toEqual([])
  })
})

describe('parseHistoryBackup', () => {
  it('round-trips a backup created by createHistoryBackup without losing any field', () => {
    const trips = [makeTrip('a', 1000, 'Spring trip'), makeTrip('b', 2000)]

    const result = parseHistoryBackup(createHistoryBackup(trips, 0))

    expect(result.skippedCount).toBe(0)
    expect(result.trips).toEqual(JSON.parse(JSON.stringify(trips)))
  })

  it('throws BACKUP_NOT_JSON for text that is not JSON at all', () => {
    expect(() => parseHistoryBackup('this is not json')).toThrow('BACKUP_NOT_JSON')
  })

  it('throws BACKUP_NOT_JSON for an empty file', () => {
    expect(() => parseHistoryBackup('')).toThrow('BACKUP_NOT_JSON')
  })

  it('throws BACKUP_UNRECOGNIZED_FORMAT for valid JSON from some other app', () => {
    expect(() => parseHistoryBackup(JSON.stringify({ settings: { theme: 'dark' } }))).toThrow(
      'BACKUP_UNRECOGNIZED_FORMAT',
    )
  })

  it('throws BACKUP_UNRECOGNIZED_FORMAT when trips is an array but the format marker is wrong', () => {
    const text = JSON.stringify({ format: 'some-other-app', version: 1, trips: [makeTrip('a', 1)] })
    expect(() => parseHistoryBackup(text)).toThrow('BACKUP_UNRECOGNIZED_FORMAT')
  })

  it('throws BACKUP_UNRECOGNIZED_FORMAT when the marker is right but trips is not an array', () => {
    expect(() => parseHistoryBackup(backupWithTrips({ a: 1 }))).toThrow(
      'BACKUP_UNRECOGNIZED_FORMAT',
    )
  })

  it('throws BACKUP_UNRECOGNIZED_FORMAT for a top-level JSON array or null', () => {
    expect(() => parseHistoryBackup('[]')).toThrow('BACKUP_UNRECOGNIZED_FORMAT')
    expect(() => parseHistoryBackup('null')).toThrow('BACKUP_UNRECOGNIZED_FORMAT')
  })

  it('skips individual malformed trips and counts them, keeping the valid ones', () => {
    const valid = makeTrip('good', 1000)
    const missingId = { ...makeTrip('x', 1000), id: '' }
    const badCreatedAt = { ...makeTrip('y', 1000), createdAt: 'yesterday' }
    const missingDestination = { ...makeTrip('z', 1000), input: { origin: 'Tokyo' } }
    const missingItinerary = { ...makeTrip('w', 1000), itinerary: null }

    const result = parseHistoryBackup(
      backupWithTrips([valid, missingId, badCreatedAt, missingDestination, missingItinerary, 42]),
    )

    expect(result.trips.map((t) => t.id)).toEqual(['good'])
    expect(result.skippedCount).toBe(5)
  })

  it('skips a trip whose createdAt is null rather than a timestamp', () => {
    const result = parseHistoryBackup(backupWithTrips([{ ...makeTrip('a', 1000), createdAt: null }]))

    expect(result.trips).toEqual([])
    expect(result.skippedCount).toBe(1)
  })

  it('drops a non-string name instead of rejecting the whole trip', () => {
    const result = parseHistoryBackup(backupWithTrips([{ ...makeTrip('a', 1000), name: 123 }]))

    expect(result.trips).toHaveLength(1)
    expect(result.trips[0].name).toBeUndefined()
  })

  it('accepts a backup with zero trips', () => {
    expect(parseHistoryBackup(backupWithTrips([]))).toEqual({ trips: [], skippedCount: 0 })
  })
})
