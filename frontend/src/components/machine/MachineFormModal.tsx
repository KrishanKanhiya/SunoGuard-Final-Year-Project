import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Primitives';
import { Modal } from '@/components/ui/Modal';
import { useToastStore } from '@/components/ui/ToastViewport';
import { sunoguardApi } from '@/services/api/sunoguard';
import type { BackendMachineType, Machine, MachineCreatePayload } from '@/types/api';
import { useQueryClient } from '@tanstack/react-query';

const MACHINE_TYPES: {
  value: BackendMachineType;
  label: string;
  supported: boolean;
  note: string;
}[] = [
  {
    value: 'fan',
    label: 'Industrial Fan',
    supported: true,
    note: 'Released v1.0.0 ONNX weights (id_00, id_02, id_04, id_06)',
  },
  {
    value: 'slider',
    label: 'Linear Actuator / Slider',
    supported: true,
    note: 'Released v1.0.0 ONNX weights (id_00, id_02, id_04, id_06)',
  },
  {
    value: 'pump',
    label: 'Water / Process Pump',
    supported: true,
    note: 'Released v1.1.0-pump (0 dB MIMII only; low reliability on id_00, id_02, id_06)',
  },
  {
    value: 'valve',
    label: 'Industrial Valve',
    supported: false,
    note: 'Not supported yet in v1.0.0 (upcoming Phase 7 expansion)',
  },
];

const MODEL_IDS: { id: string; caution?: string }[] = [
  { id: 'id_00', caution: 'fan/id_00 lower clean AUC (~0.82); pump/id_00 low reliability (Healthy does not rule out a fault)' },
  { id: 'id_02', caution: 'pump/id_02 low reliability (Healthy does not rule out a fault)' },
  { id: 'id_04', caution: 'fan/id_04 lower clean AUC; slider/id_04 small validation set (53 clips)' },
  { id: 'id_06', caution: 'slider/id_06 small validation set (53 clips); pump/id_06 low reliability (Healthy does not rule out a fault)' },
];

export function MachineFormModal({
  open,
  onClose,
  editingMachine,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  editingMachine?: Machine | null;
  onSuccess?: (machine: Machine) => void;
}) {
  const qc = useQueryClient();
  const pushToast = useToastStore((s) => s.push);

  const [name, setName] = useState('');
  const [machineType, setMachineType] = useState<BackendMachineType>('fan');
  const [machineModelId, setMachineModelId] = useState('id_02');
  const [location, setLocation] = useState('');
  const [facilityName, setFacilityName] = useState('');
  const [manufacturer, setManufacturer] = useState('');
  const [modelName, setModelName] = useState('');
  const [installDate, setInstallDate] = useState('');
  const [description, setDescription] = useState('');
  const [operationalNotes, setOperationalNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (editingMachine) {
      const md = editingMachine.metadata || {};
      setName(editingMachine.name);
      setMachineType(editingMachine.machine_type);
      setMachineModelId(editingMachine.machine_model_id);
      setLocation(editingMachine.location || '');
      setFacilityName(editingMachine.facility_name || '');
      setManufacturer(String(md.manufacturer ?? ''));
      setModelName(String(md.model ?? ''));
      setInstallDate(String(md.installation_date ?? ''));
      setDescription(String(md.description ?? ''));
      setOperationalNotes(String(md.operational_notes ?? ''));
    } else {
      setName('');
      setMachineType('fan');
      setMachineModelId('id_02');
      setLocation('');
      setFacilityName('');
      setManufacturer('');
      setModelName('');
      setInstallDate('');
      setDescription('');
      setOperationalNotes('');
    }
    setError(null);
  }, [open, editingMachine]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Machine name is required.');
      return;
    }
    if (!editingMachine && machineType === 'valve') {
      setError('Selected machine type is not supported yet. Choose fan, slider, or pump.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const metadata: Record<string, unknown> = {
        ...(editingMachine?.metadata ?? {}),
        ...(manufacturer.trim() ? { manufacturer: manufacturer.trim() } : {}),
        ...(modelName.trim() ? { model: modelName.trim() } : {}),
        ...(installDate ? { installation_date: installDate } : {}),
        ...(description.trim() ? { description: description.trim() } : {}),
        ...(operationalNotes.trim() ? { operational_notes: operationalNotes.trim() } : {}),
      };
      let saved: Machine;
      if (editingMachine) {
        saved = await sunoguardApi.updateMachine(editingMachine.id, {
          name: name.trim(),
          location: location.trim() || null,
          facility_name: facilityName.trim() || null,
          metadata,
        });
        pushToast({ kind: 'success', title: 'Machine Updated', message: saved.name });
      } else {
        const payload: MachineCreatePayload = {
          name: name.trim(),
          machine_type: machineType,
          machine_model_id: machineModelId,
          location: location.trim() || null,
          facility_name: facilityName.trim() || null,
          metadata,
        };
        saved = await sunoguardApi.createMachine(payload);
        pushToast({ kind: 'success', title: 'Machine Registered', message: saved.name });
      }
      await qc.invalidateQueries({ queryKey: ['machines'] });
      await qc.invalidateQueries({ queryKey: ['machine', saved.id] });
      onSuccess?.(saved);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save machine.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingMachine ? `Edit ${editingMachine.name}` : 'Register Monitored Machine'}
      subtitle="Configure machine category, acoustic model scope, and operational provenance."
      maxWidth="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-md border border-status-critical/40 bg-status-critical/10 px-3 py-2 text-xs text-status-critical">
            {error}
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              Machine Name *
            </label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Cooling Exhaust Fan #02"
              className="h-9 w-full rounded-md border border-border-subtle bg-bg-main px-3 text-xs text-text-primary focus:border-accent-cyan focus:outline-none"
              required
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              Machine Category
            </label>
            <select
              value={machineType}
              disabled={Boolean(editingMachine)}
              onChange={(e) => setMachineType(e.target.value as BackendMachineType)}
              className="h-9 w-full rounded-md border border-border-subtle bg-bg-main px-3 text-xs text-text-primary disabled:opacity-60 focus:border-accent-cyan focus:outline-none"
            >
              {MACHINE_TYPES.map((t) => (
                <option key={t.value} value={t.value} disabled={!t.supported}>
                  {t.label} ({t.value}){!t.supported ? ' — Not supported yet' : ''}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-text-muted">
              {MACHINE_TYPES.find((t) => t.value === machineType)?.note}. Valve &amp; pump models are not supported yet in v1.0.0.
            </p>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              Acoustic Scope Identifier
            </label>
            <select
              value={machineModelId}
              disabled={Boolean(editingMachine)}
              onChange={(e) => setMachineModelId(e.target.value)}
              className="h-9 w-full rounded-md border border-border-subtle bg-bg-main px-3 font-mono text-xs text-text-primary disabled:opacity-60 focus:border-accent-cyan focus:outline-none"
            >
              {MODEL_IDS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.id}
                </option>
              ))}
            </select>
            {MODEL_IDS.find((item) => item.id === machineModelId)?.caution && (
              <p className="mt-1 text-[11px] text-status-warning">
                Scope note: {MODEL_IDS.find((item) => item.id === machineModelId)?.caution}.
              </p>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">Location / Bay</label>
            <input
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g. Bay A — HVAC Deck"
              className="h-9 w-full rounded-md border border-border-subtle bg-bg-main px-3 text-xs text-text-primary focus:border-accent-cyan focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">Facility</label>
            <input
              value={facilityName}
              onChange={(e) => setFacilityName(e.target.value)}
              placeholder="e.g. Plant Alpha"
              className="h-9 w-full rounded-md border border-border-subtle bg-bg-main px-3 text-xs text-text-primary focus:border-accent-cyan focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">Manufacturer</label>
            <input
              value={manufacturer}
              onChange={(e) => setManufacturer(e.target.value)}
              placeholder="e.g. eVent Industrial"
              className="h-9 w-full rounded-md border border-border-subtle bg-bg-main px-3 text-xs text-text-primary focus:border-accent-cyan focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">OEM Model</label>
            <input
              value={modelName}
              onChange={(e) => setModelName(e.target.value)}
              placeholder="e.g. HV-400"
              className="h-9 w-full rounded-md border border-border-subtle bg-bg-main px-3 text-xs text-text-primary focus:border-accent-cyan focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              Installation Date
            </label>
            <input
              type="date"
              value={installDate}
              onChange={(e) => setInstallDate(e.target.value)}
              className="h-9 w-full rounded-md border border-border-subtle bg-bg-main px-3 text-xs text-text-primary focus:border-accent-cyan focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">Description</label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Bearing load, RPM, drive coupling..."
              className="h-9 w-full rounded-md border border-border-subtle bg-bg-main px-3 text-xs text-text-primary focus:border-accent-cyan focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              Operational Notes
            </label>
            <textarea
              rows={2}
              value={operationalNotes}
              onChange={(e) => setOperationalNotes(e.target.value)}
              placeholder="Fixed microphone mounting distance, duty cycle, ambient noise notes..."
              className="w-full rounded-md border border-border-subtle bg-bg-main px-3 py-2 text-xs text-text-primary focus:border-accent-cyan focus:outline-none"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-border-subtle pt-4">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting ? 'Saving...' : editingMachine ? 'Save Changes' : 'Register Machine'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
