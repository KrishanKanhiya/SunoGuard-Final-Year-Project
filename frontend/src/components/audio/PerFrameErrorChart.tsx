import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export function PerFrameErrorChart({
  errors,
  durationS,
  warningThreshold,
  criticalThreshold,
}: {
  errors: number[];
  durationS: number;
  warningThreshold?: number;
  criticalThreshold?: number;
}) {
  if (!errors || errors.length === 0) {
    return (
      <div className="flex h-44 items-center justify-center rounded-md border border-dashed border-border-subtle bg-bg-main/50 text-xs text-text-muted">
        Per-frame reconstruction error series unavailable for this evaluation.
      </div>
    );
  }

  // Downsample long frame arrays cleanly to <= 180 chart points for fast rendering
  const step = Math.max(1, Math.floor(errors.length / 180));
  const data = [];
  for (let i = 0; i < errors.length; i += step) {
    const t = ((i / Math.max(1, errors.length - 1)) * durationS).toFixed(2);
    data.push({
      time: `${t}s`,
      error: errors[i],
    });
  }

  return (
    <div className="h-52 w-full rounded-md border border-border-subtle bg-bg-main/50 p-3">
      <div className="mb-1 flex items-center justify-between text-[11px] text-text-muted">
        <span>Backend Autoencoder Per-Frame Reconstruction Error (MSE)</span>
        <span className="font-mono">{errors.length} frames</span>
      </div>
      <div className="h-40 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data}>
            <CartesianGrid strokeDasharray="3 3" stroke="#26364a" />
            <XAxis dataKey="time" stroke="#94a3b8" fontSize={10} minTickGap={24} />
            <YAxis stroke="#94a3b8" fontSize={10} />
            <Tooltip
              contentStyle={{
                backgroundColor: '#121e30',
                borderColor: '#26364a',
                fontSize: 11,
              }}
            />
            {warningThreshold !== undefined && (
              <ReferenceLine
                y={warningThreshold}
                stroke="#F59E0B"
                strokeDasharray="4 4"
                label={{ value: 'Warn', fill: '#F59E0B', fontSize: 10 }}
              />
            )}
            {criticalThreshold !== undefined && (
              <ReferenceLine
                y={criticalThreshold}
                stroke="#EF4444"
                strokeDasharray="4 4"
                label={{ value: 'Crit', fill: '#EF4444', fontSize: 10 }}
              />
            )}
            <Area
              type="monotone"
              dataKey="error"
              stroke="#22D3EE"
              fill="#22D3EE"
              fillOpacity={0.18}
              strokeWidth={1.75}
              name="Frame Error"
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
