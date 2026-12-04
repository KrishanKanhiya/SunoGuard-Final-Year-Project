import { useQuery } from '@tanstack/react-query';
import { sunoguardApi } from '@/services/api/sunoguard';
import { MOCKS_ENABLED_BY_ENV, useAppStore } from '@/stores/useAppStore';

export function useHealthQuery() {
  const { apiBaseUrl, demoMode, pollingIntervalMs } = useAppStore();
  const activeDemo = MOCKS_ENABLED_BY_ENV && demoMode;
  return useQuery({
    queryKey: ['health', apiBaseUrl, activeDemo],
    queryFn: () => sunoguardApi.getHealth(),
    refetchInterval: activeDemo ? false : pollingIntervalMs,
    retry: 1,
  });
}

export function useReadyQuery() {
  const { apiBaseUrl, demoMode, pollingIntervalMs } = useAppStore();
  const activeDemo = MOCKS_ENABLED_BY_ENV && demoMode;
  return useQuery({
    queryKey: ['ready', apiBaseUrl, activeDemo],
    queryFn: () => sunoguardApi.getReady(),
    refetchInterval: activeDemo ? false : pollingIntervalMs,
    retry: 1,
  });
}

export function useModelsQuery() {
  const { apiBaseUrl, demoMode } = useAppStore();
  const activeDemo = MOCKS_ENABLED_BY_ENV && demoMode;
  return useQuery({
    queryKey: ['models', apiBaseUrl, activeDemo],
    queryFn: () => sunoguardApi.listModels(),
    retry: 1,
  });
}

export function useMachinesQuery() {
  const { apiBaseUrl, demoMode, pollingIntervalMs } = useAppStore();
  const activeDemo = MOCKS_ENABLED_BY_ENV && demoMode;
  return useQuery({
    queryKey: ['machines', apiBaseUrl, activeDemo],
    queryFn: () => sunoguardApi.listMachines(),
    refetchInterval: activeDemo ? false : pollingIntervalMs,
    retry: 1,
  });
}

export function useMachineQuery(machineId: string | undefined) {
  const { apiBaseUrl, demoMode } = useAppStore();
  const activeDemo = MOCKS_ENABLED_BY_ENV && demoMode;
  return useQuery({
    queryKey: ['machine', machineId, apiBaseUrl, activeDemo],
    queryFn: () => sunoguardApi.getMachine(machineId!),
    enabled: Boolean(machineId),
    retry: 1,
  });
}

export function useAnalysesQuery(machineId?: string, statusFilter?: string) {
  const { apiBaseUrl, demoMode, pollingIntervalMs } = useAppStore();
  const activeDemo = MOCKS_ENABLED_BY_ENV && demoMode;
  return useQuery({
    queryKey: ['analyses', machineId ?? 'all', statusFilter ?? 'all', apiBaseUrl, activeDemo],
    queryFn: () =>
      sunoguardApi.listAnalyses({
        machineId,
        status: statusFilter && statusFilter !== 'all' ? statusFilter : undefined,
        limit: 200,
      }),
    refetchInterval: activeDemo ? false : pollingIntervalMs,
    retry: 1,
  });
}

export function useAnalysisQuery(analysisId: string | undefined) {
  const { apiBaseUrl, demoMode } = useAppStore();
  const activeDemo = MOCKS_ENABLED_BY_ENV && demoMode;
  return useQuery({
    queryKey: ['analysis', analysisId, apiBaseUrl, activeDemo],
    queryFn: () => sunoguardApi.getAnalysis(analysisId!),
    enabled: Boolean(analysisId),
    retry: 1,
  });
}

export function useMachineHistoryQuery(
  machineId: string | undefined,
  limit = 50,
  offset = 0
) {
  const { apiBaseUrl, demoMode } = useAppStore();
  const activeDemo = MOCKS_ENABLED_BY_ENV && demoMode;
  return useQuery({
    queryKey: ['history', machineId, limit, offset, apiBaseUrl, activeDemo],
    queryFn: () => sunoguardApi.getMachineHistory(machineId!, limit, offset),
    enabled: Boolean(machineId),
    retry: 1,
  });
}

export function useAlertsQuery(acknowledged?: boolean) {
  const { apiBaseUrl, demoMode, pollingIntervalMs } = useAppStore();
  const activeDemo = MOCKS_ENABLED_BY_ENV && demoMode;
  return useQuery({
    queryKey: ['alerts', acknowledged ?? 'all', apiBaseUrl, activeDemo],
    queryFn: () => sunoguardApi.listAlerts(acknowledged === undefined ? undefined : { acknowledged }),
    refetchInterval: activeDemo ? false : pollingIntervalMs,
    retry: 1,
  });
}

export function useCalibrationStatusQuery(machineId: string | undefined) {
  const { apiBaseUrl, demoMode } = useAppStore();
  const activeDemo = MOCKS_ENABLED_BY_ENV && demoMode;
  return useQuery({
    queryKey: ['calibration', machineId, apiBaseUrl, activeDemo],
    queryFn: () => sunoguardApi.getCalibrationStatus(machineId!),
    enabled: Boolean(machineId),
    retry: 1,
  });
}

export function useDriftQuery(machineId: string | undefined) {
  const { apiBaseUrl, demoMode } = useAppStore();
  const activeDemo = MOCKS_ENABLED_BY_ENV && demoMode;
  return useQuery({
    queryKey: ['drift', machineId, apiBaseUrl, activeDemo],
    queryFn: () => sunoguardApi.getDriftStatus(machineId!),
    enabled: Boolean(machineId),
    retry: 1,
  });
}
