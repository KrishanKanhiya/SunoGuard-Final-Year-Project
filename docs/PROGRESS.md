# SunoGuard AI — Release Hardening Progress Log

## Phase Checklist
- [x] **Phase 0:** Baseline Freeze & Audit (`2026-12-17`)
- [ ] **Phase 1:** Clean-Machine Install & Docker Verification
- [ ] **Phase 2:** Backend Test Hardening
- [ ] **Phase 3:** Frontend Test Hardening
- [ ] **Phase 4:** Real-Phone Study
- [ ] **Phase 5:** Load & Soak Test (PostgreSQL)
- [ ] **Phase 6:** Security, Privacy & Auth Honesty
- [ ] **Phase 7:** Optional Extensions
- [ ] **Phase 8:** Documentation & Compliance
- [ ] **Phase 9:** Release Freeze
- [ ] **Phase 10:** Academic Deliverables

---

## 2026-12-17 — Phase 0: Baseline Freeze & Audit

- **Git Branch:** `release-hardening` (created after committing `README.md` update on `main`: `096ad12`).

### Recorded Environment Versions
- **Windows Host OS:** `Microsoft Windows NT 10.0.26300.0`
- **WSL2 Kernel / OS:** `Linux-6.18.58.1-microsoft-standard-WSL2-x86_64-with-glibc2.43`
- **Python (WSL2 venv `~/.venvs/sunoguard`):** `Python 3.14.4`
- **PyTorch / CUDA / ONNX Runtime:** `torch 2.14.1+cu130` (`cuda_available=True`, `CUDA 13.0`), `onnxruntime 1.32.0`
- **Node.js / npm (Windows):** `v24.13.1` / `11.8.0`

### Baseline Verification Table
| Check | Scope | Status | Count / Output |
| :--- | :--- | :---: | :--- |
| `make lint` | `ruff check src tests` | PASS | `0` errors (`All checks passed!`) |
| `make typecheck` | `mypy src tests` | PASS | `53` source files, `0` issues |
| `make test` | `pytest tests` | PASS | `35 passed` (`16` warnings) |
| `make api-test` | `pytest -v tests/test_api.py` | PASS | `5 passed` (`6` warnings) |
| `npm run typecheck` | `tsc --noEmit` (`frontend/`) | PASS | `0` errors |
| `npm test` | Vitest + MSW (`frontend/`) | PASS | `12 passed` across `2` test files |
| `npm run build` | `tsc --noEmit && vite build` | PASS | `2543` modules transformed (`dist/`) |
| Playwright E2E | `e2e/sunoguard.spec.ts` (live `:8000` + `:5173`) | PASS | `1 passed` (`7.6s` test / `8.9s` total) |
| Release Checksums | `sha256sum -c CHECKSUMS.sha256` (`v1.0.0`) | PASS | `33/33` files `OK` |

### Hardcoded Absolute Paths Found (Non-Artifact Source & Docs)
Scanned source, config, script, and doc files (excluding `node_modules/`, `dist/`, `.git/`, `artifacts/`, `reports/`, `data/`, `.venv/`, `__pycache__/`, `openapi.json`, `generated.ts`, `package-lock.json`):
1. `README.md:120` — `/mnt/c/Users/krish/OneDrive/Attachments/Desktop/Final project/backend`
2. `README.md:125` — `C:\Users\krish\OneDrive\Attachments\Desktop\Final project\frontend`

*(Will be replaced with `<PROJECT_ROOT>` / relative paths in Phase 1.)*
