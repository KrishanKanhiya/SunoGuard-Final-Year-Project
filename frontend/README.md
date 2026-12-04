# SunoGuard AI Frontend (`Industrial Acoustic Intelligence`)

React + TypeScript + Vite + Tailwind CSS + Framer Motion frontend for the SunoGuard AI FastAPI backend (`../backend/sunoguard_api`), typed directly from OpenAPI (`src/services/api/generated.ts`).

## Local Setup & Scripts
```bash
cp .env.example .env
npm install
npm run gen:api    # Regenerate TypeScript OpenAPI types from ../backend/openapi.json
npm run dev        # Launches Vite dev server + /api proxy at http://localhost:5173
npm run typecheck  # Strict TypeScript check (`tsc --noEmit`)
npm test           # Vitest unit & MSW integration suite
npm run build      # Production TypeScript + Vite bundle in dist/
npm run e2e        # Playwright end-to-end test (requires live stack + MIMII WAVs)
```

## Authentication & API Proxy
- **Zero API keys in browser code:** Requests go to `/api/*` (`VITE_API_BASE_URL=/api`, `VITE_USE_MOCKS=false`).
- In development (`npm run dev`), Vite's Node `server.proxy` injects `X-API-Key` server-side from `SUNOGUARD_PROXY_API_KEY`.
- In Docker (`../backend/docker-compose.yml`), Nginx (`nginx.conf.template`) serves the SPA on `:3000` and injects `X-API-Key` server-side via `SUNOGUARD_API_KEY`.

## Connected Platform Features
- **Operator Session & Dashboard (`/login`, `/register`, `/dashboard`):** Split-screen local operator workspace session UI (with `401` proxy/session banner handling), KPI cards, Machine Health Overview donut chart, dual-axis performance trends, Recent Anomalies table, and Recent Activity feed.
- **Machines & On-Site Calibration (`/machines`, `/machines/:id`):** Registry scoped to supported `v1.0.0` categories (`fan` / `slider`, `id_00/02/04/06`; `valve` / `pump` marked unsupported), scope caution badges, rolling `/drift` alerts with re-calibrate CTA, and the 3–5 minute healthy calibration wizard (requiring explicit healthy-only confirmation, displaying before/after thresholds & rollback).
- **Audio Analysis Laboratory (`/analysis`):** Real microphone recording (`MediaRecorder` -> 16 kHz mono PCM WAV) and client-validated `.wav` upload (`<= 15 MB`, `>= 0.5 s`, `<= 120 s`, silent check) with progress, cancellation, friendly error mapping (`401`/`404`/`413`/`415`/`422`/`429`/`500`), `WaveSurfer.js` waveform, Hann-windowed 1024-pt STFT spectrogram `<canvas>`, real FFT frequency spectrum, radial `CircularScoreGauge`, and Autoencoder per-frame reconstruction MSE chart.
- **History, Reports, Alerts & Models (`/history`, `/reports`, `/alerts`, `/models`, `/settings`):** Local-timezone audit history, printable JSON/PDF health reports separating Anomaly MSE Score from `0–100` Health Index, live-polled debounced alerts with optimistic acknowledgment + rollback, `/v1/models` weak-scope disclosures, and `/v1/health` + `/v1/ready` diagnostics.
