import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { delay, HttpResponse, http } from 'msw';
import { setupServer } from 'msw/node';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { MachineFormModal } from '@/components/machine/MachineFormModal';
import { ToastViewport } from '@/components/ui/ToastViewport';
import { AlertsPage } from '@/pages/AlertsPage';
import { AnalysisPage } from '@/pages/AnalysisPage';
import { MachineDetailPage } from '@/pages/MachineDetailPage';
import { sunoguardApi } from '@/services/api/sunoguard';
import { encodeMonoFloat32ToWav } from '@/services/audio/wavEncoder';

vi.mock('@/components/audio/WaveformPlayer', () => ({
  WaveformPlayer: ({ audioUrl }: { audioUrl: string }) => (
    <div data-testid="waveform-mock">Waveform ready: {audioUrl}</div>
  ),
}));

const MACHINE_ID = '11111111-1111-4111-8111-111111111111';
const ALERT_ID = '99999999-9999-4999-8999-999999999999';

function makeSineWavFile(name = 'fan_test.wav', durationS = 1.0, amplitude = 0.2): File {
  const sr = 16000;
  const n = Math.floor(sr * durationS);
  const samples = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    samples[i] = amplitude * Math.sin((2 * Math.PI * 220 * i) / sr);
  }
  return encodeMonoFloat32ToWav(samples, sr, name);
}

const weakScopeMachine = {
  id: MACHINE_ID,
  name: 'Weak Fan #00',
  machine_type: 'fan',
  machine_model_id: 'id_00',
  location: 'Bay A',
  facility_name: 'Plant Alpha',
  metadata: {},
  calibration_status: 'calibrated',
  consecutive_anomalous_count: 0,
  active_calibration: {
    calibration_id: '77777777-7777-4777-8777-777777777777',
    method: 'mean_std',
    baseline_mean: 0.11,
    baseline_std: 0.01,
    baseline_median: 0.11,
    warning_threshold: 0.125,
    critical_threshold: 0.14,
    clip_count: 19,
    total_duration_s: 190,
    device_metadata: { phone: 'Pixel 8' },
    created_at: '2026-12-04T12:05:00Z',
  },
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-01T10:00:00Z',
};

const modelsList = [
  {
    version_tag: 'v1.0.0-fan-id_00',
    release_version: '1.0.0',
    scope: 'fan/id_00',
    machine_type: 'fan',
    machine_id: 'id_00',
    granularity: 'per_machine_id',
    model_type: 'dense_ae',
    warning_threshold: 0.1447,
    critical_threshold: 0.1736,
    baseline_median: 0.1,
    n_val_clips: 101,
    weak_scope_flags: ['weak_clean_auc'],
  },
];

let currentCalibrationStatus = 'calibrated';

const server = setupServer(
  http.get('/api/v1/machines', () => HttpResponse.json([weakScopeMachine])),
  http.get('/api/v1/machines/:id', () =>
    HttpResponse.json({
      ...weakScopeMachine,
      calibration_status: currentCalibrationStatus,
      active_calibration:
        currentCalibrationStatus === 'calibrated' ? weakScopeMachine.active_calibration : null,
    })
  ),
  http.get('/api/v1/models', () => HttpResponse.json(modelsList)),
  http.get('/api/v1/analyses', () => HttpResponse.json([])),
  http.get('/api/v1/alerts', () =>
    HttpResponse.json([
      {
        id: ALERT_ID,
        machine_id: MACHINE_ID,
        analysis_id: '22222222-2222-4222-8222-222222222222',
        severity: 'Critical',
        message: 'Critical anomaly score exceeded threshold.',
        acknowledged: false,
        acknowledged_by: null,
        acknowledged_at: null,
        created_at: '2026-12-04T12:00:00Z',
      },
    ])
  ),
  http.get('/api/v1/machines/:id/calibration', () =>
    HttpResponse.json({
      machine_id: MACHINE_ID,
      calibration_status: currentCalibrationStatus,
      active_calibration:
        currentCalibrationStatus === 'calibrated' ? weakScopeMachine.active_calibration : null,
      history: weakScopeMachine.active_calibration ? [weakScopeMachine.active_calibration] : [],
    })
  ),
  http.get('/api/v1/machines/:id/drift', () =>
    HttpResponse.json({
      machine_id: MACHINE_ID,
      drift_detected: false,
      recommended_recalibration: false,
      reason: 'Stable.',
      sample_count: 5,
      rolling_mean: 0.11,
      rolling_std: 0.005,
      baseline_mean: 0.11,
      baseline_std: 0.01,
      z_score: 0.1,
    })
  )
);

beforeAll(() => server.listen());
afterEach(() => {
  server.resetHandlers();
  currentCalibrationStatus = 'calibrated';
  vi.restoreAllMocks();
});
afterAll(() => server.close());

function renderAnalysis() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/analysis']}>
        <AnalysisPage />
        <ToastViewport />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('Phase 3 Hardening: Mic, Upload Validation, Cancel & API Failures', () => {
  it('renders weak-scope caveat badge and handles client upload validation errors', async () => {
    const { container } = renderAnalysis();
    await waitFor(() => {
      expect(screen.getByText(/Model caveat: weak_clean_auc/i)).toBeInTheDocument();
    });

    const input = container.querySelector('input[type="file"]') as HTMLInputElement;

    // 1. Wrong file type
    const badTxt = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    fireEvent.change(input, { target: { files: [badTxt] } });
    await waitFor(() => {
      expect(screen.getByText(/Unsupported format '\.txt'/i)).toBeInTheDocument();
    });

    // 2. Oversize (>15 MB)
    const bigBytes = new Uint8Array(15 * 1024 * 1024 + 512);
    const bigFile = new File([bigBytes], 'oversize.wav', { type: 'audio/wav' });
    fireEvent.change(input, { target: { files: [bigFile] } });
    await waitFor(() => {
      expect(screen.getByText(/exceeds .* backend upload limit/i)).toBeInTheDocument();
    });

    // 3. Too short (<0.5 s)
    fireEvent.change(input, { target: { files: [makeSineWavFile('short.wav', 0.15, 0.2)] } });
    await waitFor(() => {
      expect(screen.getByText(/below the 0\.5s minimum/i)).toBeInTheDocument();
    });

    // 4. Silent audio (amplitude = 0)
    fireEvent.change(input, { target: { files: [makeSineWavFile('silent.wav', 1.0, 0.0)] } });
    await waitFor(() => {
      expect(screen.getByText(/Audio appears silent/i)).toBeInTheDocument();
    });
  });

  it('shows upload progress and allows cancelling mid-upload cleanly', async () => {
    server.use(
      http.post('/api/v1/analyze', async () => {
        await delay('infinite');
        return HttpResponse.json({});
      })
    );

    const { container } = renderAnalysis();
    await waitFor(() => expect(screen.getByText(/Weak Fan #00/i)).toBeInTheDocument());

    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [makeSineWavFile('valid.wav', 1.0, 0.2)] } });

    await waitFor(() => expect(screen.getByText(/Ready to evaluate/i)).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /Analyse Machine Sound/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Cancel/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));

    await waitFor(() => {
      expect(screen.queryByText(/Backend AI Inference Result/i)).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Cancel/i })).not.toBeInTheDocument();
    });
  });

  it('sends uploaded .wav files to the backend byte-for-byte unchanged', async () => {
    const spy = vi.spyOn(sunoguardApi, 'analyzeAudio').mockResolvedValue({
      analysis_id: '99999999-9999-4999-8999-999999999999',
      recording_id: '44444444-4444-4444-8444-444444444444',
      machine_id: weakScopeMachine.id,
      machine_type: 'fan',
      machine_model_id: 'id_00',
      model_version: 'dense_ae-fan_id_00-5a2bfe25',
      anomaly_score: 0.1157,
      health_score: 94.7,
      status: 'Healthy',
      warning_threshold: 0.1447,
      critical_threshold: 0.1736,
      per_frame_errors: [0.11, 0.12],
      calibration_state: 'calibrated',
      confidence: 'standard_weak_scope',
      alert_raised: false,
      alert_id: null,
      duration_s: 1.0,
      n_chunks: 1,
      latency_ms: 42.0,
      recording_name: 'exact_orig.wav',
      created_at: new Date().toISOString(),
    });

    const readFileBytes = (file: File): Promise<Uint8Array> =>
      new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
        reader.onerror = () => reject(reader.error ?? new Error('Failed to read file bytes'));
        reader.readAsArrayBuffer(file);
      });

    const origFile = makeSineWavFile('exact_orig.wav', 1.0, 0.2);
    const origBytes = await readFileBytes(origFile);

    const { container } = renderAnalysis();
    await waitFor(() => expect(screen.getByText(/Weak Fan #00/i)).toBeInTheDocument());

    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [origFile] } });
    await waitFor(() => expect(screen.getByText(/Ready to evaluate/i)).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /Analyse Machine Sound/i }));
    await waitFor(() => expect(screen.getByText(/Backend AI Inference Result/i)).toBeInTheDocument());

    expect(spy).toHaveBeenCalledTimes(1);
    const uploadedFile = spy.mock.calls[0][0].file;
    expect(uploadedFile).toBe(origFile);
    const uploadedBytes = await readFileBytes(uploadedFile);
    expect(Array.from(uploadedBytes)).toEqual(Array.from(origBytes));
    spy.mockRestore();
  });

  it.each([
    { status: 413, detail: 'Payload too large', expected: /Audio file exceeds the 15 MB upload size limit/i },
    { status: 415, detail: 'Unsupported media format', expected: /Unsupported media format/i },
  ])('maps HTTP $status API failure to user-visible message', async ({ status, detail, expected }) => {
    server.use(
      http.post('/api/v1/analyze', () => HttpResponse.json({ detail }, { status }))
    );

    const { container } = renderAnalysis();
    await waitFor(() => expect(screen.getByText(/Weak Fan #00/i)).toBeInTheDocument());

    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [makeSineWavFile('valid.wav', 1.0, 0.2)] } });
    await waitFor(() => expect(screen.getByText(/Ready to evaluate/i)).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /Analyse Machine Sound/i }));
    await waitFor(() => {
      expect(screen.getAllByText(expected).length).toBeGreaterThan(0);
    });
  });

  it('handles missing mic device, denied mic permission, and recording stop/restart', async () => {
    const origMediaDevices = navigator.mediaDevices;
    const origMediaRecorder = window.MediaRecorder;
    const origAudioContext = window.AudioContext;

    // 1. No microphone device / unsupported browser API
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: undefined,
    });

    renderAnalysis();
    await waitFor(() => expect(screen.getByText(/Weak Fan #00/i)).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /Record Microphone/i }));
    fireEvent.click(screen.getByRole('button', { name: /Start Recording/i }));

    await waitFor(() => {
      expect(screen.getByText(/does not support Web Audio \/ MediaRecorder/i)).toBeInTheDocument();
    });

    // 2. Permission denied
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        enumerateDevices: vi.fn().mockResolvedValue([]),
        getUserMedia: vi.fn().mockRejectedValue(new Error('Permission denied')),
      },
    });
    const fakeMr = class {
      mimeType = 'audio/wav';
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      start() {}
      pause() {}
      resume() {}
      stop() {
        this.ondataavailable?.({ data: makeSineWavFile('mic.wav', 1.0, 0.2) });
        this.onstop?.();
      }
    };
    vi.stubGlobal('MediaRecorder', fakeMr);

    fireEvent.click(screen.getByRole('button', { name: /Start Recording/i }));
    await waitFor(() => {
      expect(screen.getByText(/Microphone permission or device error: Permission denied/i)).toBeInTheDocument();
    });

    // 3. Successful start -> stop -> restart recording
    const stopTrack = vi.fn();
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        enumerateDevices: vi.fn().mockResolvedValue([{ kind: 'audioinput', deviceId: 'mic-1', label: 'USB Mic' }]),
        getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop: stopTrack }] }),
      },
    });
    vi.stubGlobal(
      'AudioContext',
      class {
        createMediaStreamSource() {
          return { connect: vi.fn() };
        }
        createAnalyser() {
          return { fftSize: 1024, getByteTimeDomainData: vi.fn() };
        }
        close() {
          return Promise.resolve();
        }
      }
    );

    fireEvent.click(screen.getByRole('button', { name: /Start Recording/i }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Stop Capture/i })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Stop Capture/i }));
    await waitFor(() => {
      expect(screen.getByText(/Ready to evaluate/i)).toBeInTheDocument();
      expect(stopTrack).toHaveBeenCalled();
    });

    // Restart recording
    fireEvent.click(screen.getByRole('button', { name: /Start Recording/i }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Stop Capture/i })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Stop Capture/i }));

    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: origMediaDevices });
    vi.stubGlobal('MediaRecorder', origMediaRecorder);
    vi.stubGlobal('AudioContext', origAudioContext);
  });
});

describe('Phase 3 Hardening: Alerts Rollback, Calibration Rollback & Unsupported Machines', () => {
  it('optimistically acknowledges alert and rolls back on server failure', async () => {
    server.use(
      http.post('/api/v1/alerts/:id/ack', () =>
        HttpResponse.json({ detail: 'Database temporarily unavailable' }, { status: 500 })
      )
    );

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/alerts']}>
          <AlertsPage />
          <ToastViewport />
        </MemoryRouter>
      </QueryClientProvider>
    );

    const ackBtn = await screen.findByRole('button', { name: /^Acknowledge$/i });
    fireEvent.click(ackBtn);

    await waitFor(() => {
      expect(screen.getByText(/Ack Failed — Reverted/i)).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /^Acknowledge$/i })).toBeInTheDocument();
  });

  it('rolls back active calibration overlay from MachineDetailPage', async () => {
    server.use(
      http.post('/api/v1/machines/:id/calibration/rollback', () => {
        currentCalibrationStatus = 'uncalibrated';
        return HttpResponse.json({
          machine_id: MACHINE_ID,
          calibration_status: 'uncalibrated',
          active_calibration: null,
          history: [weakScopeMachine.active_calibration],
        });
      })
    );

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={[`/machines/${MACHINE_ID}`]}>
          <Routes>
            <Route path="/machines/:machineId" element={<MachineDetailPage />} />
          </Routes>
          <ToastViewport />
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => expect(screen.getByText(/Weak Fan #00/i)).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /Machine Settings & Calibration/i }));

    const rbBtn = await screen.findByRole('button', { name: /Roll Back Active Calibration/i });
    fireEvent.click(rbBtn);

    await waitFor(() => {
      expect(screen.getByText(/Uncalibrated Machine Warning/i)).toBeInTheDocument();
    });
  });

  it('shows v1.1.0-pump support with low-reliability notice and keeps valve unsupported in MachineFormModal', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MachineFormModal open onClose={() => undefined} />
        <ToastViewport />
      </QueryClientProvider>
    );

    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[0], { target: { value: 'pump' } });
    expect(screen.getByText(/Released v1\.1\.0-pump/i)).toBeInTheDocument();
    expect(screen.getByText(/Healthy does not rule out a fault/i)).toBeInTheDocument();

    fireEvent.change(selects[0], { target: { value: 'valve' } });
    expect(screen.getByText(/Not supported yet in v1\.0\.0/i)).toBeInTheDocument();
  });
});
