import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { FileAudio2, Radio, Sparkles } from 'lucide-react';
import {
  ApiErrorBanner,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  StatusBadge,
} from '@/components/ui/Primitives';
import { useAnalysesQuery, useMachinesQuery, useReadyQuery } from '@/hooks/useSunoGuardData';
import { formatDuration, formatRelativeTime, formatTimestamp } from '@/lib/utils';

export function RecordingsPage() {
  const analysesQ = useAnalysesQuery();
  const rows = analysesQ.data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-semibold tracking-tight text-text-primary">
            Audio Recordings
          </h1>
          <p className="mt-1 text-[13px] text-text-secondary">
            Uploaded and captured WAV recordings persisted alongside evaluation runs.
          </p>
        </div>
        <Link to="/analysis">
          <Button>Capture / Upload New Recording</Button>
        </Link>
      </div>

      {analysesQ.error && (
        <ApiErrorBanner message={analysesQ.error.message} onRetry={() => analysesQ.refetch()} />
      )}

      {rows.length === 0 ? (
        <EmptyState
          icon={<FileAudio2 className="h-6 w-6" />}
          title="No audio recordings ingested yet"
          description="Uploaded WAV clips or browser microphone captures appear here after evaluation."
        />
      ) : (
        <Card>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border-subtle text-[11px] text-text-muted">
                  <th className="px-4 py-3">Filename / Recording ID</th>
                  <th className="px-4 py-3">Machine</th>
                  <th className="px-4 py-3">Duration</th>
                  <th className="px-4 py-3">Captured</th>
                  <th className="px-4 py-3">Outcome</th>
                  <th className="px-4 py-3 text-right">Assessment</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {rows.map((r) => (
                  <tr key={r.id} className="hover:bg-bg-elevated/40">
                    <td className="px-4 py-3 font-mono text-text-primary">
                      {r.recording_name || r.recording_id}
                    </td>
                    <td className="px-4 py-3">{r.machine_name}</td>
                    <td className="px-4 py-3 font-mono tabular-nums">
                      {formatDuration(r.duration_s)}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-text-muted">
                      {formatTimestamp(r.created_at)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={r.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link to={`/reports/${r.id}`} className="text-accent-cyan hover:underline">
                        View Report →
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

export function LiveMonitoringPage() {
  const readyQ = useReadyQuery();
  const machinesQ = useMachinesQuery();
  const analysesQ = useAnalysesQuery();

  const latestByMachine = useMemo(() => {
    const map = new Map<string, (typeof analysesQ.data extends (infer U)[] | undefined ? U : never)>();
    for (const a of analysesQ.data ?? []) {
      const prev = map.get(a.machine_id);
      if (!prev || new Date(a.created_at) > new Date(prev.created_at)) {
        map.set(a.machine_id, a);
      }
    }
    return map;
  }, [analysesQ.data]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-semibold tracking-tight text-text-primary">
            Live Monitoring Telemetry
          </h1>
          <p className="mt-1 text-[13px] text-text-secondary">
            Polling-synchronized fleet status (WebSocket streaming not exposed by FastAPI backend; uses configured polling interval).
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-md border border-border-subtle bg-bg-secondary px-3 py-1.5 font-mono text-xs">
          <Radio className="h-3.5 w-3.5 text-accent-cyan" />
          <span>{readyQ.isFetching ? 'Syncing telemetry...' : 'Polling active'}</span>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {(machinesQ.data ?? []).map((m) => {
          const latest = latestByMachine.get(m.id);
          return (
            <Card key={m.id}>
              <CardContent className="space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <Link
                    to={`/machines/${m.id}`}
                    className="font-semibold text-sm text-text-primary hover:text-accent-cyan"
                  >
                    {m.name}
                  </Link>
                  <StatusBadge status={latest ? latest.status : 'Insufficient Data'} />
                </div>
                <div className="grid grid-cols-2 gap-2 font-mono text-[11px] text-text-secondary">
                  <div>Latest MSE: {latest ? latest.anomaly_score.toFixed(4) : '—'}</div>
                  <div>Consecutive Anom: {m.consecutive_anomalous_count}</div>
                  <div>Calibration: {m.calibration_status}</div>
                  <div>Updated: {latest ? formatRelativeTime(latest.created_at) : '—'}</div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

export function InsightsPage() {
  const analysesQ = useAnalysesQuery();
  const anomalous = useMemo(
    () => (analysesQ.data ?? []).filter((a) => a.status !== 'Healthy'),
    [analysesQ.data]
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[28px] font-semibold tracking-tight text-text-primary">
          Anomaly Insights
        </h1>
        <p className="mt-1 text-[13px] text-text-secondary">
          High-error acoustic events ranked by ratio to active Warning/Critical thresholds.
        </p>
      </div>

      {anomalous.length === 0 ? (
        <EmptyState
          icon={<Sparkles className="h-6 w-6" />}
          title="No anomalous patterns flagged"
          description="Evaluations exceeding Warning or Critical thresholds appear here with frame-peak localization."
        />
      ) : (
        <div className="space-y-3">
          {anomalous.map((a) => {
            const errs = a.per_frame_errors ?? [];
            const peak =
              errs.length > 0 ? Math.max(...errs) : a.anomaly_score;
            const ratio = a.anomaly_score / Math.max(a.warning_threshold, 1e-8);
            return (
              <Card key={a.id}>
                <CardHeader>
                  <CardTitle>
                    {a.machine_name} — {a.recording_name || a.id.slice(0, 8)}
                  </CardTitle>
                  <StatusBadge status={a.status} />
                </CardHeader>
                <CardContent className="flex flex-wrap items-center justify-between gap-4 text-xs">
                  <div className="space-y-1 text-text-secondary">
                    <p>
                      Score <span className="font-mono text-text-primary">{a.anomaly_score.toFixed(4)}</span> is{' '}
                      <strong className="font-mono">{ratio.toFixed(2)}x</strong> the warning threshold (peak frame MSE{' '}
                      <span className="font-mono">{peak.toFixed(4)}</span>).
                    </p>
                    <p className="font-mono text-[11px] text-text-muted">
                      {formatTimestamp(a.created_at)} · Calibration: {a.calibration_state}
                    </p>
                  </div>
                  <Link to={`/reports/${a.id}`}>
                    <Button size="sm" variant="outline">
                      Inspect Report →
                    </Button>
                  </Link>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
