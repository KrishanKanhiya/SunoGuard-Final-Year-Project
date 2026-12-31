"""Startup-preloaded, checksum-verified model registry for FastAPI inference."""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from sunoguard.inference.predictor import PreloadedBundle, load_bundle
from sunoguard.utils.logging import get_logger

logger = get_logger(__name__)


@dataclass(frozen=True)
class LoadedModelEntry:
    """One loaded release model bundle and associated release metadata."""

    scope: str
    machine_type: str
    machine_id: str
    granularity: str
    model_type: str
    version_tag: str
    release_version: str
    artifact_uri: Path
    n_val_clips: int
    weak_scope_flags: tuple[str, ...]
    bundle: PreloadedBundle


def verify_checksums_file(release_dir: Path) -> int:
    """Verify SHA-256 digests listed in CHECKSUMS.sha256 under ``release_dir``."""
    checksum_path = release_dir / "CHECKSUMS.sha256"
    if not checksum_path.exists():
        raise FileNotFoundError(f"Missing release checksum manifest: {checksum_path}")

    verified = 0
    for line_no, raw_line in enumerate(
        checksum_path.read_text(encoding="utf-8").splitlines(), start=1
    ):
        line = raw_line.strip()
        if not line:
            continue
        parts = line.split(None, 1)
        if len(parts) != 2:
            raise ValueError(f"Malformed checksum line {line_no} in {checksum_path}: {line!r}")
        expected_hex, rel_path_raw = parts
        rel_path = rel_path_raw.lstrip("*")
        root_resolved = release_dir.resolve()
        target = (release_dir / rel_path).resolve()
        if not target.is_relative_to(root_resolved):
            raise ValueError(f"Checksum path escapes release directory: {rel_path!r}")
        if not target.exists():
            raise FileNotFoundError(f"Missing release artifact referenced by checksums: {target}")
        digest = hashlib.sha256(target.read_bytes()).hexdigest()
        if digest.lower() != expected_hex.lower():
            raise RuntimeError(
                f"Checksum mismatch for '{rel_path}': expected {expected_hex}, got {digest}"
            )
        verified += 1

    if verified == 0:
        raise RuntimeError(f"CHECKSUMS.sha256 at {checksum_path} contained zero entries")
    return verified


class ModelRegistry:
    """Holds all preloaded ONNX/TorchScript bundles in memory for zero-reload inference."""

    def __init__(self) -> None:
        self._by_scope: dict[tuple[str, str], LoadedModelEntry] = {}
        self._fallback_by_type: dict[str, LoadedModelEntry] = {}
        self.release_version: str = "unknown"
        self.checksums_verified_count: int = 0

    def load_release(
        self,
        release_dir: Path,
        *,
        use_onnx: bool = True,
        verify_checksums: bool = True,
        fallback_dir: Path | None = None,
        extra_release_dirs: list[Path] | None = None,
    ) -> None:
        """Verify checksums and preload all model bundles into memory."""
        if not release_dir.exists():
            raise FileNotFoundError(f"Release directory does not exist: {release_dir}")

        if verify_checksums:
            self.checksums_verified_count = verify_checksums_file(release_dir)
            logger.info(
                "Verified %d release files in %s",
                self.checksums_verified_count,
                release_dir,
            )

        manifest_path = release_dir / "release_manifest.json"
        release_version = release_dir.name
        if manifest_path.exists():
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            release_version = str(manifest.get("release_version", release_version))
        self.release_version = release_version

        models_root = release_dir / "models" if (release_dir / "models").exists() else release_dir
        card_paths = sorted(models_root.rglob("model_card.json"))
        if not card_paths:
            raise FileNotFoundError(f"No model_card.json bundles found under {models_root}")

        self._by_scope.clear()
        self._fallback_by_type.clear()

        for card_path in card_paths:
            bundle = load_bundle(
                card_path.parent,
                load_onnx=use_onnx,
                load_torchscript=not use_onnx,
            )
            entry = self._entry_from_bundle(bundle, release_version=release_version)
            if entry.granularity == "per_machine_type" or entry.machine_id == "all":
                self._fallback_by_type[entry.machine_type] = entry
            else:
                self._by_scope[(entry.machine_type, entry.machine_id)] = entry

        for extra_dir in extra_release_dirs or []:
            if not extra_dir.exists():
                continue
            if verify_checksums:
                extra_verified = verify_checksums_file(extra_dir)
                self.checksums_verified_count += extra_verified
                logger.info("Verified %d release files in %s", extra_verified, extra_dir)
            extra_manifest_path = extra_dir / "release_manifest.json"
            extra_version = extra_dir.name
            if extra_manifest_path.exists():
                extra_manifest = json.loads(extra_manifest_path.read_text(encoding="utf-8"))
                extra_version = str(extra_manifest.get("release_version", extra_version))
            extra_root = extra_dir / "models" if (extra_dir / "models").exists() else extra_dir
            for card_path in sorted(extra_root.rglob("model_card.json")):
                bundle = load_bundle(
                    card_path.parent,
                    load_onnx=use_onnx,
                    load_torchscript=not use_onnx,
                )
                entry = self._entry_from_bundle(bundle, release_version=extra_version)
                if entry.granularity == "per_machine_type" or entry.machine_id == "all":
                    self._fallback_by_type[entry.machine_type] = entry
                else:
                    self._by_scope[(entry.machine_type, entry.machine_id)] = entry

        if fallback_dir is not None and fallback_dir.exists():
            fb_root = (
                fallback_dir / "models" if (fallback_dir / "models").exists() else fallback_dir
            )
            for card_path in sorted(fb_root.rglob("model_card.json")):
                bundle = load_bundle(
                    card_path.parent,
                    load_onnx=use_onnx,
                    load_torchscript=not use_onnx,
                )
                entry = self._entry_from_bundle(bundle, release_version=fallback_dir.name)
                if entry.granularity == "per_machine_type" or entry.machine_id == "all":
                    self._fallback_by_type[entry.machine_type] = entry

        logger.info(
            "Loaded %d per-ID bundle(s) and %d per-type fallback bundle(s) for release %s",
            len(self._by_scope),
            len(self._fallback_by_type),
            self.release_version,
        )

    @staticmethod
    def _entry_from_bundle(bundle: PreloadedBundle, release_version: str) -> LoadedModelEntry:
        card = bundle.model_card
        m_type = str(card["machine_type"])
        m_id = str(card["machine_id"])
        gran = str(card.get("granularity", "per_machine_id"))
        flags: list[str] = []
        raw_flags = card.get("weak_scope_flags", [])
        if isinstance(raw_flags, list):
            flags.extend(str(f) for f in raw_flags if str(f).strip())
        if m_type == "pump":
            flags.append("mimii_0db_only")
            if m_id in {"id_00", "id_02", "id_06"} and "low_reliability" not in flags:
                flags.append("low_reliability")
        n_val = bundle.thresholds.n_val_clips
        if n_val < 60:
            flags.append(f"small_val_normal(n={n_val})")
        limitations = card.get("limitations", [])
        if isinstance(limitations, list):
            for lim in limitations:
                text = str(lim)
                if "weak" in text.lower() or "saturat" in text.lower() or "fan/id_00" in text:
                    flags.append("weak_clean_auc")
                    break
        if m_type == "fan" and m_id == "id_00" and "weak_clean_auc" not in flags:
            flags.append("weak_clean_auc")

        return LoadedModelEntry(
            scope=str(card.get("scope", f"{m_type}/{m_id}")),
            machine_type=m_type,
            machine_id=m_id,
            granularity=gran,
            model_type=str(card["model_type"]),
            version_tag=str(card["model_version"]),
            release_version=release_version,
            artifact_uri=bundle.bundle_dir,
            n_val_clips=n_val,
            weak_scope_flags=tuple(dict.fromkeys(flags)),
            bundle=bundle,
        )

    @property
    def is_loaded(self) -> bool:
        return len(self._by_scope) > 0 or len(self._fallback_by_type) > 0

    @property
    def count(self) -> int:
        return len(self._by_scope) + len(self._fallback_by_type)

    def resolve(
        self,
        machine_type: str,
        machine_id: str | None = None,
        *,
        allow_type_fallback: bool = False,
    ) -> tuple[LoadedModelEntry, bool]:
        """Resolve exact per-ID bundle, or type fallback only when enabled."""
        if machine_id is not None and (machine_type, machine_id) in self._by_scope:
            return self._by_scope[(machine_type, machine_id)], False

        if allow_type_fallback and machine_type in self._fallback_by_type:
            return self._fallback_by_type[machine_type], True

        raise FileNotFoundError(
            f"No released model bundle loaded for machine_type='{machine_type}', "
            f"machine_id='{machine_id}'. Supported scopes: "
            f"{sorted(entry.scope for entry in self._by_scope.values())}"
        )

    def all_entries(self) -> list[LoadedModelEntry]:
        entries = list(self._by_scope.values()) + list(self._fallback_by_type.values())
        return sorted(entries, key=lambda e: (e.granularity, e.scope))

    def to_metadata_dicts(self) -> list[dict[str, Any]]:
        """Serialize loaded bundles for GET /v1/models."""
        rows: list[dict[str, Any]] = []
        for entry in self.all_entries():
            t = entry.bundle.thresholds
            rows.append(
                {
                    "version_tag": entry.version_tag,
                    "release_version": entry.release_version,
                    "scope": entry.scope,
                    "machine_type": entry.machine_type,
                    "machine_id": entry.machine_id,
                    "granularity": entry.granularity,
                    "model_type": entry.model_type,
                    "warning_threshold": t.warning_threshold,
                    "critical_threshold": t.critical_threshold,
                    "baseline_median": t.baseline_median,
                    "n_val_clips": entry.n_val_clips,
                    "weak_scope_flags": list(entry.weak_scope_flags),
                }
            )
        return rows
