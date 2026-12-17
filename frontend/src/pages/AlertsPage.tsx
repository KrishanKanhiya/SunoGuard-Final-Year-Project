import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCheck, MessageSquarePlus } from 'lucide-react';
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
import { useAlertsQuery, useAnalysesQuery, useMachinesQuery } from '@/hooks/useSunoGuardData';
import { formatTimestamp } from '@/lib/utils';
import { sunoguardApi } from '@/services/api/sunoguard';
import { useAppStore } from '@/stores/useAppStore';
import { useQueryClient } from '@tanstack/react-query';

export function AlertsPage() {
  const qc = useQueryClient();
  const pushToast = useToastStore((s) => s.push);
  const { operatorName, maintenanceNotes, addMaintenanceNote } = useAppStore();

  const [severityFilter, setSeverityFilter] = useState('all');
  const [ackFilter, setAckFilter] = useState<'all' | 'open' | 'acked'>('all');
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  const alertsQ = useAlertsQuery();
  const machinesQ = useMachinesQuery();
  const analysesQ = useAnalysesQuery();
  const unreadCount = useMemo(
    () => (alertsQ.data ?? []).filter((al) => !al.acknowledged).length,
    [alertsQ.data]
  );

  const machineMap = useMemo(
    () => new Map((machinesQ.data ?? []).map((m) => [m.id, m])),
    [machinesQ.data]
  );
  const analysisMap = useMemo(
    () => new Map((analysesQ.data ?? []).map((a) => [a.id, a])),
    [analysesQ.data]
  );

  const filtered = useMemo(() => {
    return (alertsQ.data ?? []).filter((al) => {
      if (severityFilter !== 'all' && al.severity !== severityFilter) return false;
      if (ackFilter === 'open' && al.acknowledged) return false;
      if (ackFilter === 'acked' && !al.acknowledged) return false;
      return true;
    });
  }, [alertsQ.data, severityFilter, ackFilter]);

  const handleAck = async (alertId: string, resolved = false) => {
    const actor = resolved ? `${operatorName} (Resolved)` : operatorName;
    const prevSnapshots = qc.getQueriesData<typeof alertsQ.data>({ queryKey: ['alerts'] });
    qc.setQueriesData<typeof alertsQ.data>({ queryKey: ['alerts'] }, (old) =>
      old?.map((al) =>
        al.id === alertId
          ? {
              ...al,
              acknowledged: true,
              acknowledged_by: actor,
              acknowledged_at: new Date().toISOString(),
            }
          : al
      )
    );
    try {
      await sunoguardApi.ackAlert(alertId, actor);
      pushToast({
        kind: 'success',
        title: resolved ? 'Alert Marked Resolved' : 'Alert Acknowledged',
      });
    } catch (err) {
      for (const [key, data] of prevSnapshots) {
        qc.setQueryData(key, data);
      }
      pushToast({
        kind: 'error',
        title: 'Ack Failed — Reverted',
        message: err instanceof Error ? err.message : 'Unable to acknowledge alert.',
      });
    } finally {
      await qc.invalidateQueries({ queryKey: ['alerts'] });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-semibold tracking-tight text-text-primary">
            Maintenance Alerts
          </h1>
          <p className="mt-1 text-[13px] text-text-secondary">
            Debounced Warning and Critical anomaly alerts raised on calibrated machines.
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-md border border-border-subtle bg-bg-secondary px-3 py-1.5 text-xs">
          <span className="text-text-muted">Unread Alerts:</span>
          <span className="font-mono font-semibold text-status-warning tabular-nums">
            {unreadCount}
          </span>
        </div>
      </div>

      {alertsQ.error && (
        <ApiErrorBanner message={alertsQ.error.message} onRetry={() => alertsQ.refetch()} />
      )}

      <Card>
        <CardHeader className="flex-wrap gap-3">
          <CardTitle>Alert Queue ({filtered.length})</CardTitle>
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Filter by severity"
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
              className="h-8 rounded-md border border-border-subtle bg-bg-main px-2.5 text-xs"
            >
              <option value="all">All Severities</option>
              <option value="Warning">Warning</option>
              <option value="Critical">Critical</option>
            </select>
            <select
              aria-label="Filter by acknowledgment status"
              value={ackFilter}
              onChange={(e) => setAckFilter(e.target.value as 'all' | 'open' | 'acked')}
              className="h-8 rounded-md border border-border-subtle bg-bg-main px-2.5 text-xs"
            >
              <option value="all">All States</option>
              <option value="open">Pending Review</option>
              <option value="acked">Acknowledged / Resolved</option>
            </select>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {filtered.length === 0 ? (
            <EmptyState
              icon={<AlertTriangle className="h-6 w-6" />}
              title="No matching maintenance alerts"
              description="Alerts trigger after consecutive anomalous detections on calibrated machines."
            />
          ) : (
            filtered.map((al) => {
              const machine = machineMap.get(al.machine_id);
              const analysis = analysisMap.get(al.analysis_id);
              const alertNotes = maintenanceNotes.filter((n) => n.targetId === al.id);
              return (
                <div
                  key={al.id}
                  className="rounded-lg border border-border-subtle bg-bg-main/60 p-4 text-xs space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge status={al.severity} />
                        <Link
                          to={`/machines/${al.machine_id}`}
                          className="text-sm font-semibold text-text-primary hover:text-accent-cyan"
                        >
                          {machine?.name || al.machine_id.slice(0, 12)}
                        </Link>
                        <span className="font-mono text-[11px] text-text-muted">
                          Alert #{al.id.slice(0, 8)}
                        </span>
                      </div>
                      <p className="text-text-secondary">{al.message}</p>
                    </div>
                    <div className="text-right font-mono text-[11px] text-text-muted">
                      <div>{formatTimestamp(al.created_at)}</div>
                      {analysis && (
                        <div className="mt-0.5 text-text-primary">
                          Score: {analysis.anomaly_score.toFixed(4)}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Operator Note Input */}
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      value={noteDrafts[al.id] || ''}
                      onChange={(e) =>
                        setNoteDrafts((d) => ({ ...d, [al.id]: e.target.value }))
                      }
                      placeholder="Add maintenance observation or action taken..."
                      className="h-8 flex-1 min-w-[200px] rounded border border-border-subtle bg-bg-secondary px-2.5 text-xs"
                    />
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        const txt = noteDrafts[al.id] || '';
                        if (!txt.trim()) return;
                        addMaintenanceNote(al.id, txt);
                        setNoteDrafts((d) => ({ ...d, [al.id]: '' }));
                        pushToast({ kind: 'success', title: 'Alert Note Recorded' });
                      }}
                    >
                      <MessageSquarePlus className="h-3.5 w-3.5" /> Add Note
                    </Button>
                  </div>

                  {alertNotes.length > 0 && (
                    <div className="space-y-1 border-l-2 border-accent-cyan/40 pl-3">
                      {alertNotes.map((n) => (
                        <div key={n.id} className="text-[11px] text-text-secondary">
                          <span className="font-semibold text-text-primary">{n.author}:</span>{' '}
                          {n.text}{' '}
                          <span className="font-mono text-text-muted">
                            ({formatTimestamp(n.createdAt)})
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-2.5">
                    <span className="text-[11px] text-text-muted">
                      {al.acknowledged
                        ? `Handled by ${al.acknowledged_by} · ${formatTimestamp(al.acknowledged_at)}`
                        : 'Status: Open — requires technician inspection'}
                    </span>
                    <div className="flex gap-2">
                      <Link to={`/reports/${al.analysis_id}`}>
                        <Button size="sm" variant="outline">
                          View Related Analysis
                        </Button>
                      </Link>
                      {!al.acknowledged && (
                        <>
                          <Button size="sm" variant="secondary" onClick={() => handleAck(al.id, false)}>
                            <CheckCheck className="h-3.5 w-3.5" /> Acknowledge
                          </Button>
                          <Button size="sm" onClick={() => handleAck(al.id, true)}>
                            Mark Resolved
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
}
