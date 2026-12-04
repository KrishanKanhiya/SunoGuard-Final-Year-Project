import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiFetch, normalizeApiErrorMessage } from '@/services/api/client';
import { useAppStore } from '@/stores/useAppStore';

describe('API Error Normalization & Client Security', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    useAppStore.setState({
      apiBaseUrl: '/api',
      sessionExpired: false,
      demoMode: false,
    });
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('maps HTTP statuses and typed audio errors to friendly messages without raw JSON or traces', () => {
    expect(normalizeApiErrorMessage(0, 'Failed to fetch')).toContain('Unable to reach');
    expect(normalizeApiErrorMessage(0, 'Request timed out')).toContain('timed out');
    expect(normalizeApiErrorMessage(0, 'cancelled')).toContain('cancelled');
    expect(normalizeApiErrorMessage(401, 'Missing X-API-Key')).toContain('HTTP 401');
    expect(normalizeApiErrorMessage(403, 'Invalid API key')).toContain('HTTP 403');
    expect(normalizeApiErrorMessage(404, 'valve not found')).toContain('not supported yet');
    expect(normalizeApiErrorMessage(413, 'too big')).toContain('15 MB');
    expect(normalizeApiErrorMessage(415, 'bad type')).toContain('.wav');
    expect(normalizeApiErrorMessage(422, 'corrupt', 'CorruptAudioError')).toContain('Corrupt');
    expect(normalizeApiErrorMessage(422, 'silent', 'SilentAudioError')).toContain('Silent');
    expect(normalizeApiErrorMessage(422, 'short', 'TooShortAudioError')).toContain('0.5 seconds');
    expect(normalizeApiErrorMessage(429, 'slow down')).toContain('Rate limit');
    expect(normalizeApiErrorMessage(500, 'Traceback (most recent call last)...')).toBe(
      'The analysis server encountered an internal error. Please retry shortly.'
    );
    expect(normalizeApiErrorMessage(502, '{"raw": "json"}')).not.toContain('{');
  });

  it('sends X-Request-ID and never attaches X-API-Key in browser fetch headers', async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      expect(headers.get('X-Request-ID')).toBeTruthy();
      expect(headers.get('X-API-Key')).toBeNull();
      return new Response(JSON.stringify({ status: 'ok', app_version: '1.0.0' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const data = await apiFetch<{ status: string }>('/v1/health');
    expect(data.status).toBe('ok');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('retries GET on 503 transient failure and does not retry POST mutations', async () => {
    let calls = 0;
    const fetchMock = vi.fn(async () => {
      calls += 1;
      if (calls < 3) {
        return new Response(JSON.stringify({ detail: 'Unavailable' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ status: 'ok', app_version: '1.0.0' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const ok = await apiFetch<{ status: string }>('/v1/health');
    expect(ok.status).toBe('ok');
    expect(fetchMock).toHaveBeenCalledTimes(3);

    fetchMock.mockClear();
    calls = 0;
    await expect(
      apiFetch('/v1/machines', {
        method: 'POST',
        body: JSON.stringify({ name: 'Test' }),
      })
    ).rejects.toBeInstanceOf(ApiError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('marks sessionExpired on 401 unless skipUnauthorizedHook is set', async () => {
    globalThis.fetch = vi.fn(async () => {
      return new Response(JSON.stringify({ detail: 'Missing key' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as unknown as typeof fetch;

    await expect(apiFetch('/v1/machines')).rejects.toThrow('HTTP 401');
    expect(useAppStore.getState().sessionExpired).toBe(true);
  });
});
