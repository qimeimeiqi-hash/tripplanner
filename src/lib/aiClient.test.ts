// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 qimeimeiqi

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AiCallError, callAi, testAiConnection } from './aiClient'

function jsonResponse(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: () => Promise.resolve(JSON.stringify(body)),
    json: () => Promise.resolve(body),
  } as Response
}

const baseParams = {
  baseUrl: 'https://api.example.com/v1',
  apiKey: 'sk-test-key',
  model: 'test-model',
  systemPrompt: 'system',
  userPrompt: 'user',
} as const

describe('callAi', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('throws MISSING_API_KEY without making any network request when apiKey is empty', async () => {
    await expect(
      callAi({ ...baseParams, apiKey: '', flavor: 'openai-compatible' }),
    ).rejects.toThrow('MISSING_API_KEY')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('sends an OpenAI-compatible chat completions request and returns the message content', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      jsonResponse(200, { choices: [{ message: { content: 'Bonjour!' } }] }),
    )

    const result = await callAi({ ...baseParams, flavor: 'openai-compatible' })

    expect(result).toBe('Bonjour!')
    expect(fetch).toHaveBeenCalledTimes(1)
    const [url, init] = vi.mocked(fetch).mock.calls[0]
    expect(url).toBe('https://api.example.com/v1/chat/completions')
    expect(init?.headers).toMatchObject({ Authorization: 'Bearer sk-test-key' })
    const body = JSON.parse(init?.body as string)
    expect(body.model).toBe('test-model')
    expect(body.messages).toEqual([
      { role: 'system', content: 'system' },
      { role: 'user', content: 'user' },
    ])
  })

  it('sends an Anthropic-flavored request with the browser-access header and parses content[0].text', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse(200, { content: [{ text: 'Bonjour!' }] }))

    const result = await callAi({ ...baseParams, flavor: 'anthropic' })

    expect(result).toBe('Bonjour!')
    const [url, init] = vi.mocked(fetch).mock.calls[0]
    expect(url).toBe('https://api.example.com/v1/messages')
    expect(init?.headers).toMatchObject({
      'x-api-key': 'sk-test-key',
      'anthropic-dangerous-direct-browser-access': 'true',
    })
  })

  it('throws EMPTY_RESPONSE when the OpenAI-compatible response has no message content', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse(200, { choices: [{ message: {} }] }))

    await expect(callAi({ ...baseParams, flavor: 'openai-compatible' })).rejects.toThrow(
      'EMPTY_RESPONSE',
    )
  })

  it('fails immediately on a non-transient HTTP error (401) without retrying', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse(401, { error: 'invalid key' }))

    const promise = callAi({ ...baseParams, flavor: 'openai-compatible' })
    await expect(promise).rejects.toThrow(/^HTTP_401:/)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('retries a transient 503 with exponential backoff and succeeds once the server recovers', async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(jsonResponse(503, { error: 'overloaded' }))
      .mockResolvedValueOnce(jsonResponse(503, { error: 'overloaded' }))
      .mockResolvedValueOnce(jsonResponse(200, { choices: [{ message: { content: 'done' } }] }))

    const onRetry = vi.fn()
    const promise = callAi({ ...baseParams, flavor: 'openai-compatible', onRetry })

    // Let the first attempt run, then fast-forward through both backoff delays.
    await vi.advanceTimersByTimeAsync(3000)
    await vi.advanceTimersByTimeAsync(6000)

    await expect(promise).resolves.toBe('done')
    expect(fetch).toHaveBeenCalledTimes(3)
    expect(onRetry).toHaveBeenNthCalledWith(1, 1, 5, 3000)
    expect(onRetry).toHaveBeenNthCalledWith(2, 2, 5, 6000)
  })

  it('waits the full backoff delay before retrying, not a millisecond less', async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(jsonResponse(503, { error: 'overloaded' }))
      .mockResolvedValueOnce(jsonResponse(200, { choices: [{ message: { content: 'done' } }] }))

    const promise = callAi({ ...baseParams, flavor: 'openai-compatible' })

    await vi.advanceTimersByTimeAsync(2999)
    expect(fetch).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(1)
    await expect(promise).resolves.toBe('done')
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('gives up after 5 attempts on persistent 503s, doubling the delay each time (3s, 6s, 12s, 24s)', async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse(503, { error: 'overloaded' }))

    const onRetry = vi.fn()
    const promise = callAi({ ...baseParams, flavor: 'openai-compatible', onRetry })
    // Swallow the eventual rejection so it doesn't register as an unhandled rejection
    // while we advance fake timers past all the retry delays below.
    promise.catch(() => {})

    await vi.advanceTimersByTimeAsync(3000)
    await vi.advanceTimersByTimeAsync(6000)
    await vi.advanceTimersByTimeAsync(12000)
    await vi.advanceTimersByTimeAsync(24000)

    await expect(promise).rejects.toThrow(/^HTTP_503:/)
    expect(fetch).toHaveBeenCalledTimes(5)
    expect(onRetry.mock.calls).toEqual([
      [1, 5, 3000],
      [2, 5, 6000],
      [3, 5, 12000],
      [4, 5, 24000],
    ])
  })

  it('does not retry AiCallError instances that carry no HTTP status (e.g. EMPTY_RESPONSE)', async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse(200, { choices: [{ message: {} }] }))

    await expect(callAi({ ...baseParams, flavor: 'openai-compatible' })).rejects.toBeInstanceOf(
      AiCallError,
    )
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})

describe('testAiConnection', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  const connectionParams = {
    baseUrl: 'https://api.example.com/v1/',
    apiKey: 'sk-test-key',
    model: 'test-model',
  } as const

  it('resolves when the provider answers with any non-empty reply', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      jsonResponse(200, { choices: [{ message: { content: 'OK' } }] }),
    )

    await expect(
      testAiConnection({ ...connectionParams, flavor: 'openai-compatible' }),
    ).resolves.toBeUndefined()
    const [url, init] = vi.mocked(fetch).mock.calls[0]
    // The trailing slash in baseUrl must not produce a double slash.
    expect(url).toBe('https://api.example.com/v1/chat/completions')
    expect(JSON.parse(init?.body as string).model).toBe('test-model')
  })

  it('uses the Anthropic wire format when the flavor is anthropic', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse(200, { content: [{ text: 'OK' }] }))

    await testAiConnection({ ...connectionParams, flavor: 'anthropic' })

    const [url, init] = vi.mocked(fetch).mock.calls[0]
    expect(url).toBe('https://api.example.com/v1/messages')
    expect(init?.headers).toMatchObject({ 'x-api-key': 'sk-test-key' })
  })

  it('throws MISSING_API_KEY without any network request when apiKey is empty', async () => {
    await expect(
      testAiConnection({ ...connectionParams, apiKey: '', flavor: 'openai-compatible' }),
    ).rejects.toThrow('MISSING_API_KEY')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('surfaces a 401 as an HTTP_401 AiCallError', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse(401, { error: 'invalid key' }))

    await expect(
      testAiConnection({ ...connectionParams, flavor: 'openai-compatible' }),
    ).rejects.toThrow(/^HTTP_401:/)
  })

  it('does not retry a transient 503 — a connection test reports the first result immediately', async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse(503, { error: 'overloaded' }))

    await expect(
      testAiConnection({ ...connectionParams, flavor: 'openai-compatible' }),
    ).rejects.toThrow(/^HTTP_503:/)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('lets a network-level failure (fetch rejecting with TypeError) propagate unchanged', async () => {
    vi.mocked(fetch).mockRejectedValueOnce(new TypeError('Failed to fetch'))

    await expect(
      testAiConnection({ ...connectionParams, flavor: 'openai-compatible' }),
    ).rejects.toBeInstanceOf(TypeError)
  })
})
