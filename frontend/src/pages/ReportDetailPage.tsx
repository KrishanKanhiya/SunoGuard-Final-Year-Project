import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Download, Printer, Share2, ShieldCheck } from 'lucide-react';
import { AcousticFeaturesGrid } from '@/components/audio/AcousticFeaturesGrid';
import { CircularScoreGauge } from '@/components/audio/CircularScoreGauge';
import { FrequencySpectrumChart } from '@/components/audio/FrequencySpectrumChart';
import { PerFrameErrorChart } from '@/components/audio/PerFrameErrorChart';
import { SpectrogramCanvas } from '@/components/audio/SpectrogramCanvas';
import { WaveformPlayer } from '@/components/audio/WaveformPlayer';
import {
  ApiErrorBanner,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  StatusBadge,
} from '@/components/ui/Primitives';
import { useToastStore } from '@/components/ui/ToastViewport';
import { useAnalysesQuery, useAnalysisQuery, useMachineQuery } from '@/hooks/useSunoGuardData';
import { formatDuration, formatTimestamp } from '@/lib/utils';
import { useAudioSessionStore } from '@/stores/useAppStore';
import { getScopeWarnings } from '@/utils/scopeWarnings';

function mapClassificationLabel(status: string): string {
  if (status === 'Healthy') return 'Healthy Acoustic Pattern';
  if (status === 'Warning') return 'Unusual Acoustic Behaviour';
  if (status === 'Critical') return 'Significant Anomaly Detected';
  return 'Insufficient Data';
}

export function ReportDetailPage() {
  const { analysisId } = useParams<{ analysisId: string }>();
  const pushToast = useToastStore((s) => s.push);
  const previews = useAudioSessionStore((s) => s.previewsByAnalysisId);

  const analysisQ = useAnalysisQuery(analysisId);
  const a = analysisQ.data;
  const machineQ = useMachineQuery(a?.machine_id);
  const siblingAnalysesQ = useAnalysesQuery(a?.machine_id);

  const [compareId, setCompareId] = useState<string>('');

  const priorAnalyses = useMemo(
    () => (siblingAnalysesQ.data ?? []).filter((item) => item.id !== a?.id),
    [siblingAnalysesQ.data, a?.id]
  );

  const comparedAnalysis = useMemo(
    () => priorAnalyses.find((item) => item.id === compareId) || priorAnalyses[0] || null,
    [priorAnalyses, compareId]
  );

  const observations = useMemo(() => {
    if (!a) return [];
    const notes: string[] = [];
    const ratioWarn = a.anomaly_score / Math.max(a.warning_threshold, 1e-8);
    notes.push(
      `Measured reconstruction error (${a.anomaly_score.toFixed(4)}) is ${ratioWarn.toFixed(2)}x the active warning threshold (${a.warning_threshold.toFixed(4)}).`
    );
    const frameErrors = a.per_frame_errors ?? [];
    if (frameErrors.length > 0) {
      const peak = Math.max(...frameErrors);
      const peakIdx = frameErrors.indexOf(peak);
      const peakSec = ((peakIdx / Math.max(1, frameErrors.length - 1)) * a.duration_s).toFixed(2);
      const exceeding = frameErrors.filter((v) => v >= a.warning_threshold).length;
      notes.push(
        `Peak frame error (${peak.toFixed(4)}) occurred near t=${peakSec}s; ${exceeding} of ${frameErrors.length} evaluated frames exceeded the warning threshold.`
      );
    }
    if (a.calibration_state !== 'calibrated') {
      notes.push(
        `Evaluation used base released thresholds (calibration_state='${a.calibration_state}'). Complete a 3–5 minute on-site healthy calibration session before enabling production alerting.`
      );
    }
    if (a.confidence === 'standard_weak_scope') {
      notes.push(
        `Scope ${a.machine_type}/${a.machine_model_id} is flagged for lower baseline separability; corroborate single-clip scores with multi-clip trend inspection.`
      );
    }
    for (const warnText of getScopeWarnings(a.machine_type, a.machine_model_id)) {
      notes.push(warnText);
    }
    return notes;
  }, [a]);

  const recommendations = useMemo(() => {
    if (!a) return [];
    if (a.status === 'Healthy') {
      return [
        'Continue scheduled acoustic monitoring cadence.',
        'Archive this baseline sample to detect gradual spectral drift across maintenance intervals.',
      ];
    }
    if (a.status === 'Warning') {
      return [
        'Capture 2–3 follow-up clips at stable operating RPM to rule out transient ambient plant noise.',
        'Inspect mounting fasteners, belt tension, coupling alignment, and housing cleanliness during next walkdown.',
        'Verify sensor placement matches calibration reference position (0.3–1.0 m, fixed orientation).',
      ];
    }
    return [
      'Prioritize physical inspection of bearings, rotor balance, lubrication, and housing vibration by qualified maintenance staff.',
      'Cross-check against operating load, current draw, and bearing temperature logs before scheduling downtime.',
      'Re-run acoustic capture post-maintenance and recalibrate healthy baseline if hardware components are replaced.',
    ];
  }, [a]);

  const handleExportJson = () => {
    if (!a) return;
    const blob = new Blob([JSON.stringify(a, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `sunoguard-report-${a.id.slice(0, 8)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleShare = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      pushToast({ kind: 'success', title: 'Report Link Copied' });
    } catch {
      pushToast({ kind: 'info', title: 'Shareable URL', message: window.location.href });
    }
  };

  if (analysisQ.error) {
    return <ApiErrorBanner message={analysisQ.error.message} onRetry={() => analysisQ.refetch()} />;
  }

  if (!a) {
    return <div className="p-8 text-xs text-text-muted">Loading assessment report...</div>;
  }

  const sessionPreview = previews[a.id];
  const scoreScaleMax = Math.max(a.critical_threshold * 1.35, a.anomaly_score * 1.15, 0.25);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div className="flex items-center gap-3">
          <Link to="/reports">
            <Button size="sm" variant="outline">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div>
            <h1 className="text-[28px] font-semibold tracking-tight text-text-primary">
              Machine Health Assessment
            </h1>
            <p className="font-mono text-xs text-text-muted">
              Report ID: {a.id} · Generated {formatTimestamp(a.created_at)}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={handleExportJson}>
            <Download className="h-3.5 w-3.5" /> Export JSON
          </Button>
          <Button size="sm" variant="outline" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" /> Print / Save PDF
          </Button>
          <Button size="sm" variant="secondary" onClick={handleShare}>
            <Share2 className="h-3.5 w-3.5" /> Share
          </Button>
        </div>
      </div>

      {/* Classification Banner */}
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-6">
          <div>
            <div className="text-xs font-medium text-text-muted">Overall Acoustic Assessment</div>
            <div className="mt-1 flex items-center gap-3">
              <span className="text-xl font-semibold text-text-primary">
                {mapClassificationLabel(a.status)}
              </span>
              <StatusBadge status={a.status} />
            </div>
            <p className="mt-1 text-xs text-text-secondary">
              Machine: <strong>{a.machine_name}</strong> ({a.machine_type}/{a.machine_model_id}) · Model:{' '}
              <span className="font-mono">{a.model_version}</span> · Calibration: {a.calibration_state}
            </p>
            {getScopeWarnings(a.machine_type, a.machine_model_id).map((warnText) => (
              <div
                key={warnText}
                className="mt-1.5 rounded border border-status-warning/40 bg-status-warning/10 px-2.5 py-1 text-[11px] text-status-warning"
              >
                {warnText}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-6 font-mono">
            <CircularScoreGauge
              score={a.anomaly_score}
              warningThreshold={a.warning_threshold}
              criticalThreshold={a.critical_threshold}
              status={a.status}
            />
            <div className="space-y-3">
              <div>
                <div className="text-[11px] text-text-muted">Anomaly Score (MSE)</div>
                <div className="text-2xl font-semibold text-text-primary tabular-nums">
                  {a.anomaly_score.toFixed(4)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-text-muted">Health Index (Separate Metric)</div>
                <div className="text-2xl font-semibold text-accent-cyan tabular-nums">
                  {a.health_score.toFixed(1)}
                  <span className="text-xs text-text-muted"> / 100</span>
                </div>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Anomaly Score Scale + Machine & Recording Details */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Anomaly Score Relative to Configured Backend Thresholds</CardTitle>
            <span className="font-mono text-[11px] text-text-muted">
              Not a failure probability
            </span>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="relative h-6 w-full overflow-hidden rounded-full border border-border-subtle bg-bg-main">
              <div
                className="h-full bg-status-healthy/25"
                style={{
                  width: `${Math.min(100, (a.warning_threshold / scoreScaleMax) * 100)}%`,
                }}
              />
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-status-warning"
                style={{ left: `${Math.min(99, (a.warning_threshold / scoreScaleMax) * 100)}%` }}
                title={`Warning Threshold: ${a.warning_threshold}`}
              />
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-status-critical"
                style={{ left: `${Math.min(99, (a.critical_threshold / scoreScaleMax) * 100)}%` }}
                title={`Critical Threshold: ${a.critical_threshold}`}
              />
              <div
                className="absolute top-1 bottom-1 w-2 -translate-x-1/2 rounded-full bg-accent-cyan shadow"
                style={{ left: `${Math.min(98, (a.anomaly_score / scoreScaleMax) * 100)}%` }}
                title={`Measured Score: ${a.anomaly_score}`}
              />
            </div>
            <div className="grid grid-cols-3 gap-3 font-mono text-[11px]">
              <div>
                <span className="text-text-muted">Measured MSE:</span>{' '}
                <strong className="text-accent-cyan">{a.anomaly_score.toFixed(6)}</strong>
              </div>
              <div>
                <span className="text-text-muted">Warning Threshold:</span>{' '}
                <strong className="text-status-warning">{a.warning_threshold.toFixed(6)}</strong>
              </div>
              <div>
                <span className="text-text-muted">Critical Threshold:</span>{' '}
                <strong className="text-status-critical">{a.critical_threshold.toFixed(6)}</strong>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recording & Model Metadata</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-text-muted">Recording</span>
              <span className="font-mono text-text-primary">
                {a.recording_name || a.recording_id.slice(0, 12)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-text-muted">Duration</span>
              <span className="font-mono">{formatDuration(a.duration_s)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-text-muted">Inference Latency</span>
              <span className="font-mono">{a.latency_ms.toFixed(2)} ms</span>
            </div>
            <div className="flex justify-between">
              <span className="text-text-muted">Confidence Flag</span>
              <span className="font-mono">{a.confidence}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-text-muted">Location</span>
              <span>{machineQ.data?.location || '—'}</span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Waveform & Per-Frame Reconstruction Errors */}
      <Card>
        <CardHeader>
          <CardTitle>Temporal Anomaly Profile & Audio Playback</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <PerFrameErrorChart
            errors={a.per_frame_errors ?? []}
            durationS={a.duration_s}
            warningThreshold={a.warning_threshold}
            criticalThreshold={a.critical_threshold}
          />
          {sessionPreview ? (
            <WaveformPlayer audioUrl={sessionPreview.objectUrl} />
          ) : (
            <div className="rounded border border-border-subtle bg-bg-main/50 px-3 py-2 text-xs text-text-muted">
              Original local browser audio buffer is not cached for historical sessions; backend temporal MSE curve is shown above.
            </div>
          )}
        </CardContent>
      </Card>

      {sessionPreview?.features && (
        <>
          <div className="grid gap-6 xl:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Frequency-Domain STFT Spectrogram</CardTitle>
                <span className="font-mono text-[11px] text-text-muted">Session PCM FFT</span>
              </CardHeader>
              <CardContent>
                <SpectrogramCanvas
                  spectrogramDb={sessionPreview.features.spectrogramDb}
                  durationS={sessionPreview.features.durationS}
                  maxFreqHz={sessionPreview.features.maxFreqHz}
                />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Mean Frequency Spectrum</CardTitle>
                <span className="font-mono text-[11px] text-text-muted">Real FFT Bins</span>
              </CardHeader>
              <CardContent>
                <FrequencySpectrumChart spectrum={sessionPreview.features.frequencySpectrum} />
              </CardContent>
            </Card>
          </div>
          <Card>
            <CardHeader>
              <CardTitle>Extracted Acoustic Signal Features</CardTitle>
              <span className="font-mono text-[11px] text-text-muted">Time & Spectral DSP</span>
            </CardHeader>
            <CardContent>
              <AcousticFeaturesGrid features={sessionPreview.features} />
            </CardContent>
          </Card>
        </>
      )}

      {/* Observations, Recommendations & Historical Comparison */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>AI-Generated Observations & Recommendations</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div>
              <div className="mb-1.5 font-semibold text-text-primary">Technical Observations</div>
              <ul className="list-disc space-y-1.5 pl-4 text-text-secondary">
                {observations.map((obs, idx) => (
                  <li key={idx}>{obs}</li>
                ))}
              </ul>
            </div>
            <div className="border-t border-border-subtle pt-3">
              <div className="mb-1.5 font-semibold text-text-primary">
                Decision-Support Maintenance Recommendations
              </div>
              <ul className="list-disc space-y-1.5 pl-4 text-text-secondary">
                {recommendations.map((rec, idx) => (
                  <li key={idx}>{rec}</li>
                ))}
              </ul>
            </div>
            <div className="flex items-start gap-2 rounded border border-border-subtle bg-bg-main/70 p-2.5 text-[11px] text-text-muted">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent-teal" />
              <span>
                <strong>Disclaimer:</strong> Acoustic anomaly scores measure spectral deviation relative to normal training/calibration audio. They provide predictive decision support and do not replace certified physical mechanical inspection.
              </span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Historical Comparison</CardTitle>
            {priorAnalyses.length > 0 && (
              <select
                value={comparedAnalysis?.id || ''}
                onChange={(e) => setCompareId(e.target.value)}
                aria-label="Compare against previous analysis"
                className="h-7 rounded border border-border-subtle bg-bg-main px-2 text-[11px]"
              >
                {priorAnalyses.map((p) => (
                  <option key={p.id} value={p.id}>
                    {formatTimestamp(p.created_at)} ({p.anomaly_score.toFixed(4)})
                  </option>
                ))}
              </select>
            )}
          </CardHeader>
          <CardContent className="text-xs">
            {!comparedAnalysis ? (
              <p className="text-text-muted">
                No prior analyses exist on this machine to compare against.
              </p>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2 rounded border border-border-subtle bg-bg-main/60 p-3 font-mono">
                  <div>
                    <span className="block text-[10px] text-text-muted">Current Score</span>
                    <strong>{a.anomaly_score.toFixed(4)}</strong>
                  </div>
                  <div>
                    <span className="block text-[10px] text-text-muted">Prior Score</span>
                    <strong>{comparedAnalysis.anomaly_score.toFixed(4)}</strong>
                  </div>
                  <div>
                    <span className="block text-[10px] text-text-muted">Delta</span>
                    <strong
                      className={
                        a.anomaly_score - comparedAnalysis.anomaly_score > 0
                          ? 'text-status-warning'
                          : 'text-status-healthy'
                      }
                    >
                      {a.anomaly_score - comparedAnalysis.anomaly_score >= 0 ? '+' : ''}
                      {(a.anomaly_score - comparedAnalysis.anomaly_score).toFixed(4)}
                    </strong>
                  </div>
                </div>
                <div className="flex items-center justify-between text-text-secondary">
                  <span>Prior Timestamp: {formatTimestamp(comparedAnalysis.created_at)}</span>
                  <Link
                    to={`/reports/${comparedAnalysis.id}`}
                    className="text-accent-cyan hover:underline"
                  >
                    Open Prior Report →
                  </Link>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
