"""Age-based cleanup utility for uploaded WAV files in SUNOGUARD_UPLOAD_DIR."""

from __future__ import annotations

import argparse
import time
from pathlib import Path


def cleanup_old_uploads(upload_dir: Path, *, max_age_days: int = 30, dry_run: bool = True) -> int:
    """Delete (or list when dry_run=True) WAV files older than ``max_age_days``."""
    if not upload_dir.exists():
        return 0
    cutoff = time.time() - (max_age_days * 86400)
    matched = 0
    for path in sorted(upload_dir.rglob("*.wav")):
        if not path.is_file():
            continue
        if path.stat().st_mtime < cutoff:
            matched += 1
            if dry_run:
                print(f"[DRY-RUN] Would remove: {path}")
            else:
                path.unlink()
                print(f"[REMOVED] {path}")
    return matched


def main() -> None:
    parser = argparse.ArgumentParser(description="Clean up expired SunoGuard uploaded WAVs.")
    parser.add_argument("--upload-dir", type=Path, default=Path("artifacts/api_uploads"))
    parser.add_argument("--days", type=int, default=30, help="Delete files older than N days.")
    parser.add_argument("--execute", action="store_true", help="Actually delete matched files.")
    args = parser.parse_args()

    count = cleanup_old_uploads(args.upload_dir, max_age_days=args.days, dry_run=not args.execute)
    mode = "deleted" if args.execute else "matched (dry-run)"
    print(f"Total {mode}: {count} file(s).")


if __name__ == "__main__":
    main()
