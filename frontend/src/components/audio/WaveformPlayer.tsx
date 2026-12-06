import { useEffect, useRef, useState } from 'react';
import WaveSurfer from 'wavesurfer.js';
import { Pause, Play, ZoomIn, ZoomOut } from 'lucide-react';
import { Button } from '@/components/ui/Primitives';
import { formatDuration } from '@/lib/utils';

export function WaveformPlayer({
  audioUrl,
  height = 88,
}: {
  audioUrl: string | null;
  height?: number;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const wsRef = useRef<WaveSurfer | null>(null);

  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [zoomPxPerSec, setZoomPxPerSec] = useState(0);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!containerRef.current || !audioUrl) {
      setReady(false);
      setPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      return;
    }

    let active = true;
    const ws = WaveSurfer.create({
      container: containerRef.current,
      waveColor: '#3B82F6',
      progressColor: '#22D3EE',
      cursorColor: '#F8FAFC',
      barWidth: 2,
      barGap: 1,
      barRadius: 2,
      height,
      normalize: true,
    });

    wsRef.current = ws;
    ws.on('ready', () => {
      if (!active) return;
      setDuration(ws.getDuration());
      setReady(true);
    });
    ws.on('audioprocess', () => {
      if (active) setCurrentTime(ws.getCurrentTime());
    });
    ws.on('seeking', () => {
      if (active) setCurrentTime(ws.getCurrentTime());
    });
    ws.on('play', () => {
      if (active) setPlaying(true);
    });
    ws.on('pause', () => {
      if (active) setPlaying(false);
    });
    ws.on('finish', () => {
      if (active) setPlaying(false);
    });
    Promise.resolve(ws.load(audioUrl)).catch(() => undefined);

    return () => {
      active = false;
      wsRef.current = null;
      try {
        ws.destroy();
      } catch {
        // Ignore abort during unmount mid-decode
      }
    };
  }, [audioUrl, height]);

  useEffect(() => {
    if (wsRef.current && ready && zoomPxPerSec > 0) {
      wsRef.current.zoom(zoomPxPerSec);
    } else if (wsRef.current && ready && zoomPxPerSec === 0) {
      wsRef.current.zoom(0);
    }
  }, [zoomPxPerSec, ready]);

  if (!audioUrl) {
    return (
      <div className="flex h-24 items-center justify-center rounded-md border border-dashed border-border-subtle bg-bg-main/50 text-xs text-text-muted">
        Select or record an audio clip to inspect waveform amplitude & playback.
      </div>
    );
  }

  return (
    <div className="space-y-2.5 rounded-md border border-border-subtle bg-bg-main/60 p-3">
      <div ref={containerRef} className="w-full overflow-x-auto" />
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2.5">
          <Button
            size="sm"
            variant="secondary"
            disabled={!ready}
            onClick={() => wsRef.current?.playPause()}
            aria-label={playing ? 'Pause playback' : 'Play audio'}
          >
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {playing ? 'Pause' : 'Play'}
          </Button>
          <span className="font-mono text-[11px] text-text-secondary tabular-nums">
            {formatDuration(currentTime)} / {formatDuration(duration)}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setZoomPxPerSec((z) => Math.max(0, z - 40))}
            aria-label="Zoom out waveform"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </Button>
          <span className="font-mono text-[11px] text-text-muted tabular-nums">
            {zoomPxPerSec === 0 ? 'Fit' : `${zoomPxPerSec} px/s`}
          </span>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setZoomPxPerSec((z) => Math.min(240, z + 40))}
            aria-label="Zoom in waveform"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}
