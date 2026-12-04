import type { ExtractedAudioFeatures } from '@/types/api';

export function AcousticFeaturesGrid({ features }: { features: ExtractedAudioFeatures | null }) {
  if (!features) {
    return (
      <div className="rounded-md border border-dashed border-border-subtle bg-bg-main/50 p-4 text-xs text-text-muted">
        Real client-side acoustic signal features (RMS, ZCR, Spectral Centroid, Bandwidth, Rolloff) appear automatically once audio PCM is decoded.
      </div>
    );
  }

  const cards = [
    {
      label: 'RMS Energy',
      value: features.rmsEnergy.toExponential(3),
      hint: 'Average acoustic signal amplitude; backend requires >= 1.0e-4 (non-silent).',
    },
    {
      label: 'Zero Crossing Rate',
      value: features.zeroCrossingRate.toFixed(4),
      hint: 'Rate of sign reversals; rises with friction, hiss, or high-frequency chatter.',
    },
    {
      label: 'Spectral Centroid',
      value: `${Math.round(features.spectralCentroidHz).toLocaleString()} Hz`,
      hint: 'Center of mass of the frequency spectrum (tonal pitch brightness).',
    },
    {
      label: 'Spectral Bandwidth',
      value: `${Math.round(features.spectralBandwidthHz).toLocaleString()} Hz`,
      hint: 'Spread around centroid; widens during broadband turbulent or grinding wear.',
    },
    {
      label: 'Spectral Rolloff (85%)',
      value: `${Math.round(features.spectralRolloffHz).toLocaleString()} Hz`,
      hint: 'Frequency below which 85% of total spectral energy resides.',
    },
    {
      label: 'Peak Amplitude',
      value: features.peakAmplitude.toFixed(4),
      hint: 'Normalized peak excursion [-1, 1]; values near 1.0 indicate mic clipping.',
    },
  ];

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {cards.map((c) => (
        <div
          key={c.label}
          className="rounded-md border border-border-subtle bg-bg-main/60 p-3 text-xs"
        >
          <div className="text-[11px] font-medium text-text-muted">{c.label}</div>
          <div className="mt-1 font-mono text-base font-semibold text-text-primary tabular-nums">
            {c.value}
          </div>
          <p className="mt-1 text-[11px] text-text-secondary">{c.hint}</p>
        </div>
      ))}
    </div>
  );
}
