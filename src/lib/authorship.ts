// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 qimeimeiqi

// Single source of truth for Wanderly's authorship and license notice. Used by the in-app
// footer and by vite.config.ts, which stamps the same notice as a preserved banner comment at
// the top of every built JavaScript file (including the offline Gumroad package).

export const AUTHOR = 'qimeimeiqi'
export const COPYRIGHT_YEAR = 2026
export const LICENSE_ID = 'PolyForm-Noncommercial-1.0.0'
export const LICENSE_URL = 'https://polyformproject.org/licenses/noncommercial/1.0.0'
export const SOURCE_URL = 'https://github.com/qimeimeiqi-hash/tripplanner'

export const COPYRIGHT_NOTICE = `Copyright (c) ${COPYRIGHT_YEAR} ${AUTHOR} (${SOURCE_URL})`

/** Banner comment added after minification (rolldown `postBanner`) to every built JS file. */
export const BUILD_BANNER = `/*! Wanderly | ${COPYRIGHT_NOTICE} | License: ${LICENSE_ID} (${LICENSE_URL}) | Commercial use requires the author's written permission. */`
