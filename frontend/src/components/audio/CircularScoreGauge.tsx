import { motion } from 'framer-motion';

/**
 * Circular SVG radial indicator showing anomaly MSE relative to backend calibrated thresholds.
 * Explicitly separates Anomaly Score (spectral MSE) from Health Index / probability.
 */
export function CircularScoreGauge({
  score,
  warningThreshold,
  criticalThreshold,
  status,
}: {
  score: number;
  warningThreshold: number;
  criticalThreshold: number;
  status: string;
}) {
  const scaleCeiling = Math.max(criticalThreshold * 1.35, score * 1.1, 0.25);
  const ratio = Math.max(0.03, Math.min(1, score / scaleCeiling));

  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - ratio);

  let strokeColor = '#25C991';
  let label = 'Normal Acoustic Range';
  if (status === 'Warning') {
    strokeColor = '#F5B942';
    label = 'Requires Investigation';
  } else if (status === 'Critical') {
    strokeColor = '#F06464';
    label = 'Anomalous Pattern';
  }

  return (
    <div className="flex flex-col items-center justify-center gap-2 text-center">
      <div className="relative h-36 w-36">
        <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90">
          <circle
            cx="70"
            cy="70"
            r={radius}
            fill="none"
            stroke="#213247"
            strokeWidth="11"
          />
          <motion.circle
            cx="70"
            cy="70"
            r={radius}
            fill="none"
            stroke={strokeColor}
            strokeWidth="11"
            strokeLinecap="round"
            strokeDasharray={circumference}
            initial={{ strokeDashoffset: circumference }}
            animate={{ strokeDashoffset: dashOffset }}
            transition={{ duration: 0.7, ease: 'easeOut' }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-mono text-2xl font-bold text-text-primary tabular-nums">
            {score.toFixed(4)}
          </span>
          <span className="text-[10px] uppercase tracking-wider text-text-muted">MSE Score</span>
        </div>
      </div>
      <div className="text-xs font-semibold" style={{ color: strokeColor }}>
        {label}
      </div>
      <div className="font-mono text-[10px] text-text-muted">
        Warn {warningThreshold.toFixed(4)} · Crit {criticalThreshold.toFixed(4)}
      </div>
    </div>
  );
}
