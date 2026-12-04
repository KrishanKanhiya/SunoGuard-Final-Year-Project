import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { FrequencyBin } from '@/types/api';

export function FrequencySpectrumChart({ spectrum }: { spectrum: FrequencyBin[] }) {
  if (!spectrum || spectrum.length === 0) {
    return (
      <div className="flex h-44 items-center justify-center rounded-md border border-dashed border-border-subtle bg-bg-main/50 text-xs text-text-muted">
        Decode or record audio to inspect real FFT frequency-magnitude spectrum (Hz vs dB).
      </div>
    );
  }

  return (
    <div className="h-52 w-full rounded-md border border-border-subtle bg-bg-main/60 p-3">
      <div className="mb-1 flex items-center justify-between text-[11px] text-text-muted">
        <span>Mean Frequency Spectrum (Real FFT Bins)</span>
        <span className="font-mono">0 – {spectrum[spectrum.length - 1]?.freqHz ?? 8000} Hz</span>
      </div>
      <div className="h-40 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={spectrum}>
            <CartesianGrid strokeDasharray="3 3" stroke="#213247" />
            <XAxis
              dataKey="freqHz"
              stroke="#91A1B5"
              fontSize={10}
              tickFormatter={(v) => `${v}Hz`}
              minTickGap={22}
            />
            <YAxis stroke="#91A1B5" fontSize={10} domain={[-90, 10]} unit=" dB" />
            <Tooltip
              contentStyle={{
                backgroundColor: '#111E30',
                borderColor: '#213247',
                fontSize: 11,
              }}
              formatter={(value: number) => [`${value.toFixed(2)} dB`, 'Magnitude']}
              labelFormatter={(hz) => `${hz} Hz`}
            />
            <Area
              type="monotone"
              dataKey="magnitudeDb"
              stroke="#438BFF"
              fill="#438BFF"
              fillOpacity={0.22}
              strokeWidth={1.75}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
