import type {
  AlertRecord,
  AnalysisDetailResponseLike,
  AnalyzeResult,
  CalibrationStatusResponse,
  DriftStatus,
  HealthCheck,
  HistoryResponse,
  Machine,
  MachineCreatePayload,
  MachineUpdatePayload,
  ModelInfo,
  ReadyStatus,
} from './typesBridge';

const now = Date.now();
const isoAgo = (minutes: number) => new Date(now - minutes * 60_000).toISOString();

const DEMO_MACHINES: Machine[] = [
  {
    id: 'demo-m-fan-02',
    name: '[DEMO] Cooling Tower Exhaust Fan #2',
    machine_type: 'fan',
    machine_model_id: 'id_02',
    location: 'Bay A — HVAC Deck',
    facility_name: 'Plant Alpha (Demo Mode)',
    metadata: { manufacturer: 'eVent Industrial', model: 'HV-400', rpm: 1480 },
    calibration_status: 'calibrated',
    consecutive_anomalous_count: 0,
    active_calibration: {
      calibration_id: 'demo-cal-01',
      method: 'mean_std',
      baseline_mean: 0.0884,
      baseline_std: 0.0042,
      baseline_median: 0.0879,
      warning_threshold: 0.0947,
      critical_threshold: 0.101,
      clip_count: 20,
      total_duration_s: 200.0,
      device_metadata: { phone: 'Demo Virtual Rig', distance_m: 0.5 },
      created_at: isoAgo(1440),
    },
    created_at: isoAgo(4320),
    updated_at: isoAgo(18),
  },
  {
    id: 'demo-m-fan-04',
    name: '[DEMO] Chiller Blower Fan #4',
    machine_type: 'fan',
    machine_model_id: 'id_04',
    location: 'Utility Wing B',
    facility_name: 'Plant Alpha (Demo Mode)',
    metadata: { manufacturer: 'NordVent', model: 'NV-220', rpm: 1750 },
    calibration_status: 'calibrated',
    consecutive_anomalous_count: 3,
    active_calibration: {
      calibration_id: 'demo-cal-02',
      method: 'mean_std',
      baseline_mean: 0.1021,
      baseline_std: 0.0085,
      baseline_median: 0.1014,
      warning_threshold: 0.1149,
      critical_threshold: 0.1276,
      clip_count: 19,
      total_duration_s: 190.0,
      device_metadata: { phone: 'Demo Mobile Capture', distance_m: 0.6 },
      created_at: isoAgo(2880),
    },
    created_at: isoAgo(7200),
    updated_at: isoAgo(7),
  },
  {
    id: 'demo-m-slider-00',
    name: '[DEMO] CNC Linear Transfer Actuator #1',
    machine_type: 'slider',
    machine_model_id: 'id_00',
    location: 'Machining Line 3',
    facility_name: 'Plant Alpha (Demo Mode)',
    metadata: { manufacturer: 'THK Precision', model: 'KR-46' },
    calibration_status: 'calibrated',
    consecutive_anomalous_count: 1,
    active_calibration: null,
    created_at: isoAgo(5760),
    updated_at: isoAgo(45),
  },
  {
    id: 'demo-m-fan-00',
    name: '[DEMO] Cleanroom Booster Fan #0',
    machine_type: 'fan',
    machine_model_id: 'id_00',
    location: 'Lab Corridor C',
    facility_name: 'Plant Alpha (Demo Mode)',
    metadata: { note: 'Uncalibrated baseline awaiting 3-5 min capture' },
    calibration_status: 'uncalibrated',
    consecutive_anomalous_count: 0,
    active_calibration: null,
    created_at: isoAgo(300),
    updated_at: isoAgo(120),
  },
];

let demoMachinesState = structuredClone(DEMO_MACHINES);

const DEMO_ANALYSES: AnalysisDetailResponseLike[] = [
  {
    id: 'demo-an-01',
    recording_id: 'demo-rec-01',
    machine_id: 'demo-m-fan-04',
    machine_name: '[DEMO] Chiller Blower Fan #4',
    machine_type: 'fan',
    machine_model_id: 'id_04',
    recording_name: 'chiller_fan4_morning_check.wav',
    model_version: 'v1.0.0-fan-id_04',
    anomaly_score: 0.1412,
    health_score: 21.4,
    status: 'Critical',
    warning_threshold: 0.1149,
    critical_threshold: 0.1276,
    calibration_state: 'calibrated',
    confidence: 'standard',
    duration_s: 10.0,
    latency_ms: 58.6,
    per_frame_errors: Array.from({ length: 64 }, (_, i) =>
      Number((0.11 + 0.04 * Math.sin(i / 4) ** 2 + (i > 40 ? 0.03 : 0)).toFixed(5))
    ),
    created_at: isoAgo(7),
  },
  {
    id: 'demo-an-02',
    recording_id: 'demo-rec-02',
    machine_id: 'demo-m-slider-00',
    machine_name: '[DEMO] CNC Linear Transfer Actuator #1',
    machine_type: 'slider',
    machine_model_id: 'id_00',
    recording_name: 'line3_slider_cycle_42.wav',
    model_version: 'v1.0.0-slider-id_00',
    anomaly_score: 0.1194,
    health_score: 64.2,
    status: 'Warning',
    warning_threshold: 0.115,
    critical_threshold: 0.142,
    calibration_state: 'calibrated',
    confidence: 'standard',
    duration_s: 10.0,
    latency_ms: 61.3,
    per_frame_errors: Array.from({ length: 64 }, (_, i) =>
      Number((0.08 + (i === 28 || i === 29 ? 0.09 : 0.015 * Math.cos(i))).toFixed(5))
    ),
    created_at: isoAgo(45),
  },
  {
    id: 'demo-an-03',
    recording_id: 'demo-rec-03',
    machine_id: 'demo-m-fan-02',
    machine_name: '[DEMO] Cooling Tower Exhaust Fan #2',
    machine_type: 'fan',
    machine_model_id: 'id_02',
    recording_name: 'bayA_fan2_steady.wav',
    model_version: 'v1.0.0-fan-id_02',
    anomaly_score: 0.0861,
    health_score: 96.8,
    status: 'Healthy',
    warning_threshold: 0.0947,
    critical_threshold: 0.101,
    calibration_state: 'calibrated',
    confidence: 'standard',
    duration_s: 10.0,
    latency_ms: 54.9,
    per_frame_errors: Array.from({ length: 64 }, (_, i) =>
      Number((0.082 + 0.006 * Math.sin(i / 6)).toFixed(5))
    ),
    created_at: isoAgo(18),
  },
];

let demoAnalysesState = structuredClone(DEMO_ANALYSES);

let demoAlertsState: AlertRecord[] = [
  {
    id: 'demo-alt-01',
    machine_id: 'demo-m-fan-04',
    analysis_id: 'demo-an-01',
    severity: 'Critical',
    message:
      "[DEMO] Machine 'Chiller Blower Fan #4' (fan/id_04) triggered Critical after 3 consecutive anomalous clips (score=0.1412, health=21.4).",
    acknowledged: false,
    acknowledged_by: null,
    acknowledged_at: null,
    created_at: isoAgo(7),
  },
  {
    id: 'demo-alt-02',
    machine_id: 'demo-m-slider-00',
    analysis_id: 'demo-an-02',
    severity: 'Warning',
    message:
      "[DEMO] Machine 'CNC Linear Transfer Actuator #1' (slider/id_00) triggered Warning (score=0.1194, health=64.2).",
    acknowledged: true,
    acknowledged_by: 'Plant Tech (Demo)',
    acknowledged_at: isoAgo(25),
    created_at: isoAgo(45),
  },
];

const DEMO_MODELS: ModelInfo[] = [
  {
    version_tag: 'v1.0.0-fan-id_00',
    release_version: '1.0.0',
    scope: 'fan/id_00',
    machine_type: 'fan',
    machine_id: 'id_00',
    granularity: 'per_machine_id',
    model_type: 'dense_ae',
    warning_threshold: 0.144669,
    critical_threshold: 0.1688,
    baseline_median: 0.1095,
    n_val_clips: 101,
    weak_scope_flags: ['weak_clean_auc'],
  },
  {
    version_tag: 'v1.0.0-fan-id_02',
    release_version: '1.0.0',
    scope: 'fan/id_02',
    machine_type: 'fan',
    machine_id: 'id_02',
    granularity: 'per_machine_id',
    model_type: 'dense_ae',
    warning_threshold: 0.118,
    critical_threshold: 0.129,
    baseline_median: 0.106,
    n_val_clips: 101,
    weak_scope_flags: [],
  },
  {
    version_tag: 'v1.0.0-fan-id_04',
    release_version: '1.0.0',
    scope: 'fan/id_04',
    machine_type: 'fan',
    machine_id: 'id_04',
    granularity: 'per_machine_id',
    model_type: 'dense_ae',
    warning_threshold: 0.153509,
    critical_threshold: 0.1741,
    baseline_median: 0.124,
    n_val_clips: 103,
    weak_scope_flags: [],
  },
  {
    version_tag: 'v1.0.0-slider-id_00',
    release_version: '1.0.0',
    scope: 'slider/id_00',
    machine_type: 'slider',
    machine_id: 'id_00',
    granularity: 'per_machine_id',
    model_type: 'dense_ae',
    warning_threshold: 0.181,
    critical_threshold: 0.224,
    baseline_median: 0.114,
    n_val_clips: 106,
    weak_scope_flags: [],
  },
];

export const demoAdapter = {
  getHealth: async (): Promise<HealthCheck> => ({ status: 'ok', app_version: '1.0.0-demo' }),
  getReady: async (): Promise<ReadyStatus> => ({
    status: 'ready',
    models_loaded: DEMO_MODELS.length,
    release_version: '1.0.0 (DEMO)',
    db_reachable: true,
    checksums_verified_count: 33,
  }),
  listModels: async (): Promise<ModelInfo[]> => DEMO_MODELS,
  listMachines: async (): Promise<Machine[]> => demoMachinesState,
  getMachine: async (id: string): Promise<Machine> => {
    const found = demoMachinesState.find((m) => m.id === id);
    if (!found) throw new Error(`Demo machine ${id} not found`);
    return found;
  },
  createMachine: async (payload: MachineCreatePayload): Promise<Machine> => {
    const created: Machine = {
      id: `demo-m-${Date.now()}`,
      name: `[DEMO] ${payload.name}`,
      machine_type: payload.machine_type,
      machine_model_id: payload.machine_model_id,
      location: payload.location ?? null,
      facility_name: payload.facility_name ?? null,
      metadata: payload.metadata ?? {},
      calibration_status: 'uncalibrated',
      consecutive_anomalous_count: 0,
      active_calibration: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    demoMachinesState = [created, ...demoMachinesState];
    return created;
  },
  updateMachine: async (id: string, payload: MachineUpdatePayload): Promise<Machine> => {
    demoMachinesState = demoMachinesState.map((m) =>
      m.id === id
        ? {
            ...m,
            name: payload.name ?? m.name,
            location: payload.location !== undefined ? payload.location : m.location,
            facility_name:
              payload.facility_name !== undefined ? payload.facility_name : m.facility_name,
            metadata: payload.metadata ?? m.metadata,
            updated_at: new Date().toISOString(),
          }
        : m
    );
    return demoAdapter.getMachine(id);
  },
  deleteMachine: async (id: string): Promise<void> => {
    demoMachinesState = demoMachinesState.filter((m) => m.id !== id);
    demoAnalysesState = demoAnalysesState.filter((a) => a.machine_id !== id);
    demoAlertsState = demoAlertsState.filter((al) => al.machine_id !== id);
  },
  listAnalyses: async (machineId?: string): Promise<AnalysisDetailResponseLike[]> =>
    machineId ? demoAnalysesState.filter((a) => a.machine_id === machineId) : demoAnalysesState,
  getAnalysis: async (id: string): Promise<AnalysisDetailResponseLike> => {
    const found = demoAnalysesState.find((a) => a.id === id);
    if (!found) throw new Error(`Demo analysis ${id} not found`);
    return found;
  },
  getMachineHistory: async (id: string): Promise<HistoryResponse> => {
    const items = demoAnalysesState.filter((a) => a.machine_id === id);
    return {
      machine_id: id,
      total: items.length,
      limit: 50,
      offset: 0,
      items: items.map((a) => ({
        id: a.id,
        recording_id: a.recording_id,
        model_version: a.model_version,
        anomaly_score: a.anomaly_score,
        health_score: a.health_score,
        status: a.status,
        calibration_state: a.calibration_state,
        confidence: a.confidence,
        latency_ms: a.latency_ms,
        created_at: a.created_at,
      })),
    };
  },
  analyzeWav: async (machineId: string, file: File): Promise<AnalyzeResult> => {
    const m = await demoAdapter.getMachine(machineId);
    const id = `demo-an-${Date.now()}`;
    const res: AnalyzeResult = {
      analysis_id: id,
      recording_id: `demo-rec-${Date.now()}`,
      machine_id: m.id,
      machine_type: m.machine_type,
      machine_model_id: m.machine_model_id,
      model_version: `v1.0.0-${m.machine_type}-${m.machine_model_id}`,
      anomaly_score: 0.0942,
      health_score: 88.4,
      status: 'Healthy',
      warning_threshold: 0.125,
      critical_threshold: 0.155,
      calibration_state: m.calibration_status,
      confidence: m.machine_type === 'fan' && m.machine_model_id === 'id_00' ? 'standard_weak_scope' : 'standard',
      alert_raised: false,
      alert_id: null,
      duration_s: 10.0,
      n_chunks: 1,
      latency_ms: 56.4,
      per_frame_errors: Array.from({ length: 64 }, (_, i) =>
        Number((0.089 + 0.008 * Math.sin(i / 5)).toFixed(5))
      ),
      recording_name: file.name,
      created_at: new Date().toISOString(),
    };
    demoAnalysesState = [
      {
        id: res.analysis_id,
        recording_id: res.recording_id,
        machine_id: res.machine_id,
        machine_name: m.name,
        machine_type: m.machine_type,
        machine_model_id: m.machine_model_id,
        recording_name: file.name,
        model_version: res.model_version,
        anomaly_score: res.anomaly_score,
        health_score: res.health_score,
        status: res.status,
        warning_threshold: res.warning_threshold,
        critical_threshold: res.critical_threshold,
        calibration_state: res.calibration_state,
        confidence: res.confidence,
        duration_s: res.duration_s,
        latency_ms: res.latency_ms,
        per_frame_errors: res.per_frame_errors ?? [],
        created_at: res.created_at,
      },
      ...demoAnalysesState,
    ];
    return res;
  },
  listAlerts: async (): Promise<AlertRecord[]> => demoAlertsState,
  ackAlert: async (alertId: string, acknowledgedBy: string): Promise<AlertRecord> => {
    demoAlertsState = demoAlertsState.map((a) =>
      a.id === alertId
        ? {
            ...a,
            acknowledged: true,
            acknowledged_by: acknowledgedBy,
            acknowledged_at: new Date().toISOString(),
          }
        : a
    );
    const updated = demoAlertsState.find((a) => a.id === alertId);
    if (!updated) throw new Error('Alert not found');
    return updated;
  },
  getCalibrationStatus: async (machineId: string): Promise<CalibrationStatusResponse> => {
    const m = await demoAdapter.getMachine(machineId);
    return {
      machine_id: machineId,
      calibration_status: m.calibration_status,
      active_calibration: m.active_calibration ?? null,
      history: m.active_calibration ? [m.active_calibration] : [],
    };
  },
  getDrift: async (machineId: string): Promise<DriftStatus> => ({
    machine_id: machineId,
    drift_detected: machineId === 'demo-m-fan-04',
    recommended_recalibration: machineId === 'demo-m-fan-04',
    reason:
      machineId === 'demo-m-fan-04'
        ? '[DEMO] Rolling mean z=3.42 exceeds threshold 2.00; recalibration recommended.'
        : '[DEMO] Rolling mean within baseline variance (z=0.38).',
    sample_count: 12,
    rolling_mean: machineId === 'demo-m-fan-04' ? 0.1312 : 0.0891,
    rolling_std: 0.0064,
    baseline_mean: 0.0884,
    baseline_std: 0.0042,
    z_score: machineId === 'demo-m-fan-04' ? 3.42 : 0.38,
  }),
};
