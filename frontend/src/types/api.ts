import type { components } from '@/services/api/generated';

type Schemas = components['schemas'];

export type BackendMachineType = Schemas['MachineCreateRequest']['machine_type'];
export type SupportedReleaseMachineType = 'fan' | 'slider';
export type SupportedReleaseModelId = 'id_00' | 'id_02' | 'id_04' | 'id_06';

export type MachineDisplayCategory =
  | 'Industrial Fan'
  | 'Linear Actuator / Slider'
  | 'Industrial Valve'
  | 'Water / Process Pump';

export type HealthStatus = Schemas['AnalyzeResponse']['status'];

export type CalibrationSummary = Schemas['CalibrationSummary'];

export type Machine = Omit<Schemas['MachineResponse'], 'machine_type'> & {
  machine_type: BackendMachineType;
};

export type MachineCreatePayload = Schemas['MachineCreateRequest'];
export type MachineUpdatePayload = Schemas['MachineUpdateRequest'];
export type ModelInfo = Schemas['ModelInfoResponse'];
export type AnalyzeResult = Schemas['AnalyzeResponse'];
export type AnalysisRecord = Schemas['AnalysisDetailResponse'];
export type HistoryItem = Schemas['HistoryItem'];
export type HistoryResponse = Schemas['HistoryResponse'];
export type AlertRecord = Schemas['AlertResponse'];
export type CalibrationStartResponse = Schemas['CalibrationStartResponse'];
export type CalibrationClipResponse = Schemas['CalibrationClipResponse'];
export type CalibrationFinalizeResponse = Schemas['CalibrationFinalizeResponse'];
export type CalibrationStatusResponse = Schemas['CalibrationStatusResponse'];
export type DriftStatus = Schemas['DriftStatusResponse'];
export type HealthCheck = Schemas['HealthResponse'];
export type ReadyStatus = Schemas['ReadyResponse'];

export interface FrequencyBin {
  freqHz: number;
  magnitudeDb: number;
}

export interface ExtractedAudioFeatures {
  sampleRate: number;
  durationS: number;
  nSamples: number;
  rmsEnergy: number;
  zeroCrossingRate: number;
  spectralCentroidHz: number;
  spectralBandwidthHz: number;
  spectralRolloffHz: number;
  peakAmplitude: number;
  spectrogramDb: Float32Array[]; // frames x freqBins
  maxFreqHz: number;
  rmsEnvelope: number[];
  frequencySpectrum: FrequencyBin[];
}
