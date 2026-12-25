# SunoGuard AI — Security, Privacy & Auth Honesty

This document records the exact security model, privacy/retention controls, and verified audit findings for **SunoGuard AI (`v1.0.0`)**.

---

## 1. Authentication & Session Model (Honest Architecture)

- **What Login / Register Actually Does:**
  - The `/login` and `/register` screens in `frontend/src/pages/LoginPage.tsx` and `RegisterPage.tsx` manage a **local browser operator session** (operator name/email stored in client state via `useAppStore`) for audit attribution (e.g., `acknowledged_by` on maintenance alerts).
  - They do **not** implement per-user passwords, JWTs, or user database accounts in `v1.0.0`.
- **How API Authentication Works:**
  - All `/v1/*` backend routes require a valid `X-API-Key` header verified with constant-time comparison (`hmac.compare_digest` in `backend/sunoguard_api/security.py`).
  - The browser **never** receives or stores the API key (`0` secret matches in `frontend/dist/`). Instead, the `/api/*` reverse proxy (Vite dev server or Docker Nginx) injects `X-API-Key` server-side.
- **Minimal Upgrade Path (Future Multi-User Auth, not implemented in `v1.0.0`):**
  1. Add a `users` table (email, Argon2/bcrypt password hash, role) and `/v1/auth/login` issuing short-lived HTTP-only cookie JWTs.
  2. Replace `require_auth` in `backend/sunoguard_api/deps.py` with JWT validation + role checks (`operator` vs `admin`), keeping `X-API-Key` for machine-to-machine ingestion.

---

## 2. HTTPS & Microphone Recording on LAN / Smartphones

- Browsers restrict `navigator.mediaDevices.getUserMedia()` to **secure contexts** (`https://` or `http://localhost`).
- Accessing the UI over `http://<LAN-IP>:5173` from a smartphone will fail microphone capture unless served over HTTPS.
- For LAN / phone demos, use [frontend/nginx.tls.conf.example](frontend/nginx.tls.conf.example) with a self-signed certificate:
  ```bash
  openssl req -x509 -nodes -days 30 -newkey rsa:2048 \
    -keyout sunoguard.key -out sunoguard.crt -subj "/CN=sunoguard.local"
  ```

---

## 3. Data Storage, Privacy & Retention

- **Where Data Lives:**
  - **Uploaded WAVs:** `SUNOGUARD_UPLOAD_DIR` (default `backend/artifacts/api_uploads/` or `/data/uploads` in Docker), stored under random UUID filenames (`<uuid>.wav`), **not** original user filenames.
  - **Generated Plots (if enabled):** `SUNOGUARD_PLOTS_DIR` (default `backend/reports/api_predictions/`).
  - **Database Records:** `machines`, `recordings` (URI + SHA-256 hash, no audio BLOBs), `analyses`, `alerts`, and `calibration_*` tables in SQLite or PostgreSQL.
- **How to Delete Data:**
  - `DELETE /v1/machines/{id}` cascades and deletes associated `recordings`, `analyses`, `alerts`, and calibration rows (`PRAGMA foreign_keys=ON` enforced on SQLite).
  - Age-based WAV retention cleanup: run [backend/scripts/cleanup_uploads.py](backend/scripts/cleanup_uploads.py):
    ```bash
    # Preview files older than 30 days (dry-run)
    python backend/scripts/cleanup_uploads.py --upload-dir backend/artifacts/api_uploads --days 30
    # Execute deletion
    python backend/scripts/cleanup_uploads.py --upload-dir backend/artifacts/api_uploads --days 30 --execute
    ```

---

## 4. Verified Security Checks & Accepted Risks (`2026-12-25`)

| Check | Result | Notes |
| :--- | :---: | :--- |
| Oversized upload (`> 15 MB`) | **PASS (`413`)** | Enforced during streaming upload before full buffering (`security.py`) |
| Malformed / silent / short WAV | **PASS (`422`)** | Verified in `test_api_hardening.py` |
| Unsupported format (`.mp3`/`.txt`) | **PASS (`415`)** | Verified in `test_api_hardening.py` |
| Path traversal in upload filename | **PASS** | Filenames replaced with `uuid.uuid4().hex + ".wav"` + `is_relative_to()` guard |
| Production CORS wildcard | **PASS** | `APISettings(environment="production", cors_origins=["*"])` raises `ValueError` |
| Browser bundle secret scan (`dist/`) | **PASS (`0` hits)** | No `dev-local-api-key`, `VITE_API_KEY`, or `SUNOGUARD_PROXY_API_KEY` in `frontend/dist/` |
| `npm audit --omit=dev` (`frontend/`) | **PASS (`0` vulns)** | `found 0 vulnerabilities` |
| `pip-audit` (`sunoguard-ml/`) | **CI Advisory** | Wired into `.github/workflows/ci.yml`; not installed in local WSL2 venv |

**Accepted Risks (`v1.0.0`):**
- Single shared API key per deployment (mitigated by server-side proxy injection; multi-user JWT deferred).
- In-memory sliding-window rate limiter resets on process restart and is per-worker (use Redis-backed limiter if scaling horizontally).
