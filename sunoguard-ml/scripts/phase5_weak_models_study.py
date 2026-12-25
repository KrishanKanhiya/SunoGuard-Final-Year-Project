"""Phase 5 weak-scope & small-validation-set study (no v1.0.0 edits, no test tuning)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import torch

from sunoguard.config import CalibrationConfig, PhoneStressConfig, ScoringConfig, load_config
from sunoguard.data.dataset import MIMIIDataset
from sunoguard.data.splits import load_splits
from sunoguard.evaluation.metrics import compute_binary_metrics
from sunoguard.evaluation.phone_stress import apply_phone_degradations
from sunoguard.features.extractor import (
    FeatureExtractor,
    FeatureScaler,
    build_and_cache_features,
    load_mono_audio,
)
from sunoguard.models import load_model_checkpoint
from sunoguard.training.scoring import (
    CalibratedThresholds,
    aggregate_unit_scores,
    score_clip_dataset,
)
from sunoguard.training.trainer import Trainer

REPO_ROOT = Path(__file__).resolve().parents[1]


def _eval_scope(
    ckpt_path: Path,
    scope: str,
    cfg: Any,
    feature_index: dict[str, dict[str, Path]],
    device: torch.device,
    sc_cfg: ScoringConfig,
    cal_cfg: CalibrationConfig,
    seed_val: int,
    run_phone: bool = True,
) -> dict[str, Any]:
    model, ckpt = load_model_checkpoint(ckpt_path, map_location=device)
    scaler = FeatureScaler.load(Path(str(ckpt["scaler_path"])))
    val_ds = MIMIIDataset(feature_index[scope]["val"], cfg, scaler, is_train=False, clip_level=True)
    test_ds = MIMIIDataset(
        feature_index[scope]["test"], cfg, scaler, is_train=False, clip_level=True
    )

    val_scores, _, _ = score_clip_dataset(model, val_ds, sc_cfg, device)
    thr = CalibratedThresholds.fit(val_scores, cal_cfg)

    test_scores, _, metas = score_clip_dataset(model, test_ds, sc_cfg, device)
    labels = np.array([int(m["label"]) for m in metas], dtype=np.int64)
    m_type, m_id = scope.split("/")
    gm = compute_binary_metrics(
        labels,
        test_scores,
        threshold=thr.warning_threshold,
        machine_type=m_type,
        machine_id=m_id,
        snr_db=6,
    )

    phone_auc: float | None = None
    if run_phone:
        ext = FeatureExtractor(cfg.features, scaler=scaler)
        p_cfg = PhoneStressConfig()
        p_scores: list[float] = []
        with torch.no_grad():
            model.eval()
            for idx, m in enumerate(metas):
                wav_path = cfg.paths.data_root / str(m["path"])
                w = load_mono_audio(wav_path, target_sr=cfg.features.sample_rate)
                deg = apply_phone_degradations(
                    w, cfg.features.sample_rate, p_cfg, seed=seed_val + idx
                )
                mel_norm = ext.extract_from_audio(
                    deg, source_sr=cfg.features.sample_rate
                ).log_mel_norm
                units = torch.from_numpy(ext.to_model_inputs(mel_norm)).to(device)
                us, _ = model.score_units(units)
                p_scores.append(aggregate_unit_scores(us, sc_cfg.aggregation, sc_cfg.top_k_percent))
        pm = compute_binary_metrics(
            labels,
            np.asarray(p_scores, dtype=np.float64),
            threshold=thr.warning_threshold,
            machine_type=m_type,
            machine_id=m_id,
            snr_db="phone_stress",
        )
        phone_auc = round(pm.roc_auc, 4)

    return {
        "scope": scope,
        "seed": seed_val,
        "agg": sc_cfg.aggregation,
        "cal_method": cal_cfg.method,
        "val_cv": round(float(np.std(val_scores) / max(float(np.mean(val_scores)), 1e-12)), 4),
        "warn_thr": round(float(thr.warning_threshold), 6),
        "crit_thr": round(float(thr.critical_threshold), 6),
        "clean_auc": round(gm.roc_auc, 4),
        "clean_pauc": round(gm.partial_auc, 4),
        "clean_f1": round(gm.f1, 4),
        "clean_recall": round(gm.recall, 4),
        "clean_fpr": round(gm.fpr, 4),
        "phone_auc": phone_auc,
    }


def _bootstrap_val_thresholds(
    val_scores: np.ndarray, cal_cfg: CalibrationConfig, n_boot: int = 1000, seed: int = 42
) -> dict[str, Any]:
    rng = np.random.default_rng(seed)
    n = len(val_scores)
    warns = np.empty(n_boot, dtype=np.float64)
    crits = np.empty(n_boot, dtype=np.float64)
    for b in range(n_boot):
        sample = val_scores[rng.integers(0, n, size=n)]
        t = CalibratedThresholds.fit(sample, cal_cfg)
        warns[b] = t.warning_threshold
        crits[b] = t.critical_threshold
    return {
        "n_val": int(n),
        "method": cal_cfg.method,
        "warn_mean": round(float(np.mean(warns)), 6),
        "warn_ci95": [
            round(float(np.percentile(warns, 2.5)), 6),
            round(float(np.percentile(warns, 97.5)), 6),
        ],
        "warn_rel_width_pct": round(
            float(
                (np.percentile(warns, 97.5) - np.percentile(warns, 2.5))
                / np.mean(warns)
                * 100.0
            ),
            2,
        ),
        "crit_mean": round(float(np.mean(crits)), 6),
        "crit_ci95": [
            round(float(np.percentile(crits, 2.5)), 6),
            round(float(np.percentile(crits, 97.5)), 6),
        ],
    }


def main() -> None:
    base_cfg = load_config(REPO_ROOT / "configs" / "fan_slider_6db_p3.yaml", seed=42)
    splits_payload = load_splits(base_cfg.paths.splits_dir)
    manifest_hash = str(splits_payload.get("manifest_hash", "unknown"))
    feature_index = build_and_cache_features(
        splits_payload=splits_payload,
        data_root=base_cfg.paths.data_root,
        cache_dir=base_cfg.paths.cache_dir,
        artifacts_dir=base_cfg.paths.artifacts_dir,
        cfg=base_cfg.features,
        granularity="per_machine_id",
        force=False,
    )
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

    # Experiment 1: Multi-seed (42, 43, 44) on fan/id_00 & fan/id_04 (top_k vs mean)
    study_root = REPO_ROOT / "artifacts" / "studies" / "phase5_weak_models"
    exp1_rows: list[dict[str, Any]] = []
    cal_ms = CalibrationConfig(method="mean_std", n_std_warning=1.5, n_std_critical=3.0)
    aggs = [
        ScoringConfig(aggregation="top_k", top_k_percent=10.0),
        ScoringConfig(aggregation="mean", top_k_percent=10.0),
    ]

    for seed_val in (42, 43, 44):
        for scope in ("fan/id_00", "fan/id_04"):
            safe = scope.replace("/", "__")
            if seed_val == 42:
                ckpt_p = (
                    base_cfg.paths.artifacts_dir
                    / "runs"
                    / "per_machine_id"
                    / "dense_ae"
                    / safe
                    / "best.pt"
                )
            else:
                seed_cfg = load_config(
                    REPO_ROOT / "configs" / "fan_slider_6db_p3.yaml", seed=seed_val
                )
                seed_cfg.paths.artifacts_dir = study_root / f"seed_{seed_val}"
                seed_cfg.paths.reports_dir = study_root / f"seed_{seed_val}" / "reports"
                seed_cfg.paths.mlflow_tracking_uri = (
                    f"sqlite:///{(study_root / 'mlruns.db').as_posix()}"
                )
                ckpt_p = (
                    seed_cfg.paths.artifacts_dir
                    / "runs"
                    / "per_machine_id"
                    / "dense_ae"
                    / safe
                    / "best.pt"
                )
                if not ckpt_p.exists():
                    Trainer(seed_cfg).train_scope(scope, feature_index[scope], manifest_hash)
            for sc_cfg in aggs:
                exp1_rows.append(
                    _eval_scope(
                        ckpt_p,
                        scope,
                        base_cfg,
                        feature_index,
                        device,
                        sc_cfg,
                        cal_ms,
                        seed_val,
                        run_phone=False,
                    )
                )

    # Experiment 2: Small n_val (53) bootstrap & calibration comparison on slider/id_04, id_06
    exp2_rows: list[dict[str, Any]] = []
    boot_rows: list[dict[str, Any]] = []
    cal_pct = CalibrationConfig(
        method="percentile", percentile_warning=95.0, percentile_critical=99.0
    )
    sc_topk = ScoringConfig(aggregation="top_k", top_k_percent=10.0)

    for scope in ("slider/id_04", "slider/id_06"):
        safe = scope.replace("/", "__")
        ckpt_p = (
            base_cfg.paths.artifacts_dir
            / "runs"
            / "per_machine_id"
            / "dense_ae"
            / safe
            / "best.pt"
        )
        model, ckpt = load_model_checkpoint(ckpt_p, map_location=device)
        scaler = FeatureScaler.load(Path(str(ckpt["scaler_path"])))
        val_ds = MIMIIDataset(
            feature_index[scope]["val"], base_cfg, scaler, is_train=False, clip_level=True
        )
        val_scores, _, _ = score_clip_dataset(model, val_ds, sc_topk, device)
        for c_cfg in (cal_ms, cal_pct):
            boot = _bootstrap_val_thresholds(val_scores, c_cfg)
            boot["scope"] = scope
            boot_rows.append(boot)
            exp2_rows.append(
                _eval_scope(
                    ckpt_p,
                    scope,
                    base_cfg,
                    feature_index,
                    device,
                    sc_topk,
                    c_cfg,
                    42,
                    run_phone=False,
                )
            )

    payload = {
        "exp1_fan_multiseed": exp1_rows,
        "exp2_slider_calibration_eval": exp2_rows,
        "exp2_slider_val_bootstrap": boot_rows,
    }
    out_json = REPO_ROOT / "reports" / "phase5_weak_models_study.json"
    out_json.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    print(f"Saved -> {out_json}")


if __name__ == "__main__":
    main()
