"""API key auth, rate limiting, request-ID middleware, and safe WAV upload handling."""

from __future__ import annotations

import hashlib
import hmac
import time
import uuid
from collections import defaultdict, deque
from pathlib import Path

from fastapi import Header, HTTPException, Request, UploadFile, status

from sunoguard_api.config import APISettings

ALLOWED_AUDIO_EXTENSIONS = {".wav", ".wave"}
ALLOWED_CONTENT_TYPES = {
    "audio/wav",
    "audio/x-wav",
    "audio/wave",
    "audio/vnd.wave",
    "application/octet-stream",
    "",
}


def verify_api_key(
    settings: APISettings,
    x_api_key: str | None = Header(default=None, alias="X-API-Key"),
) -> str:
    """Validate X-API-Key against configured keys using constant-time comparison."""
    if x_api_key is None or not x_api_key:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing X-API-Key header.",
        )
    for expected in settings.api_keys:
        if hmac.compare_digest(x_api_key.encode("utf-8"), expected.encode("utf-8")):
            return x_api_key
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Invalid API key.",
    )


class SlidingWindowRateLimiter:
    """In-memory per-client sliding-window request rate limiter."""

    def __init__(self, max_requests: int, window_seconds: int) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def check(self, key: str) -> None:
        now = time.monotonic()
        cutoff = now - float(self.window_seconds)
        bucket = self._hits[key]
        while bucket and bucket[0] < cutoff:
            bucket.popleft()
        if len(bucket) >= self.max_requests:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Rate limit exceeded; retry shortly.",
            )
        bucket.append(now)


def client_identifier(request: Request, api_key: str) -> str:
    """Identify caller without logging raw API keys."""
    key_digest = hashlib.sha256(api_key.encode("utf-8")).hexdigest()[:12]
    host = request.client.host if request.client else "unknown"
    return f"{host}:{key_digest}"


async def save_validated_wav_upload(
    file: UploadFile,
    upload_dir: Path,
    max_bytes: int,
) -> tuple[Path, str]:
    """Stream upload to a sandboxed random WAV path while enforcing content-type & size."""
    content_type = (file.content_type or "").lower().split(";")[0].strip()
    if content_type not in ALLOWED_CONTENT_TYPES:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail=f"Unsupported content type '{content_type}'. Upload a WAV file.",
        )

    filename = Path(file.filename or "upload.wav").name
    ext = Path(filename).suffix.lower()
    if ext and ext not in ALLOWED_AUDIO_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail=f"Unsupported file extension '{ext}'. Expected .wav.",
        )

    upload_dir.mkdir(parents=True, exist_ok=True)
    safe_name = f"{uuid.uuid4().hex}.wav"
    dest = (upload_dir / safe_name).resolve()
    if not dest.is_relative_to(upload_dir.resolve()):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid upload destination path.",
        )

    hasher = hashlib.sha256()
    total_bytes = 0
    try:
        with dest.open("wb") as out:
            while True:
                chunk = await file.read(65536)
                if not chunk:
                    break
                total_bytes += len(chunk)
                if total_bytes > max_bytes:
                    raise HTTPException(
                        status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                        detail=f"Upload exceeds maximum size of {max_bytes} bytes.",
                    )
                hasher.update(chunk)
                out.write(chunk)
    except Exception:
        if dest.exists():
            dest.unlink(missing_ok=True)
        raise

    if total_bytes == 0:
        dest.unlink(missing_ok=True)
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Uploaded WAV file is empty.",
        )

    return dest, hasher.hexdigest()
