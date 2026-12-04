"""Lightweight thread-safe Prometheus text-format metrics for SunoGuard API."""

from __future__ import annotations

import threading
from collections import Counter


class APIMetrics:
    """In-process Prometheus counters and latency stats without external daemon dependencies."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.requests_total: Counter[tuple[str, str, int]] = Counter()
        self.analyze_status_total: Counter[tuple[str, str]] = Counter()
        self.alerts_raised_total: Counter[str] = Counter()
        self.fallback_used_total: Counter[str] = Counter()
        self.latency_count: int = 0
        self.latency_sum_ms: float = 0.0
        self.models_loaded: int = 0

    def record_request(self, method: str, path: str, status_code: int) -> None:
        with self._lock:
            self.requests_total[(method, path, status_code)] += 1

    def record_analysis(
        self,
        *,
        machine_type: str,
        status: str,
        latency_ms: float,
        is_fallback: bool,
        alert_severity: str | None,
    ) -> None:
        with self._lock:
            self.analyze_status_total[(machine_type, status)] += 1
            self.latency_count += 1
            self.latency_sum_ms += float(latency_ms)
            if is_fallback:
                self.fallback_used_total[machine_type] += 1
            if alert_severity is not None:
                self.alerts_raised_total[alert_severity] += 1

    def set_models_loaded(self, count: int) -> None:
        with self._lock:
            self.models_loaded = count

    def render_prometheus(self) -> str:
        """Render Prometheus text exposition format (v0.0.4)."""
        lines: list[str] = [
            "# HELP sunoguard_models_loaded Number of exported model bundles currently preloaded.",
            "# TYPE sunoguard_models_loaded gauge",
        ]
        with self._lock:
            lines.append(f"sunoguard_models_loaded {self.models_loaded}")
            lines.extend(
                [
                    (
                        "# HELP sunoguard_http_requests_total "
                        "Total HTTP requests handled by route and status."
                    ),
                    "# TYPE sunoguard_http_requests_total counter",
                ]
            )
            for (method, path, code), val in sorted(self.requests_total.items()):
                lines.append(
                    "sunoguard_http_requests_total"
                    f'{{method="{method}",path="{path}",status="{code}"}} {val}'
                )
            lines.extend(
                [
                    (
                        "# HELP sunoguard_analyze_status_total "
                        "Analyses completed by machine type and predicted status."
                    ),
                    "# TYPE sunoguard_analyze_status_total counter",
                ]
            )
            for (m_type, st), val in sorted(self.analyze_status_total.items()):
                lines.append(
                    "sunoguard_analyze_status_total"
                    f'{{machine_type="{m_type}",status="{st}"}} {val}'
                )
            lines.extend(
                [
                    (
                        "# HELP sunoguard_alerts_raised_total "
                        "Maintenance alerts raised by severity."
                    ),
                    "# TYPE sunoguard_alerts_raised_total counter",
                ]
            )
            for sev, val in sorted(self.alerts_raised_total.items()):
                lines.append(f'sunoguard_alerts_raised_total{{severity="{sev}"}} {val}')
            lines.extend(
                [
                    (
                        "# HELP sunoguard_type_fallback_total "
                        "Requests served via per_machine_type fallback."
                    ),
                    "# TYPE sunoguard_type_fallback_total counter",
                ]
            )
            for m_type, val in sorted(self.fallback_used_total.items()):
                lines.append(f'sunoguard_type_fallback_total{{machine_type="{m_type}"}} {val}')
            lines.extend(
                [
                    (
                        "# HELP sunoguard_inference_latency_ms_sum "
                        "Sum of inference latency in milliseconds."
                    ),
                    "# TYPE sunoguard_inference_latency_ms_sum counter",
                    f"sunoguard_inference_latency_ms_sum {self.latency_sum_ms:.3f}",
                    "# HELP sunoguard_inference_latency_ms_count Total inferences timed.",
                    "# TYPE sunoguard_inference_latency_ms_count counter",
                    f"sunoguard_inference_latency_ms_count {self.latency_count}",
                ]
            )
        return "\n".join(lines) + "\n"
