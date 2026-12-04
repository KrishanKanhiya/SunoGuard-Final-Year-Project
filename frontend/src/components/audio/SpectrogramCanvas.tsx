import { useEffect, useRef, useState } from 'react';
import { ZoomIn, ZoomOut } from 'lucide-react';
import { Button } from '@/components/ui/Primitives';

/**
 * Maps normalized intensity [0, 1] -> crisp industrial acoustic RGB (deep navy -> teal -> cyan -> amber -> red).
 */
function intensityToRgb(norm: number): [number, number, number] {
  const t = Math.max(0, Math.min(1, norm));
  if (t < 0.25) {
    const k = t / 0.25;
    return [Math.round(11 + k * 9), Math.round(18 + k * 45), Math.round(32 + k * 75)];
  }
  if (t < 0.55) {
    const k = (t - 0.25) / 0.3;
    return [Math.round(20 + k * 14), Math.round(63 + k * 148), Math.round(107 + k * 131)];
  }
  if (t < 0.8) {
    const k = (t - 0.55) / 0.25;
    return [Math.round(34 + k * 211), Math.round(211 - k * 53), Math.round(238 - k * 227)];
  }
  const k = (t - 0.8) / 0.2;
  return [Math.round(245 - k * 6), Math.round(158 - k * 90), Math.round(11 + k * 57)];
}

export function SpectrogramCanvas({
  spectrogramDb,
  durationS,
  maxFreqHz,
}: {
  spectrogramDb: Float32Array[];
  durationS: number;
  maxFreqHz: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [freqZoom, setFreqZoom] = useState<1 | 2 | 4>(1);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || spectrogramDb.length === 0) return;

    const frames = spectrogramDb.length;
    const totalBins = spectrogramDb[0].length;
    const visibleBins = Math.max(16, Math.floor(totalBins / freqZoom));

    canvas.width = frames;
    canvas.height = visibleBins;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = ctx.createImageData(frames, visibleBins);
    for (let x = 0; x < frames; x += 1) {
      const col = spectrogramDb[x];
      for (let y = 0; y < visibleBins; y += 1) {
        const binIdx = visibleBins - 1 - y; // low frequencies at bottom
        const db = col[binIdx];
        const norm = (db + 90) / 100; // [-90, +10] -> [0, 1]
        const [r, g, b] = intensityToRgb(norm);
        const idx = (y * frames + x) * 4;
        img.data[idx] = r;
        img.data[idx + 1] = g;
        img.data[idx + 2] = b;
        img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [spectrogramDb, freqZoom]);

  if (spectrogramDb.length === 0) {
    return (
      <div className="flex h-44 items-center justify-center rounded-md border border-dashed border-border-subtle bg-bg-main/50 text-xs text-text-muted">
        No frequency-domain STFT frames available for the current selection.
      </div>
    );
  }

  const displayedMaxHz = Math.round(maxFreqHz / freqZoom);

  return (
    <div className="space-y-2 rounded-md border border-border-subtle bg-bg-main/60 p-3">
      <div className="flex items-center justify-between text-[11px] text-text-muted">
        <span className="font-mono">
          STFT Spectrogram · 0 Hz – {displayedMaxHz.toLocaleString()} Hz
        </span>
        <div className="flex items-center gap-1.5">
          <Button
            size="sm"
            variant="ghost"
            disabled={freqZoom === 1}
            onClick={() => setFreqZoom((z) => (z === 4 ? 2 : 1))}
            aria-label="Zoom out frequency axis"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </Button>
          <span className="font-mono">{freqZoom}x Freq</span>
          <Button
            size="sm"
            variant="ghost"
            disabled={freqZoom === 4}
            onClick={() => setFreqZoom((z) => (z === 1 ? 2 : 4))}
            aria-label="Zoom in low frequencies"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      <div className="flex gap-2">
        <div className="flex flex-col justify-between py-1 font-mono text-[10px] text-text-muted tabular-nums">
          <span>{displayedMaxHz} Hz</span>
          <span>{Math.round(displayedMaxHz / 2)} Hz</span>
          <span>0 Hz</span>
        </div>
        <div className="relative flex-1 overflow-hidden rounded border border-border-subtle">
          <canvas
            ref={canvasRef}
            className="h-44 w-full object-fill"
            style={{ imageRendering: 'auto' }}
            aria-label="STFT frequency-time spectrogram"
          />
        </div>
        {/* dB colour bar */}
        <div className="flex flex-col items-center justify-between py-1 text-[9px] font-mono text-text-muted">
          <span>+10 dB</span>
          <div
            className="my-1 h-32 w-2.5 rounded-sm border border-border-subtle"
            style={{
              background:
                'linear-gradient(to bottom, #EF4444 0%, #F59E0B 25%, #22D3EE 55%, #143F6B 80%, #0B1220 100%)',
            }}
          />
          <span>-90 dB</span>
        </div>
      </div>

      <div className="flex justify-between pl-12 pr-9 font-mono text-[10px] text-text-muted tabular-nums">
        <span>0.0s</span>
        <span>{(durationS / 2).toFixed(1)}s</span>
        <span>{durationS.toFixed(1)}s</span>
      </div>
    </div>
  );
}
