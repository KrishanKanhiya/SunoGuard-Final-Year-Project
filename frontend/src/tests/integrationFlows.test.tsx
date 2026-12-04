import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { setupServer } from 'msw/node';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastViewport } from '@/components/ui/ToastViewport';
import { AnalysisPage } from '@/pages/AnalysisPage';
import { MachineDetailPage } from '@/pages/MachineDetailPage';
import { encodeMonoFloat32ToWav } from '@/services/audio/wavEncoder';
import { useAppStore } from '@/stores/useAppStore';

vi.mock('@/components/audio/WaveformPlayer', () => ({
  WaveformPlayer: ({ audioUrl }: { audioUrl: string }) => (
    <div data-testid="waveform-mock">Waveform ready: {audioUrl}</div>
  ),
}));

const MACHINE_ID = '11111111-1111-4111-8111-111111111111';
const ANALYSIS_ID = '22222222-2222-4222-8222-222222222222';
const SESSION_ID = '33333333-3333-4333-8333-333333333333';

function makeSineWavFile(name = 'fan_test.wav', durationS = 1.0, amplitude = 0.2): File {
  const sr = 16000;
  const n = Math.floor(sr * durationS);
  const samples = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    samples[i] = amplitude * Math.sin((2 * Math.PI * 220 * i) / sr);
  }
  return encodeMonoFloat32ToWav(samples, sr, name);
}

const baseMachine = {
  id: MACHINE_ID,
  name: 'Primary Cooling Fan #02',
  machine_type: 'fan',
  machine_model_id: 'id_02',
  location: 'Bay A',
  facility_name: 'Plant Alpha',
  metadata: {},
  calibration_status: 'uncalibrated',
  consecutive_anomalous_count: 0,
  active_calibration: null,
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-01T10:00:00Z',
};

const baseModels = [
  {
    version_tag: 'v1.0.0-fan-id_02',
    release_version: '1.0.0',
    scope: 'fan/id_02',
    machine_type: 'fan',
    machine_id: 'id_02',
    granularity: 'per_machine_id',
    model_type: 'dense_ae',
    warning_threshold: 0.1788,
    critical_threshold: 0.1908,
    baseline_median: 0.112,
    n_val_clips: 102,
    weak_scope_flags: [],
  },
];

const server = setupServer(
  http.get('/api/v1/machines', () => HttpResponse.json([baseMachine])),
  http.get('/api/v1/machines/:id', () => HttpResponse.json(baseMachine)),
  http.get('/api/v1/models', () => HttpResponse.json(baseModels)),
  http.get('/api/v1/analyses', () => HttpResponse.json([])),
  http.get('/api/v1/alerts', () => HttpResponse.json([])),
  http.get('/api/v1/machines/:id/calibration', () =>
    HttpResponse.json({
      machine_id: MACHINE_ID,
      calibration_status: 'uncalibrated',
      active_calibration: null,
      history: [],
    })
  ),
  http.get('/api/v1/machines/:id/drift', () =>
    HttpResponse.json({
      machine_id: MACHINE_ID,
      drift_detected: false,
      recommended_recalibration: false,
      reason: 'Insufficient evaluations.',
      sample_count: 0,
      rolling_mean: null,
      rolling_std: null,
      baseline_mean: 0.112,
      baseline_std: 0.01,
      z_score: null,
    })
  ),
  http.post('/api/v1/analyze', () =>
    HttpResponse.json(
      {
        analysis_id: ANALYSIS_ID,
        recording_id: '44444444-4444-4444-8444-444444444444',
        machine_id: MACHINE_ID,
        machine_type: 'fan',
        machine_model_id: 'id_02',
        model_version: 'v1.0.0-fan-id_02',
        anomaly_score: 0.112,
        health_score: 93.2,
        status: 'Healthy',
        warning_threshold: 0.1788,
        critical_threshold: 0.1908,
        calibration_state: 'uncalibrated',
        confidence: 'standard',
        alert_raised: false,
        alert_id: null,
        duration_s: 1.0,
        n_chunks: 1,
        latency_ms: 48.2,
        per_frame_errors: [0.11, 0.12, 0.1],
        recording_name: 'fan_test.wav',
        created_at: '2026-12-04T12:00:00Z',
      },
      { status: 201 }
    )
  )
);

function renderWithQuery(ui: React.ReactElement, initialRoute = '/analysis') {
  const qc = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialRoute]}>
        {ui}
        <ToastViewport />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

beforeEach(() => {
  useAppStore.setState({
    apiBaseUrl: '/api',
    demoMode: false,
    sessionExpired: false,
  });
});

describe('MSW Integration: Analyze Audio Flows', () => {
  it('uploads valid WAV audio and renders Healthy result banner (201)', async () => {
    const { container } = renderWithQuery(<AnalysisPage />);

    await waitFor(() => {
      expect(screen.getByDisplayValue(/Primary Cooling Fan #02/)).toBeInTheDocument();
    });

    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const wav = makeSineWavFile('fan_ok.wav', 1.0, 0.2);
    fireEvent.change(input, { target: { files: [wav] } });

    await waitFor(() => {
      expect(screen.getByText(/Ready to evaluate/i)).toBeInTheDocument();
    });

    const submitBtn = screen.getByRole('button', { name: /Analyse Machine Sound/i });
    expect(submitBtn).toBeEnabled();
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText(/Backend AI Inference Result/i)).toBeInTheDocument();
      expect(screen.getAllByText('0.1120').length).toBeGreaterThanOrEqual(2);
      expect(screen.getByText(/93\.2 \/ 100/)).toBeInTheDocument();
    });
  });

  it.each([
    {
      name: '422 SilentAudioError',
      handler: () =>
        HttpResponse.json(
          { detail: 'Silent WAV', error_type: 'SilentAudioError' },
          { status: 422 }
        ),
      expected: /Silent recording detected/i,
    },
    {
      name: '404 Unknown machine',
      handler: () =>
        HttpResponse.json({ detail: 'Machine missing from registry.' }, { status: 404 }),
      expected: /Machine missing from registry/i,
    },
    {
      name: '401 Unauthorized',
      handler: () => HttpResponse.json({ detail: 'Missing X-API-Key' }, { status: 401 }),
      expected: /Authentication required \(HTTP 401\)/i,
    },
    {
      name: '429 Rate Limited',
      handler: () => HttpResponse.json({ detail: 'Rate limit exceeded' }, { status: 429 }),
      expected: /Rate limit reached/i,
    },
    {
      name: '500 Internal Error',
      handler: () => HttpResponse.json({ detail: 'Internal error' }, { status: 500 }),
      expected: /internal error/i,
    },
    {
      name: 'Network Failure',
      handler: () => HttpResponse.error(),
      expected: /Unable to reach the SunoGuard monitoring server/i,
    },
  ])('maps $name into user-friendly UI error message', async ({ handler, expected }) => {
    server.use(http.post('/api/v1/analyze', handler));

    const { container } = renderWithQuery(<AnalysisPage />);
    await waitFor(() => {
      expect(screen.getByDisplayValue(/Primary Cooling Fan #02/)).toBeInTheDocument();
    });

    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [makeSineWavFile('fan_err.wav', 1.0, 0.2)] } });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Analyse Machine Sound/i })).toBeEnabled();
    });

    fireEvent.click(screen.getByRole('button', { name: /Analyse Machine Sound/i }));

    await waitFor(() => {
      expect(screen.getAllByText(expected).length).toBeGreaterThan(0);
    });
  });
});

describe('MSW Integration: Calibration Wizard Flow', () => {
  it('enforces healthy-only confirmation, uploads healthy clip, finalizes, and displays before/after diff', async () => {
    let calibrated = false;
    server.use(
      http.get('/api/v1/machines/:id', () =>
        HttpResponse.json(
          calibrated ? { ...baseMachine, calibration_status: 'calibrated' } : baseMachine
        )
      ),
      http.post('/api/v1/machines/:id/calibration/start', () =>
        HttpResponse.json(
          {
            session_id: SESSION_ID,
            machine_id: MACHINE_ID,
            status: 'open',
            min_duration_s: 180,
            max_duration_s: 300,
            device_metadata: { phone: 'Industrial Handheld WAV Mic', distance_m: 0.5 },
            created_at: '2026-12-04T12:00:00Z',
          },
          { status: 201 }
        )
      ),
      http.post('/api/v1/machines/:id/calibration/clips', () =>
        HttpResponse.json(
          {
            clip_id: '55555555-5555-4555-8555-555555555555',
            session_id: SESSION_ID,
            recording_id: '66666666-6666-4666-8666-666666666666',
            duration_s: 185,
            anomaly_score: 0.091,
            session_clip_count: 1,
            session_total_duration_s: 185,
            ready_to_finalize: true,
          },
          { status: 201 }
        )
      ),
      http.post('/api/v1/machines/:id/calibration/finalize', () => {
        calibrated = true;
        return HttpResponse.json({
          machine_id: MACHINE_ID,
          session_id: SESSION_ID,
          calibration_status: 'calibrated',
          calibration: {
            calibration_id: '77777777-7777-4777-8777-777777777777',
            method: 'mean_std',
            baseline_mean: 0.091,
            baseline_std: 0.005,
            baseline_median: 0.091,
            warning_threshold: 0.0985,
            critical_threshold: 0.106,
            clip_count: 1,
            total_duration_s: 185,
            device_metadata: {},
            created_at: '2026-12-04T12:05:00Z',
          },
        });
      })
    );

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={[`/machines/${MACHINE_ID}`]}>
          <Routes>
            <Route path="/machines/:machineId" element={<MachineDetailPage />} />
          </Routes>
          <ToastViewport />
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByText(/Uncalibrated Machine Warning/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Machine Settings & Calibration/i }));
    fireEvent.click(screen.getByRole('button', { name: /Start New Calibration Session/i }));

    await waitFor(() => {
      expect(screen.getByText(/Verified Healthy Audio Only/i)).toBeInTheDocument();
    });

    const uploadInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(uploadInput).toBeDisabled();

    const confirmCheckbox = screen.getByRole('checkbox');
    fireEvent.click(confirmCheckbox);
    expect(uploadInput).toBeEnabled();

    fireEvent.change(uploadInput, {
      target: { files: [makeSineWavFile('healthy_cal.wav', 1.0, 0.18)] },
    });

    await waitFor(() => {
      expect(screen.getByText(/185\.0s \/ 180\.0s min/i)).toBeInTheDocument();
    });

    const finalizeBtn = screen.getByRole('button', { name: /Finalize Calibration/i });
    expect(finalizeBtn).toBeEnabled();
    fireEvent.click(finalizeBtn);

    await waitFor(() => {
      expect(screen.getByText(/Before vs After Thresholds/i)).toBeInTheDocument();
      expect(screen.getByText(/0\.0985/)).toBeInTheDocument();
    });
  });
});
