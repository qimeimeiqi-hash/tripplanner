// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 qimeimeiqi

import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import { BUILD_BANNER } from './src/lib/authorship.ts'

// `vite build --mode offline` produces the downloadable package distributed on
// Gumroad: a folder whose index.html works when opened straight from disk
// (file://), with no local server. Browsers refuse to load
// <script type="module"> from file://, so this mode bundles everything into a
// single classic IIFE script (no code-split chunks — dynamic imports of the
// map / PDF libraries are inlined) and rewrites the script tag to a plain
// deferred script. Asset paths are relative ('./') so the folder can live
// anywhere on the user's disk.
const OFFLINE_MODE = 'offline'

function classicScriptTagPlugin(): Plugin {
  return {
    name: 'wanderly-classic-script-tag',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: (html) =>
        html.replace(/<script type="module" crossorigin src=/g, '<script defer src='),
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const isOfflineBuild = mode === OFFLINE_MODE

  if (isOfflineBuild) {
    return {
      base: './',
      plugins: [react(), classicScriptTagPlugin()],
      build: {
        outDir: 'dist-offline',
        modulePreload: false,
        rolldownOptions: {
          output: { format: 'iife', codeSplitting: false, postBanner: BUILD_BANNER },
        },
      },
    }
  }

  return {
    // GitHub Pages serves this as a project site under /tripplanner/, but
    // Vercel serves it at the domain root. Vercel sets process.env.VERCEL
    // automatically during its builds, so use that to pick the right base path
    // without needing separate build configs per host.
    base: process.env.VERCEL ? '/' : '/tripplanner/',
    plugins: [react()],
    build: {
      rolldownOptions: {
        output: { postBanner: BUILD_BANNER },
      },
    },
    test: {
      environment: 'jsdom',
    },
  }
})
