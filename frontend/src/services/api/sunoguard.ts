import { MOCKS_ENABLED_BY_ENV, useAppStore } from '@/stores/useAppStore';
import type {
  AlertRecord,
  AnalysisRecord,
  AnalyzeResult,
  CalibrationClipResponse,
  CalibrationFinalizeResponse,
  CalibrationStartResponse,
  CalibrationStatusResponse,
  DriftStatus,
  HealthCheck,
  HistoryResponse,
  Machine,
  MachineCreatePayload,
  MachineUpdatePayload,
  ModelInfo,
  ReadyStatus,
} from '@/types/api';

import { apiFetch, uploadWithProgress } from './client';
import { demoAdapter } from './demoAdapter';

const isDemo = () => MOCKS_ENABLED_BY_ENV && useAppStore.getState().demoMode;

export const sunoguardApi = {
  getHealth: () =>
    isDemo()
      ? demoAdapter.getHealth()
      : apiFetch<HealthCheck>('/v1/health', { skipUnauthorizedHook: true }),

  getReady: () =>
    isDemo()
      ? demoAdapter.getReady()
      : apiFetch<ReadyStatus>('/v1/ready', { skipUnauthorizedHook: true }),

  listModels: () => (isDemo() ? demoAdapter.listModels() : apiFetch<ModelInfo[]>('/v1/models')),

  listMachines: () => (isDemo() ? demoAdapter.listMachines() : apiFetch<Machine[]>('/v1/machines')),

  getMachine: (id: string) =>
    isDemo() ? demoAdapter.getMachine(id) : apiFetch<Machine>(`/v1/machines/${id}`),

  createMachine: (payload: MachineCreatePayload) =>
    isDemo()
      ? demoAdapter.createMachine(payload)
      : apiFetch<Machine>('/v1/machines', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),

  updateMachine: (id: string, payload: MachineUpdatePayload) =>
    isDemo()
      ? demoAdapter.updateMachine(id, payload)
      : apiFetch<Machine>(`/v1/machines/${id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        }),

  deleteMachine: (id: string) =>
    isDemo()
      ? demoAdapter.deleteMachine(id)
      : apiFetch<void>(`/v1/machines/${id}`, { method: 'DELETE' }),

  getMachineHistory: (id: string, limit = 50, offset = 0) =>
    isDemo()
      ? demoAdapter.getMachineHistory(id)
      : apiFetch<HistoryResponse>(`/v1/machines/${id}/history?limit=${limit}&offset=${offset}`),

  listAnalyses: (params?: { machineId?: string; status?: string; limit?: number; offset?: number }) => {
    if (isDemo()) return demoAdapter.listAnalyses(params?.machineId);
    const qs = new URLSearchParams();
    if (params?.machineId) qs.set('machine_id', params.machineId);
    if (params?.status) qs.set('status', params.status);
    if (params?.limit !== undefined) qs.set('limit', String(params.limit));
    if (params?.offset !== undefined) qs.set('offset', String(params.offset));
    const q = qs.toString();
    return apiFetch<AnalysisRecord[]>(`/v1/analyses${q ? `?${q}` : ''}`);
  },

  getAnalysis: (id: string) =>
    isDemo() ? demoAdapter.getAnalysis(id) : apiFetch<AnalysisRecord>(`/v1/analyses/${id}`),

  analyzeAudio: (
    params: {
      machineId: string;
      file: File;
      notes?: string;
      modelScope?: string;
      analysisMode?: string;
    },
    opts?: { onProgress?: (pct: number) => void; signal?: AbortSignal }
  ) => {
    if (isDemo()) {
      return demoAdapter.analyzeWav(params.machineId, params.file);
    }
    const fd = new FormData();
    fd.append('machine_id', params.machineId);
    fd.append(
      'device_info_json',
      JSON.stringify({
        filename: params.file.name,
        notes: params.notes || undefined,
        requested_mode: params.analysisMode || undefined,
        selected_model: params.modelScope || undefined,
      })
    );
    fd.append('file', params.file, params.file.name);
    return uploadWithProgress<AnalyzeResult>('/v1/analyze', fd, opts);
  },

  listAlerts: (params?: { acknowledged?: boolean; machineId?: string }) => {
    if (isDemo()) return demoAdapter.listAlerts();
    const qs = new URLSearchParams();
    if (params?.acknowledged !== undefined) qs.set('acknowledged', String(params.acknowledged));
    if (params?.machineId) qs.set('machine_id', params.machineId);
    const q = qs.toString();
    return apiFetch<AlertRecord[]>(`/v1/alerts${q ? `?${q}` : ''}`);
  },

  ackAlert: (alertId: string, acknowledgedBy: string) =>
    isDemo()
      ? demoAdapter.ackAlert(alertId, acknowledgedBy)
      : apiFetch<AlertRecord>(`/v1/alerts/${alertId}/ack`, {
          method: 'POST',
          body: JSON.stringify({ acknowledged_by: acknowledgedBy }),
        }),

  getCalibrationStatus: (machineId: string) =>
    isDemo()
      ? demoAdapter.getCalibrationStatus(machineId)
      : apiFetch<CalibrationStatusResponse>(`/v1/machines/${machineId}/calibration`),

  startCalibration: (machineId: string, deviceMetadata: Record<string, unknown>) =>
    apiFetch<CalibrationStartResponse>(`/v1/machines/${machineId}/calibration/start`, {
      method: 'POST',
      body: JSON.stringify({ device_metadata: deviceMetadata }),
    }),

  uploadCalibrationClip: (
    machineId: string,
    sessionId: string,
    file: File,
    onProgress?: (pct: number) => void,
    signal?: AbortSignal
  ) => {
    const fd = new FormData();
    fd.append('session_id', sessionId);
    fd.append('label', 'healthy');
    fd.append('file', file, file.name);
    return uploadWithProgress<CalibrationClipResponse>(
      `/v1/machines/${machineId}/calibration/clips`,
      fd,
      { onProgress, signal }
    );
  },

  finalizeCalibration: (machineId: string, sessionId?: string) =>
    apiFetch<CalibrationFinalizeResponse>(`/v1/machines/${machineId}/calibration/finalize`, {
      method: 'POST',
      body: JSON.stringify({ session_id: sessionId ?? null }),
    }),

  rollbackCalibration: (machineId: string) =>
    apiFetch<CalibrationStatusResponse>(`/v1/machines/${machineId}/calibration/rollback`, {
      method: 'POST',
    }),

  getDriftStatus: (machineId: string) =>
    isDemo()
      ? demoAdapter.getDrift(machineId)
      : apiFetch<DriftStatus>(`/v1/machines/${machineId}/drift`),
};
