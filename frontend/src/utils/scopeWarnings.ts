/** Shared scope reliability and dataset limitation notices (pump vs fan/slider). */

export const PUMP_DATASET_DISCLAIMER =
  'Tested only on MIMII 0 dB recordings. Not validated on real phones or other pumps.';

export const PUMP_LOW_RELIABILITY_WARNING =
  'Low reliability scope: a Healthy result does not rule out a fault.';

export const PUMP_LOW_RELIABILITY_IDS = new Set(['id_00', 'id_02', 'id_06']);

export function getScopeWarnings(
  machineType?: string | null,
  machineModelId?: string | null,
  weakScopeFlags: readonly string[] = []
): string[] {
  const warnings: string[] = [];
  if (machineType === 'pump') {
    warnings.push(PUMP_DATASET_DISCLAIMER);
    if (
      (machineModelId && PUMP_LOW_RELIABILITY_IDS.has(machineModelId)) ||
      weakScopeFlags.includes('low_reliability')
    ) {
      warnings.push(PUMP_LOW_RELIABILITY_WARNING);
    }
  }
  return warnings;
}
