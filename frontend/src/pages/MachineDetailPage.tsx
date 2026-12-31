import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  CheckCircle2,
  Edit2,
  Mic,
  RotateCcw,
  Sliders,
  Upload,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { MachineFormModal } from '@/components/machine/MachineFormModal';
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
import { useToastStore } from '@/components/ui/ToastViewport';
import {
  useAlertsQuery,
  useAnalysesQuery,
  useCalibrationStatusQuery,
  useDriftQuery,
  useMachineQuery,
  useModelsQuery,
} from '@/hooks/useSunoGuardData';
import { formatDuration, formatTimestamp } from '@/lib/utils';
import { sunoguardApi } from '@/services/api/sunoguard';
import { getScopeWarnings } from '@/utils/scopeWarnings';
import { useAppStore } from '@/stores/useAppStore';
import { useQueryClient } from '@tanstack/react-query';

type DetailTab = 'overview' | 'history' | 'reports' | 'maintenance' | 'settings';

export function MachineDetailPage() {
  const { machineId } = useParams<{ machineId: string }>();
  const qc = useQueryClient();
  const pushToast = useToastStore((s) => s.push);
  const { maintenanceNotes, addMaintenanceNote } = useAppStore();

  const machineQ = useMachineQuery(machineId);
  const analysesQ = useAnalysesQuery(machineId);
  const calQ = useCalibrationStatusQuery(machineId);
  const driftQ = useDriftQuery(machineId);
  const alertsQ = useAlertsQuery();
  const modelsQ = useModelsQuery();

  const [tab, setTab] = useState<DetailTab>('overview');
  const [editOpen, setEditOpen] = useState(false);
  const [noteInput, setNoteInput] = useState('');

  // On-site calibration wizard state
  const [calSessionId, setCalSessionId] = useState<string | null>(null);
  const [calMinDurationS, setCalMinDurationS] = useState(180);
  const [calClipCount, setCalClipCount] = useState(0);
  const [calDurationS, setCalDurationS] = useState(0);
  const [calReady, setCalReady] = useState(false);
  const [calBusy, setCalBusy] = useState(false);
  const [healthyConfirmed, setHealthyConfirmed] = useState(false);
  const [beforeAfterDiff, setBeforeAfterDiff] = useState<{
    beforeWarn: number | null;
    beforeCrit: number | null;
    afterWarn: number;
    afterCrit: number;
    source: string;
  } | null>(null);
  const [devicePhone, setDevicePhone] = useState('Industrial Handheld WAV Mic');
  const [distanceM, setDistanceM] = useState('0.5');

  const analyses = analysesQ.data ?? [];
  const latest = analyses[0];

  const trendData = useMemo(
    () =>
      [...analyses]
        .reverse()
        .map((a, idx) => ({
          idx: idx + 1,
          label: new Date(a.created_at).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          }),
          score: a.anomaly_score,
          health: a.health_score,
        })),
    [analyses]
  );

  const machineAlerts = useMemo(
    () => (alertsQ.data ?? []).filter((al) => al.machine_id === machineId),
    [alertsQ.data, machineId]
  );

  const localNotes = useMemo(
    () => maintenanceNotes.filter((n) => n.targetId === machineId),
    [maintenanceNotes, machineId]
  );

  const machine = machineQ.data;
  const matchingModel = useMemo(() => {
    if (!machine || !modelsQ.data) return null;
    return (
      modelsQ.data.find(
        (m) => m.machine_type === machine.machine_type && m.machine_id === machine.machine_model_id
      ) ?? null
    );
  }, [machine, modelsQ.data]);

  const handleStartCalibration = async () => {
    if (!machineId) return;
    setCalBusy(true);
    try {
      const started = await sunoguardApi.startCalibration(machineId, {
        phone: devicePhone,
        distance_m: Number(distanceM) || 0.5,
      });
      setCalSessionId(started.session_id);
      setCalMinDurationS(started.min_duration_s || 180);
      setCalClipCount(0);
      setCalDurationS(0);
      setCalReady(false);
      setHealthyConfirmed(false);
      setBeforeAfterDiff(null);
      pushToast({
        kind: 'info',
        title: 'Calibration Session Started',
        message: `Upload ${Math.round((started.min_duration_s || 180) / 60)}–${Math.round((started.max_duration_s || 300) / 60)} minutes of verified healthy audio clips.`,
      });
      await qc.invalidateQueries({ queryKey: ['machine', machineId] });
    } catch (err) {
      pushToast({
        kind: 'error',
        title: 'Calibration Start Failed',
        message: err instanceof Error ? err.message : 'Error starting calibration',
      });
    } finally {
      setCalBusy(false);
    }
  };

  const handleUploadCalClips = async (files: FileList | null) => {
    if (!files || !machineId || !calSessionId) return;
    setCalBusy(true);
    try {
      for (const file of Array.from(files)) {
        const res = await sunoguardApi.uploadCalibrationClip(machineId, calSessionId, file);
        setCalClipCount(res.session_clip_count);
        setCalDurationS(res.session_total_duration_s);
        setCalReady(res.ready_to_finalize);
      }
      pushToast({ kind: 'success', title: 'Healthy Calibration Clips Uploaded' });
    } catch (err) {
      pushToast({
        kind: 'error',
        title: 'Clip Rejected',
        message: err instanceof Error ? err.message : 'Invalid healthy calibration WAV',
      });
    } finally {
      setCalBusy(false);
    }
  };

  const handleFinalizeCalibration = async () => {
    if (!machineId || !calSessionId) return;
    setCalBusy(true);
    const prevWarn =
      calQ.data?.active_calibration?.warning_threshold ?? matchingModel?.warning_threshold ?? null;
    const prevCrit =
      calQ.data?.active_calibration?.critical_threshold ?? matchingModel?.critical_threshold ?? null;
    const prevSource = calQ.data?.active_calibration ? 'Previous site overlay' : 'Base v1.0.0 bundle';
    try {
      const finalized = await sunoguardApi.finalizeCalibration(machineId, calSessionId);
      setBeforeAfterDiff({
        beforeWarn: prevWarn,
        beforeCrit: prevCrit,
        afterWarn: finalized.calibration.warning_threshold,
        afterCrit: finalized.calibration.critical_threshold,
        source: prevSource,
      });
      setCalSessionId(null);
      pushToast({
        kind: 'success',
        title: 'On-Site Calibration Active',
        message: 'mean_std(1.5, 3.0) site overlay thresholds are now active.',
      });
      await qc.invalidateQueries({ queryKey: ['machine', machineId] });
      await qc.invalidateQueries({ queryKey: ['calibration', machineId] });
      await qc.invalidateQueries({ queryKey: ['drift', machineId] });
    } catch (err) {
      pushToast({
        kind: 'error',
        title: 'Finalization Blocked',
        message: err instanceof Error ? err.message : 'Calibration threshold check failed',
      });
    } finally {
      setCalBusy(false);
    }
  };

  const handleRollbackCalibration = async () => {
    if (!machineId) return;
    setCalBusy(true);
    try {
      await sunoguardApi.rollbackCalibration(machineId);
      pushToast({
        kind: 'info',
        title: 'Calibration Rolled Back',
        message: 'Restored prior calibration overlay or uncalibrated baseline.',
      });
      await qc.invalidateQueries({ queryKey: ['machine', machineId] });
      await qc.invalidateQueries({ queryKey: ['calibration', machineId] });
    } catch (err) {
      pushToast({
        kind: 'error',
        title: 'Rollback Failed',
        message: err instanceof Error ? err.message : 'No active calibration overlay found.',
      });
    } finally {
      setCalBusy(false);
    }
  };

  if (machineQ.error) {
    return <ApiErrorBanner message={machineQ.error.message} onRetry={() => machineQ.refetch()} />;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Link to="/machines" className="mt-1">
            <Button size="sm" variant="outline" aria-label="Back to Machines">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-[26px] font-semibold tracking-tight text-text-primary">
                {machine ? machine.name : 'Loading Machine...'}
              </h1>
              <StatusBadge status={latest ? latest.status : 'Insufficient Data'} />
            </div>
            <div className="mt-1 font-mono text-xs text-text-muted">
              {machine
                ? `${machine.machine_type}/${machine.machine_model_id} · ${machine.location || 'No location'} · Calibration: ${machine.calibration_status}`
                : 'Fetching machine registry entry'}
            </div>
          </div>
        </div>

        <div className="flex gap-2">
          {machine && (
            <Button variant="outline" onClick={() => setEditOpen(true)}>
              <Edit2 className="h-4 w-4" />
              Edit
            </Button>
          )}
          <Link to={`/analysis?machine=${machineId ?? ''}`}>
            <Button>
              <Mic className="h-4 w-4" />
              Analyse Audio
            </Button>
          </Link>
        </div>
      </div>

      {/* Uncalibrated, Drift, and Weak-Scope Caution Banners */}
      {machine && machine.calibration_status !== 'calibrated' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-status-warning/40 bg-status-warning/10 px-4 py-3 text-xs text-status-warning">
          <span>
            <strong>Uncalibrated Machine Warning:</strong> Phone &amp; site audio can drift upward compared to studio training audio. Maintenance alerts remain suppressed until healthy calibration completes.
          </span>
          <Button size="sm" variant="outline" onClick={() => setTab('settings')}>
            Open Calibration Wizard
          </Button>
        </div>
      )}

      {driftQ.data?.recommended_recalibration && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-status-critical/40 bg-status-critical/10 px-4 py-3 text-xs text-status-critical">
          <span>
            <strong>Acoustic Drift Detected (z={driftQ.data.z_score?.toFixed(2) ?? 'N/A'}):</strong>{' '}
            {driftQ.data.reason} Re-calibrate on verified healthy sound after maintenance or mic movement.
          </span>
          <Button size="sm" variant="danger" onClick={() => setTab('settings')}>
            Re-calibrate Now
          </Button>
        </div>
      )}

      {((matchingModel && matchingModel.weak_scope_flags.length > 0) ||
        machine?.machine_type === 'pump') && (
        <div className="rounded-lg border border-border-subtle bg-bg-secondary px-4 py-2.5 text-xs text-text-secondary space-y-1">
          {matchingModel && matchingModel.weak_scope_flags.length > 0 && (
            <div>
              <strong className="text-status-warning">Scope Reliability Notice:</strong>{' '}
              <span className="font-mono">{matchingModel.scope}</span> caveats:{' '}
              <span className="font-mono text-text-primary">
                {matchingModel.weak_scope_flags.join(', ')}
              </span>
              .
            </div>
          )}
          {getScopeWarnings(
            machine?.machine_type,
            machine?.machine_model_id,
            matchingModel?.weak_scope_flags
          ).map((warnText) => (
            <div key={warnText} className="text-status-warning">
              {warnText}
            </div>
          ))}
        </div>
      )}

      {/* 5 Tabs */}
      <div className="flex flex-wrap gap-1 border-b border-border-subtle">
        {(
          [
            { id: 'overview', label: 'Overview' },
            { id: 'history', label: 'Acoustic History' },
            { id: 'reports', label: 'Analysis Reports' },
            { id: 'maintenance', label: 'Maintenance History' },
            { id: 'settings', label: 'Machine Settings & Calibration' },
          ] as { id: DetailTab; label: string }[]
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`border-b-2 px-4 py-2.5 text-xs font-medium transition-colors ${
              tab === t.id
                ? 'border-accent-cyan text-accent-cyan'
                : 'border-transparent text-text-muted hover:text-text-primary'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Overview */}
      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Card>
              <CardContent>
                <div className="text-xs text-text-muted">Current Health Status</div>
                <div className="mt-2">
                  <StatusBadge status={latest ? latest.status : 'Insufficient Data'} />
                </div>
                <div className="mt-2 font-mono text-xs text-text-secondary">
                  Health Index: {latest ? `${latest.health_score.toFixed(1)} / 100` : '—'}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent>
                <div className="text-xs text-text-muted">Latest Anomaly Score</div>
                <div className="mt-1 font-mono text-2xl font-semibold text-text-primary tabular-nums">
                  {latest ? latest.anomaly_score.toFixed(4) : '—'}
                </div>
                <div className="mt-1 font-mono text-[11px] text-text-muted">
                  Warn {latest ? latest.warning_threshold.toFixed(4) : '—'} / Crit{' '}
                  {latest ? latest.critical_threshold.toFixed(4) : '—'}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent>
                <div className="text-xs text-text-muted">Rolling Drift Monitor</div>
                <div className="mt-2">
                  <StatusBadge
                    status={driftQ.data?.drift_detected ? 'Warning' : 'Healthy'}
                  />
                </div>
                <div className="mt-1.5 text-[11px] text-text-secondary">
                  {driftQ.data ? driftQ.data.reason : 'Insufficient evaluations'}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent>
                <div className="text-xs text-text-muted">Total Evaluations</div>
                <div className="mt-1 font-mono text-2xl font-semibold text-accent-cyan tabular-nums">
                  {analyses.length}
                </div>
                <div className="mt-1 text-[11px] text-text-muted">
                  Consecutive anomalies: {machine?.consecutive_anomalous_count ?? 0}
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-6 xl:grid-cols-3">
            <Card className="xl:col-span-2">
              <CardHeader>
                <CardTitle>Historical Anomaly Score Trend</CardTitle>
                <span className="font-mono text-[11px] text-text-muted">
                  {trendData.length} analysis sample(s)
                </span>
              </CardHeader>
              <CardContent>
                {trendData.length === 0 ? (
                  <EmptyState
                    icon={<Activity className="h-5 w-5" />}
                    title="No anomaly trend data yet"
                    description="Run an acoustic evaluation to chart anomaly scores over time."
                  />
                ) : (
                  <div className="h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={trendData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#26364a" />
                        <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} />
                        <YAxis stroke="#94a3b8" fontSize={11} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#121e30',
                            borderColor: '#26364a',
                            fontSize: 12,
                          }}
                        />
                        {latest && (
                          <ReferenceLine
                            y={latest.warning_threshold}
                            stroke="#F59E0B"
                            strokeDasharray="4 4"
                            label={{ value: 'Warning', fill: '#F59E0B', fontSize: 10 }}
                          />
                        )}
                        {latest && (
                          <ReferenceLine
                            y={latest.critical_threshold}
                            stroke="#EF4444"
                            strokeDasharray="4 4"
                            label={{ value: 'Critical', fill: '#EF4444', fontSize: 10 }}
                          />
                        )}
                        <Line
                          type="monotone"
                          dataKey="score"
                          stroke="#22D3EE"
                          strokeWidth={2}
                          dot={{ r: 3 }}
                          name="Anomaly Score"
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Equipment Provenance</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="flex justify-between">
                  <span className="text-text-muted">Facility</span>
                  <span className="text-text-primary">{machine?.facility_name || '—'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-text-muted">Manufacturer</span>
                  <span className="text-text-primary">
                    {String(machine?.metadata?.manufacturer ?? '—')}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-text-muted">OEM Model</span>
                  <span className="text-text-primary">
                    {String(machine?.metadata?.model ?? '—')}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-text-muted">Installed</span>
                  <span className="font-mono text-text-primary">
                    {String(machine?.metadata?.installation_date ?? '—')}
                  </span>
                </div>
                <div className="border-t border-border-subtle pt-3">
                  <div className="text-text-muted">Operational Notes</div>
                  <p className="mt-1 text-text-secondary">
                    {String(
                      machine?.metadata?.operational_notes ??
                        machine?.metadata?.description ??
                        'No operational notes recorded.'
                    )}
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* Tab 2: Acoustic History */}
      {tab === 'history' && (
        <Card>
          <CardHeader>
            <CardTitle>Recording & Analysis Timeline</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {analyses.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  icon={<Activity className="h-5 w-5" />}
                  title="No recordings analysed"
                  description="Captured or uploaded WAV files for this machine will appear chronologically here."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-border-subtle text-[11px] text-text-muted">
                      <th className="px-4 py-3">Timestamp</th>
                      <th className="px-4 py-3">Recording</th>
                      <th className="px-4 py-3">Duration</th>
                      <th className="px-4 py-3">Anomaly Score</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Model</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {analyses.map((a) => (
                      <tr key={a.id} className="hover:bg-bg-elevated/40">
                        <td className="px-4 py-3 font-mono text-[11px] tabular-nums">
                          {formatTimestamp(a.created_at)}
                        </td>
                        <td className="px-4 py-3 font-medium text-text-primary">
                          {a.recording_name || a.recording_id.slice(0, 12)}
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums">
                          {formatDuration(a.duration_s)}
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums">
                          {a.anomaly_score.toFixed(4)}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={a.status} />
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-text-muted">
                          {a.model_version}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Link
                            to={`/reports/${a.id}`}
                            className="font-medium text-accent-cyan hover:underline"
                          >
                            Open Report →
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Tab 3: Analysis Reports */}
      {tab === 'reports' && (
        <div className="grid gap-4 md:grid-cols-2">
          {analyses.map((a) => (
            <Card key={a.id}>
              <CardContent className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-sm text-text-primary">
                      {a.recording_name || `Report ${a.id.slice(0, 8)}`}
                    </div>
                    <div className="font-mono text-[11px] text-text-muted">
                      {formatTimestamp(a.created_at)}
                    </div>
                  </div>
                  <StatusBadge status={a.status} />
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs font-mono">
                  <div>
                    <span className="block text-[10px] text-text-muted">Score</span>
                    {a.anomaly_score.toFixed(4)}
                  </div>
                  <div>
                    <span className="block text-[10px] text-text-muted">Health</span>
                    {a.health_score.toFixed(1)}/100
                  </div>
                  <div>
                    <span className="block text-[10px] text-text-muted">Confidence</span>
                    {a.confidence}
                  </div>
                </div>
                <Link to={`/reports/${a.id}`}>
                  <Button size="sm" variant="outline" className="w-full">
                    Open Full Assessment Report
                  </Button>
                </Link>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Tab 4: Maintenance History */}
      {tab === 'maintenance' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Alert Timeline ({machineAlerts.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {machineAlerts.length === 0 ? (
                <p className="text-xs text-text-muted">No alerts raised for this machine.</p>
              ) : (
                machineAlerts.map((al) => (
                  <div
                    key={al.id}
                    className="rounded-md border border-border-subtle bg-bg-main/60 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <StatusBadge status={al.severity} />
                      <span className="font-mono text-[11px] text-text-muted">
                        {formatTimestamp(al.created_at)}
                      </span>
                    </div>
                    <p className="mt-2 text-text-secondary">{al.message}</p>
                    <div className="mt-1.5 text-[11px] text-text-muted">
                      {al.acknowledged
                        ? `Acknowledged by ${al.acknowledged_by} at ${formatTimestamp(al.acknowledged_at)}`
                        : 'Pending operator acknowledgment'}
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Technician Maintenance Log</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex gap-2">
                <input
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="Log bearing inspection, alignment check, filter swap..."
                  className="h-9 flex-1 rounded-md border border-border-subtle bg-bg-main px-3 text-xs text-text-primary focus:border-accent-cyan focus:outline-none"
                />
                <Button
                  size="sm"
                  onClick={() => {
                    if (!machineId || !noteInput.trim()) return;
                    addMaintenanceNote(machineId, noteInput);
                    setNoteInput('');
                    pushToast({ kind: 'success', title: 'Maintenance Log Added' });
                  }}
                >
                  Save Note
                </Button>
              </div>
              <div className="space-y-2">
                {localNotes.length === 0 ? (
                  <p className="text-xs text-text-muted">No operator notes logged locally yet.</p>
                ) : (
                  localNotes.map((n) => (
                    <div
                      key={n.id}
                      className="rounded border border-border-subtle bg-bg-main/50 p-2.5 text-xs"
                    >
                      <div className="flex justify-between text-[11px] text-text-muted">
                        <span>{n.author}</span>
                        <span className="font-mono">{formatTimestamp(n.createdAt)}</span>
                      </div>
                      <p className="mt-1 text-text-primary">{n.text}</p>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Tab 5: Machine Settings & On-Site Calibration */}
      {tab === 'settings' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Sliders className="h-4 w-4 text-accent-cyan" />
                On-Site Healthy Calibration Workflow (3–5 min)
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <p className="text-text-secondary">
                Smartphone microphones & room acoustics shift log-mel baselines vs MIMII studio arrays. Collect 180–300 seconds of verified healthy audio to calibrate site-specific{' '}
                <code className="font-mono text-accent-cyan">mean_std(1.5, 3.0)</code> alert thresholds without modifying base model weights.
              </p>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] text-text-muted">Mic / Device Label</label>
                  <input
                    value={devicePhone}
                    onChange={(e) => setDevicePhone(e.target.value)}
                    className="h-8 w-full rounded border border-border-subtle bg-bg-main px-2.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-text-muted">Mount Distance (m)</label>
                  <input
                    value={distanceM}
                    onChange={(e) => setDistanceM(e.target.value)}
                    className="h-8 w-full rounded border border-border-subtle bg-bg-main px-2.5 font-mono text-xs"
                  />
                </div>
              </div>

              {!calSessionId ? (
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" disabled={calBusy} onClick={handleStartCalibration}>
                    Start New Calibration Session
                  </Button>
                  {calQ.data?.active_calibration && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={calBusy}
                      onClick={handleRollbackCalibration}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Roll Back Active Calibration
                    </Button>
                  )}
                </div>
              ) : (
                <div className="space-y-3 rounded-md border border-accent-cyan/40 bg-accent-cyan/5 p-3">
                  <div className="flex items-center justify-between font-mono text-[11px]">
                    <span>Session: {calSessionId.slice(0, 8)}...</span>
                    <span>
                      {calClipCount} clips · {calDurationS.toFixed(1)}s / {calMinDurationS.toFixed(1)}s min
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-bg-elevated">
                    <div
                      className="h-full bg-accent-cyan transition-all"
                      style={{
                        width: `${Math.min(100, (calDurationS / Math.max(1, calMinDurationS)) * 100)}%`,
                      }}
                    />
                  </div>
                  <label className="flex items-start gap-2 rounded border border-status-warning/40 bg-status-warning/10 p-2.5 text-[11px] text-status-warning">
                    <input
                      type="checkbox"
                      checked={healthyConfirmed}
                      onChange={(e) => setHealthyConfirmed(e.target.checked)}
                      className="mt-0.5 h-3.5 w-3.5 accent-accent-cyan"
                    />
                    <span>
                      <strong>Verified Healthy Audio Only:</strong> I confirm the clips uploaded in this session contain normal machine operation only (no faults or startup transients).
                    </span>
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <label
                      className={`inline-flex items-center gap-1.5 rounded-md border border-border-subtle bg-bg-secondary px-3 py-1.5 text-xs font-medium ${
                        healthyConfirmed
                          ? 'cursor-pointer hover:border-accent-cyan'
                          : 'cursor-not-allowed opacity-50'
                      }`}
                    >
                      <Upload className="h-3.5 w-3.5" />
                      Upload Healthy WAVs
                      <input
                        type="file"
                        accept=".wav,audio/wav"
                        multiple
                        disabled={!healthyConfirmed || calBusy}
                        className="hidden"
                        onChange={(e) => handleUploadCalClips(e.target.files)}
                      />
                    </label>
                    <Button
                      size="sm"
                      disabled={!calReady || calBusy}
                      onClick={handleFinalizeCalibration}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Finalize Calibration
                    </Button>
                  </div>
                </div>
              )}

              {beforeAfterDiff && (
                <div className="rounded-md border border-status-healthy/40 bg-status-healthy/10 p-3 text-xs space-y-1.5">
                  <div className="font-semibold text-status-healthy">
                    Calibration Applied — Before vs After Thresholds
                  </div>
                  <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
                    <div>
                      <span className="block text-text-muted">Before ({beforeAfterDiff.source})</span>
                      Warn {beforeAfterDiff.beforeWarn?.toFixed(4) ?? '—'} · Crit{' '}
                      {beforeAfterDiff.beforeCrit?.toFixed(4) ?? '—'}
                    </div>
                    <div>
                      <span className="block text-text-muted">After (Site Overlay)</span>
                      Warn {beforeAfterDiff.afterWarn.toFixed(4)} · Crit{' '}
                      {beforeAfterDiff.afterCrit.toFixed(4)}
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Active & Historical Threshold Overlays</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              {calQ.data?.active_calibration ? (
                <div className="rounded-md border border-status-processing/40 bg-status-processing/10 p-3 space-y-1.5">
                  <div className="font-semibold text-status-processing">Active Site Calibration</div>
                  <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
                    <div>Warning: {calQ.data.active_calibration.warning_threshold.toFixed(6)}</div>
                    <div>Critical: {calQ.data.active_calibration.critical_threshold.toFixed(6)}</div>
                    <div>Mean: {calQ.data.active_calibration.baseline_mean.toFixed(6)}</div>
                    <div>Clips: {calQ.data.active_calibration.clip_count} ({calQ.data.active_calibration.total_duration_s.toFixed(1)}s)</div>
                  </div>
                </div>
              ) : (
                <p className="text-text-muted">
                  No site calibration overlay active — using base released `v1.0.0` thresholds (alerts suppressed by default until calibrated).
                </p>
              )}

              {(calQ.data?.history ?? []).length > 0 && (
                <div className="space-y-1.5 pt-2">
                  <div className="text-[11px] font-medium text-text-muted">Calibration History</div>
                  {(calQ.data?.history ?? []).map((h) => (
                    <div
                      key={h.calibration_id}
                      className="flex justify-between rounded border border-border-subtle px-2.5 py-1.5 font-mono text-[11px]"
                    >
                      <span>{formatTimestamp(h.created_at)}</span>
                      <span>warn={h.warning_threshold.toFixed(4)}</span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      <MachineFormModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        editingMachine={machine ?? null}
      />
    </div>
  );
}
