import { useAppStore } from '@/stores/useAppStore';

const DEFAULT_TIMEOUT_MS = 15_000;
const UPLOAD_TIMEOUT_MS = 120_000;
const MAX_GET_RETRIES = 2;
const RETRY_BASE_DELAY_MS = 250;

export class ApiError extends Error {
  status: number;
  detail: string;
  errorType?: string;
  requestId?: string;

  constructor(status: number, detail: string, errorType?: string, requestId?: string) {
    super(detail);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
    this.errorType = errorType;
    this.requestId = requestId;
  }
}

export function createRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `req-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

/**
 * Strip raw JSON/stack-trace noise and map backend HTTP codes & error types
 * into clear, human-readable industrial UI messages.
 */
export function normalizeApiErrorMessage(
  status: number,
  rawDetail?: string | null,
  errorType?: string
): string {
  const cleanDetail = (rawDetail || '').trim();
  const looksLikeRawTrace =
    cleanDetail.startsWith('{') ||
    cleanDetail.startsWith('[') ||
    cleanDetail.includes('Traceback (most recent call last)');

  if (status === 0) {
    if (cleanDetail.toLowerCase().includes('cancel') || cleanDetail.toLowerCase().includes('abort')) {
      return 'Upload cancelled by operator.';
    }
    if (cleanDetail.toLowerCase().includes('timed out') || cleanDetail.toLowerCase().includes('timeout')) {
      return 'Request timed out while waiting for the SunoGuard server. Please retry.';
    }
    return 'Unable to reach the SunoGuard monitoring server. Verify the backend and API proxy are running, then retry.';
  }

  if (status === 401) {
    return 'Authentication required (HTTP 401). Sign in or check your server proxy credentials.';
  }

  if (status === 403) {
    return 'Access denied (HTTP 403). The reverse proxy API key was rejected by the backend.';
  }

  if (status === 404) {
    if (!looksLikeRawTrace && cleanDetail) {
      if (cleanDetail.toLowerCase().includes('valve') || cleanDetail.toLowerCase().includes('pump')) {
        return 'This machine type is not supported yet in v1.0.0. Only fan and slider (id_00, id_02, id_04, id_06) are supported.';
      }
      return cleanDetail;
    }
    return 'Requested machine, analysis report, or model scope was not found.';
  }

  if (status === 413) {
    return 'Audio file exceeds the 15 MB upload size limit. Please upload a shorter clip.';
  }

  if (status === 415) {
    return 'Unsupported media format. Please upload a valid 16-bit PCM .wav recording.';
  }

  if (status === 422) {
    if (errorType === 'CorruptAudioError') {
      return 'Corrupt or unreadable WAV recording. Please re-export as standard PCM WAV and retry.';
    }
    if (errorType === 'SilentAudioError') {
      return 'Silent recording detected (audio energy is too low). Check microphone gain/placement and retry.';
    }
    if (errorType === 'TooShortAudioError') {
      return 'Recording is too short. Upload or capture at least 0.5 seconds of machine audio.';
    }
    if (!looksLikeRawTrace && cleanDetail) {
      return cleanDetail;
    }
    return 'The uploaded recording or form payload failed acoustic validation.';
  }

  if (status === 429) {
    return 'Rate limit reached (too many requests). Wait a few seconds before retrying.';
  }

  if (status >= 500) {
    return 'The analysis server encountered an internal error. Please retry shortly.';
  }

  if (!looksLikeRawTrace && cleanDetail) {
    return cleanDetail;
  }
  return `Request failed with HTTP ${status}.`;
}

function resolveApiUrl(path: string): string {
  const { apiBaseUrl } = useAppStore.getState();
  const base = (apiBaseUrl || '/api').replace(/\/+$/, '');
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

function isRetryableGetFailure(status: number): boolean {
  return status === 0 || status === 502 || status === 503 || status === 504;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractBodyError(body: unknown, fallback: string): { detail: string; errorType?: string } {
  if (body && typeof body === 'object') {
    const rec = body as Record<string, unknown>;
    const rawDetail = rec.detail;
    let detail = fallback;
    if (typeof rawDetail === 'string' && rawDetail.trim()) {
      detail = rawDetail;
    } else if (Array.isArray(rawDetail) && rawDetail.length > 0) {
      const first = rawDetail[0] as Record<string, unknown> | undefined;
      if (first && typeof first.msg === 'string') {
        detail = first.msg;
      }
    }
    const errorType = typeof rec.error_type === 'string' ? rec.error_type : undefined;
    return { detail, errorType };
  }
  if (typeof body === 'string' && body.trim()) {
    return { detail: body };
  }
  return { detail: fallback };
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { timeoutMs?: number; skipUnauthorizedHook?: boolean } = {}
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const maxAttempts = method === 'GET' ? MAX_GET_RETRIES + 1 : 1;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const url = resolveApiUrl(path);

  let lastError: ApiError | null = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const requestId = createRequestId();
    const headers = new Headers(options.headers);
    headers.set('X-Request-ID', requestId);
    if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const ctrl = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      ctrl.abort();
    }, timeoutMs);

    const externalAbort = () => ctrl.abort();
    if (options.signal) {
      if (options.signal.aborted) {
        clearTimeout(timer);
        throw new ApiError(0, normalizeApiErrorMessage(0, 'aborted'), undefined, requestId);
      }
      options.signal.addEventListener('abort', externalAbort, { once: true });
    }

    let resp: Response;
    try {
      resp = await fetch(url, {
        ...options,
        headers,
        signal: ctrl.signal,
      });
    } catch (err) {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', externalAbort);
      const rawMsg = timedOut
        ? 'Request timed out'
        : err instanceof Error
          ? err.message
          : 'Network error';
      const friendly = normalizeApiErrorMessage(0, rawMsg);
      const apiErr = new ApiError(0, friendly, undefined, requestId);
      if (attempt < maxAttempts && !options.signal?.aborted) {
        lastError = apiErr;
        await sleep(RETRY_BASE_DELAY_MS * attempt);
        continue;
      }
      throw apiErr;
    }

    clearTimeout(timer);
    options.signal?.removeEventListener('abort', externalAbort);

    if (resp.status === 204) {
      return undefined as T;
    }

    const respReqId = resp.headers.get('X-Request-ID') || requestId;
    const contentType = resp.headers.get('content-type') || '';
    const isJson = contentType.includes('application/json');
    const body = isJson ? await resp.json().catch(() => null) : await resp.text().catch(() => '');

    if (!resp.ok) {
      const { detail, errorType } = extractBodyError(body, `HTTP ${resp.status} ${resp.statusText}`);
      const friendly = normalizeApiErrorMessage(resp.status, detail, errorType);
      const apiErr = new ApiError(resp.status, friendly, errorType, respReqId);
      if (resp.status === 401 && !options.skipUnauthorizedHook) {
        useAppStore.getState().setSessionExpired(true);
      }
      if (attempt < maxAttempts && isRetryableGetFailure(resp.status)) {
        lastError = apiErr;
        await sleep(RETRY_BASE_DELAY_MS * attempt);
        continue;
      }
      throw apiErr;
    }

    return body as T;
  }

  throw lastError ?? new ApiError(0, normalizeApiErrorMessage(0, 'Unknown request failure'));
}

export function uploadWithProgress<T>(
  path: string,
  formData: FormData,
  opts: {
    onProgress?: (pct: number) => void;
    signal?: AbortSignal;
    timeoutMs?: number;
  } = {}
): Promise<T> {
  const url = resolveApiUrl(path);
  const requestId = createRequestId();

  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.timeout = opts.timeoutMs ?? UPLOAD_TIMEOUT_MS;
    xhr.setRequestHeader('X-Request-ID', requestId);

    const abortHandler = () => {
      xhr.abort();
      reject(new ApiError(0, normalizeApiErrorMessage(0, 'cancelled'), undefined, requestId));
    };

    if (opts.signal) {
      if (opts.signal.aborted) {
        abortHandler();
        return;
      }
      opts.signal.addEventListener('abort', abortHandler, { once: true });
    }

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && opts.onProgress) {
        opts.onProgress(Math.min(100, Math.round((evt.loaded / evt.total) * 100)));
      }
    };

    xhr.ontimeout = () => {
      opts.signal?.removeEventListener('abort', abortHandler);
      reject(new ApiError(0, normalizeApiErrorMessage(0, 'timed out'), undefined, requestId));
    };

    xhr.onerror = () => {
      opts.signal?.removeEventListener('abort', abortHandler);
      reject(new ApiError(0, normalizeApiErrorMessage(0, 'Network error'), undefined, requestId));
    };

    xhr.onload = () => {
      opts.signal?.removeEventListener('abort', abortHandler);
      const respReqId = xhr.getResponseHeader('X-Request-ID') || requestId;
      let parsed: unknown = null;
      try {
        parsed = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        parsed = xhr.responseText;
      }

      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(parsed as T);
        return;
      }

      const { detail, errorType } = extractBodyError(parsed, `HTTP ${xhr.status}`);
      if (xhr.status === 401) {
        useAppStore.getState().setSessionExpired(true);
      }
      reject(
        new ApiError(
          xhr.status,
          normalizeApiErrorMessage(xhr.status, detail, errorType),
          errorType,
          respReqId
        )
      );
    };

    xhr.send(formData);
  });
}
