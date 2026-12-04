import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Edit2, Mic, Plus, Server, Trash2 } from 'lucide-react';
import { MachineFormModal } from '@/components/machine/MachineFormModal';
import {
  ApiErrorBanner,
  Button,
  Card,
  CardContent,
  EmptyState,
  Skeleton,
  StatusBadge,
} from '@/components/ui/Primitives';
import { Modal } from '@/components/ui/Modal';
import { useToastStore } from '@/components/ui/ToastViewport';
import { useAnalysesQuery, useMachinesQuery } from '@/hooks/useSunoGuardData';
import { formatRelativeTime } from '@/lib/utils';
import { sunoguardApi } from '@/services/api/sunoguard';
import type { AnalysisRecord, Machine } from '@/types/api';
import { useQueryClient } from '@tanstack/react-query';

export function MachinesPage() {
  const qc = useQueryClient();
  const pushToast = useToastStore((s) => s.push);
  const machinesQ = useMachinesQuery();
  const analysesQ = useAnalysesQuery();

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Machine | null>(null);
  const [deleting, setDeleting] = useState<Machine | null>(null);
  const [busyDelete, setBusyDelete] = useState(false);

  const latestByMachine = useMemo(() => {
    const map = new Map<string, AnalysisRecord>();
    for (const a of analysesQ.data ?? []) {
      const prev = map.get(a.machine_id);
      if (!prev || new Date(a.created_at) > new Date(prev.created_at)) {
        map.set(a.machine_id, a);
      }
    }
    return map;
  }, [analysesQ.data]);

  const handleDelete = async () => {
    if (!deleting) return;
    setBusyDelete(true);
    try {
      await sunoguardApi.deleteMachine(deleting.id);
      pushToast({ kind: 'success', title: 'Machine Deleted', message: deleting.name });
      await qc.invalidateQueries({ queryKey: ['machines'] });
      await qc.invalidateQueries({ queryKey: ['analyses'] });
      setDeleting(null);
    } catch (err) {
      pushToast({
        kind: 'error',
        title: 'Delete Failed',
        message: err instanceof Error ? err.message : 'Unable to delete machine.',
      });
    } finally {
      setBusyDelete(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-semibold tracking-tight text-text-primary">
            Machine Registry
          </h1>
          <p className="mt-1 text-[13px] text-text-secondary">
            Register monitored assets, inspect calibration status, and manage equipment profiles.
          </p>
        </div>
        <Button
          onClick={() => {
            setEditing(null);
            setFormOpen(true);
          }}
        >
          <Plus className="h-4 w-4" />
          Add Machine
        </Button>
      </div>

      {machinesQ.error && (
        <ApiErrorBanner message={machinesQ.error.message} onRetry={() => machinesQ.refetch()} />
      )}

      {machinesQ.isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-48 w-full" />
          ))}
        </div>
      ) : (machinesQ.data ?? []).length === 0 ? (
        <EmptyState
          icon={<Server className="h-6 w-6" />}
          title="No machines registered"
          description="Create your first machine profile to attach recordings, calibration overlays, and anomaly alerts."
          action={
            <Button onClick={() => setFormOpen(true)}>
              <Plus className="h-4 w-4" /> Add Machine
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {(machinesQ.data ?? []).map((m) => {
            const latest = latestByMachine.get(m.id);
            const displayHealth = latest ? latest.status : 'Insufficient Data';
            return (
              <Card key={m.id} className="flex flex-col justify-between">
                <CardContent className="space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link
                        to={`/machines/${m.id}`}
                        className="block truncate text-base font-semibold text-text-primary hover:text-accent-cyan"
                      >
                        {m.name}
                      </Link>
                      <div className="mt-0.5 font-mono text-[11px] text-text-muted">
                        {m.machine_type}/{m.machine_model_id} · {m.location || 'No location'}
                      </div>
                    </div>
                    <StatusBadge status={displayHealth} />
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-md border border-border-subtle bg-bg-main/60 p-3 text-xs">
                    <div>
                      <div className="text-[11px] text-text-muted">Latest Score</div>
                      <div className="mt-0.5 font-mono font-semibold tabular-nums text-text-primary">
                        {latest ? latest.anomaly_score.toFixed(4) : '—'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-text-muted">Calibration</div>
                      <div className="mt-0.5 capitalize text-text-secondary">
                        {m.calibration_status}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-text-muted">Last Run</div>
                      <div className="mt-0.5 font-mono text-[11px] tabular-nums text-text-secondary">
                        {latest ? formatRelativeTime(latest.created_at) : 'Never'}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-border-subtle pt-3">
                    <div className="flex gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={`Edit ${m.name}`}
                        onClick={() => {
                          setEditing(m);
                          setFormOpen(true);
                        }}
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={`Delete ${m.name}`}
                        onClick={() => setDeleting(m)}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-status-critical" />
                      </Button>
                    </div>
                    <div className="flex gap-2">
                      <Link to={`/analysis?machine=${m.id}`}>
                        <Button size="sm" variant="secondary">
                          <Mic className="h-3.5 w-3.5" />
                          Analyse
                        </Button>
                      </Link>
                      <Link to={`/machines/${m.id}`}>
                        <Button size="sm" variant="outline">
                          Profile
                        </Button>
                      </Link>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <MachineFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        editingMachine={editing}
      />

      <Modal
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title="Confirm Machine Deletion"
        subtitle="This permanently removes the machine and cascades its persisted recordings, analyses, alerts, and calibration history."
      >
        <div className="space-y-4">
          <p className="text-xs text-text-secondary">
            Are you sure you want to delete <strong className="text-text-primary">{deleting?.name}</strong>?
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button variant="danger" disabled={busyDelete} onClick={handleDelete}>
              {busyDelete ? 'Deleting...' : 'Delete Permanently'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
