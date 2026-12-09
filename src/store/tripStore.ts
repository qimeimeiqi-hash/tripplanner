// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 qimeimeiqi

import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Itinerary, TripRecord } from '../types/itinerary'

const MAX_HISTORY_ENTRIES = 50

interface TripState {
  history: TripRecord[]
  addTrip: (trip: TripRecord) => void
  removeTrip: (id: string) => void
  clearHistory: () => void
  renameTrip: (id: string, name: string) => void
  updateTripItinerary: (id: string, itinerary: Itinerary) => void
  /**
   * Merges trips from a backup file into history. A trip whose id already exists locally is
   * skipped (the local copy wins), the result is re-sorted newest first and capped like
   * `addTrip`. Returns how many trips were actually added.
   */
  importTrips: (trips: TripRecord[]) => number
}

export const useTripStore = create<TripState>()(
  persist(
    (set, get) => ({
      history: [],
      addTrip: (trip) =>
        set((state) => ({ history: [trip, ...state.history].slice(0, MAX_HISTORY_ENTRIES) })),
      removeTrip: (id) =>
        set((state) => ({ history: state.history.filter((t) => t.id !== id) })),
      clearHistory: () => set({ history: [] }),
      renameTrip: (id, name) =>
        set((state) => ({
          history: state.history.map((t) =>
            t.id === id ? { ...t, name: name.trim() === '' ? undefined : name.trim() } : t,
          ),
        })),
      updateTripItinerary: (id, itinerary) =>
        set((state) => ({
          history: state.history.map((t) => (t.id === id ? { ...t, itinerary } : t)),
        })),
      importTrips: (trips) => {
        const knownIds = new Set(get().history.map((t) => t.id))
        const newTrips: TripRecord[] = []
        for (const trip of trips) {
          if (knownIds.has(trip.id)) continue
          knownIds.add(trip.id)
          newTrips.push(trip)
        }
        if (newTrips.length === 0) return 0
        const merged = [...get().history, ...newTrips]
          .sort((a, b) => b.createdAt - a.createdAt)
          .slice(0, MAX_HISTORY_ENTRIES)
        set({ history: merged })
        return newTrips.length
      },
    }),
    { name: 'tripplanner-history' },
  ),
)
