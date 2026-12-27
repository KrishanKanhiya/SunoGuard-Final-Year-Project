"""30-minute Docker Compose (Nginx + FastAPI + ONNX + PostgreSQL) soak test."""

from __future__ import annotations

import asyncio
import json
import subprocess
import time
from pathlib import Path
from typing import Any

import httpx
import numpy as np

REPO_ROOT = Path(__file__).resolve().parents[1]
SAMPLE_WAV = REPO_ROOT / "data" / "raw" / "6_dB_fan" / "fan" / "id_00" / "normal" / "00000606.wav"


def _sample_docker_stats() -> dict[str, dict[str, str]]:
    out = subprocess.check_output(
        [
            "docker",
            "stats",
            "--no-stream",
            "--format",
            "{{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}",
            "backend-api-1",
            "backend-postgres-1",
            "backend-frontend-1",
        ],
        text=True,
    )
    stats: dict[str, dict[str, str]] = {}
    for line in out.strip().splitlines():
        parts = line.split("\t")
        if len(parts) == 3:
            stats[parts[0]] = {"cpu": parts[1], "mem": parts[2]}
    return stats


async def run_soak(
    base_url: str = "http://127.0.0.1:3000/api",
    duration_s: int = 1800,
    concurrency: int = 2,
    pace_s: float = 1.2,
) -> dict[str, Any]:
    wav_bytes = SAMPLE_WAV.read_bytes()
    latencies_ms: list[float] = []
    errors: list[str] = []
    stats_timeline: list[dict[str, Any]] = []

    async with httpx.AsyncClient(base_url=base_url, timeout=30.0) as client:
        for _ in range(25):
            try:
                probe = await client.get("/v1/models")
                if probe.status_code == 200:
                    break
            except Exception:
                pass
            await asyncio.sleep(1.0)
        m_resp = await client.post(
            "/v1/machines",
            json={
                "name": f"Soak Fan {int(time.time())}",
                "machine_type": "fan",
                "machine_model_id": "id_00",
            },
        )
        m_resp.raise_for_status()
        machine_id = m_resp.json()["id"]

        probe_an = await client.post(
            "/v1/analyze",
            data={"machine_id": machine_id},
            files={"file": ("00000606.wav", wav_bytes, "audio/wav")},
        )
        if probe_an.status_code != 201:
            raise RuntimeError(
                f"Warmup /v1/analyze failed: HTTP {probe_an.status_code} -> {probe_an.text}"
            )
        print(f"[soak] Warmup /v1/analyze OK (201): {probe_an.json()['status']}", flush=True)

        t_start = time.monotonic()
        t_end = t_start + float(duration_s)

        async def worker() -> None:
            while time.monotonic() < t_end:
                t0 = time.perf_counter()
                try:
                    resp = await client.post(
                        "/v1/analyze",
                        data={"machine_id": machine_id},
                        files={"file": ("00000606.wav", wav_bytes, "audio/wav")},
                    )
                    dt_ms = (time.perf_counter() - t0) * 1000.0
                    if resp.status_code == 201:
                        latencies_ms.append(dt_ms)
                    else:
                        errors.append(f"HTTP {resp.status_code}")
                except Exception as exc:
                    errors.append(type(exc).__name__)
                await asyncio.sleep(pace_s)

        async def sampler() -> None:
            while time.monotonic() < t_end:
                snap = _sample_docker_stats()
                elapsed = round(time.monotonic() - t_start, 1)
                p95 = round(float(np.percentile(latencies_ms, 95)), 2) if latencies_ms else 0.0
                stats_timeline.append(
                    {
                        "elapsed_s": elapsed,
                        "containers": snap,
                        "ok": len(latencies_ms),
                        "err": len(errors),
                        "p95_ms": p95,
                    }
                )
                api_mem = snap.get("backend-api-1", {}).get("mem", "?")
                print(
                    f"[soak] t={elapsed:.0f}s ok={len(latencies_ms)} "
                    f"err={len(errors)} p95={p95}ms api_mem={api_mem}",
                    flush=True,
                )
                await asyncio.sleep(60.0)

        await asyncio.gather(*(worker() for _ in range(concurrency)), sampler())
        final_snap = _sample_docker_stats()
        stats_timeline.append(
            {
                "elapsed_s": round(time.monotonic() - t_start, 1),
                "containers": final_snap,
                "ok": len(latencies_ms),
                "err": len(errors),
            }
        )

    total = len(latencies_ms) + len(errors)
    elapsed_total = max(time.monotonic() - t_start, 1e-6)
    arr = np.asarray(latencies_ms, dtype=np.float64) if latencies_ms else np.array([0.0])
    return {
        "target": base_url,
        "duration_s": round(elapsed_total, 2),
        "concurrency": concurrency,
        "total_requests": total,
        "success_count": len(latencies_ms),
        "error_count": len(errors),
        "error_rate_pct": round((len(errors) / max(total, 1)) * 100.0, 4),
        "throughput_rps": round(total / elapsed_total, 3),
        "p50_ms": round(float(np.percentile(arr, 50)), 2),
        "p95_ms": round(float(np.percentile(arr, 95)), 2),
        "p99_ms": round(float(np.percentile(arr, 99)), 2),
        "mean_ms": round(float(np.mean(arr)), 2),
        "stats_timeline": stats_timeline,
    }


def main() -> None:
    result = asyncio.run(run_soak())
    out = REPO_ROOT / "reports" / "docker_soak_test.json"
    out.write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(json.dumps({k: v for k, v in result.items() if k != "stats_timeline"}, indent=2))


if __name__ == "__main__":
    main()
