import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  FileAudio,
  Loader2,
  Mic,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Square,
  Upload,
} from 'lucide-react';
import { AcousticFeaturesGrid } from '@/components/audio/AcousticFeaturesGrid';
import { CircularScoreGauge } from '@/components/audio/CircularScoreGauge';
import { FrequencySpectrumChart } from '@/components/audio/FrequencySpectrumChart';
import { PerFrameErrorChart } from '@/components/audio/PerFrameErrorChart';
import { SpectrogramCanvas } from '@/components/audio/SpectrogramCanvas';
import { WaveformPlayer } from '@/components/audio/WaveformPlayer';
import { MachineFormModal } from '@/components/machine/MachineFormModal';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  StatusBadge,
} from '@/components/ui/Primitives';
import { useToastStore } from '@/components/ui/ToastViewport';
import { useMachinesQuery, useModelsQuery } from '@/hooks/useSunoGuardData';
import { formatBytes, formatDuration } from '@/lib/utils';
import { sunoguardApi } from '@/services/api/sunoguard';
import { getScopeWarnings } from '@/utils/scopeWarnings';
import { extractRealAudioFeatures } from '@/services/audio/dsp';
import { decodeAudioBlobToWav } from '@/services/audio/wavEncoder';
import { useAudioSessionStore } from '@/stores/useAppStore';
import type { AnalyzeResult, ExtractedAudioFeatures } from '@/types/api';
import { useQueryClient } from '@tanstack/react-query';

const ALLOWED_EXTENSIONS = ['.wav', '.wave', '.mp3', '.flac', '.m4a', '.ogg'];
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

export function AnalysisPage() {
  const [searchParams] = useSearchParams();
  const qc = useQueryClient();
  const pushToast = useToastStore((s) => s.push);
  const registerPreview = useAudioSessionStore((s) => s.registerPreview);

  const machinesQ = useMachinesQuery();
  const modelsQ = useModelsQuery();

  const [selectedMachineId, setSelectedMachineId] = useState<string>(
    searchParams.get('machine') || ''
  );
  const [machineSearch, setMachineSearch] = useState('');
  const [addMachineOpen, setAddMachineOpen] = useState(false);

  const [inputTab, setInputTab] = useState<'upload' | 'record'>('upload');
  const [analysisNotes, setAnalysisNotes] = useState('');
  const [analysisMode, setAnalysisMode] = useState<'standard' | 'calibration_check'>('standard');

  // Audio state
  const [preparedWavFile, setPreparedWavFile] = useState<File | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioFeatures, setAudioFeatures] = useState<ExtractedAudioFeatures | null>(null);
  const [origMeta, setOrigMeta] = useState<{ name: string; size: number; note?: string } | null>(
    null
  );
  const [audioValidationErr, setAudioValidationErr] = useState<string | null>(null);

  // Recording state
  const [micDevices, setMicDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedMicId, setSelectedMicId] = useState<string>('');
  const [recState, setRecState] = useState<'idle' | 'recording' | 'paused'>('idle');
  const [recSeconds, setRecSeconds] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recChunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const liveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const liveAudioCtxRef = useRef<AudioContext | null>(null);

  // Submission state
  const [submitting, setSubmitting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [stageText, setStageText] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [latestResult, setLatestResult] = useState<AnalyzeResult | null>(null);
  const abortCtrlRef = useRef<AbortController | null>(null);

  // Pick initial machine automatically once list loads
  useEffect(() => {
    if (!selectedMachineId && machinesQ.data && machinesQ.data.length > 0) {
      setSelectedMachineId(machinesQ.data[0].id);
    }
  }, [machinesQ.data, selectedMachineId]);

  // Enumerate microphones cleanly
  useEffect(() => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    navigator.mediaDevices
      .enumerateDevices()
      .then((devs) => {
        const inputs = devs.filter((d) => d.kind === 'audioinput');
        setMicDevices(inputs);
        if (inputs[0] && !selectedMicId) setSelectedMicId(inputs[0].deviceId);
      })
      .catch(() => undefined);
  }, [selectedMicId]);

  // Cleanup audio URLs & MediaStream on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
      liveAudioCtxRef.current?.close().catch(() => undefined);
      abortCtrlRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  const selectedMachine = useMemo(
    () => (machinesQ.data ?? []).find((m) => m.id === selectedMachineId) || null,
    [machinesQ.data, selectedMachineId]
  );

  const matchingModel = useMemo(() => {
    if (!selectedMachine || !modelsQ.data) return null;
    return (
      modelsQ.data.find(
        (m) =>
          m.machine_type === selectedMachine.machine_type &&
          m.machine_id === selectedMachine.machine_model_id
      ) ||
      modelsQ.data.find(
        (m) => m.machine_type === selectedMachine.machine_type && m.granularity === 'per_machine_type'
      ) ||
      null
    );
  }, [selectedMachine, modelsQ.data]);

  const filteredMachines = useMemo(() => {
    const q = machineSearch.trim().toLowerCase();
    const list = machinesQ.data ?? [];
    if (!q) return list;
    return list.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.machine_type.toLowerCase().includes(q) ||
        (m.location ?? '').toLowerCase().includes(q)
    );
  }, [machinesQ.data, machineSearch]);

  const loadBlobIntoWorkspace = async (blob: Blob, originalName: string, note?: string) => {
    setAudioValidationErr(null);
    setLatestResult(null);
    if (blob.size > MAX_UPLOAD_BYTES) {
      setAudioValidationErr(`File exceeds ${formatBytes(MAX_UPLOAD_BYTES)} backend upload limit.`);
      return;
    }
    try {
      const { file, audioBuffer, monoSamples, sampleRate } = await decodeAudioBlobToWav(
        blob,
        originalName,
        16000
      );
      if (audioBuffer.duration < 0.5) {
        setAudioValidationErr(
          `Audio duration ${audioBuffer.duration.toFixed(2)}s is below the 0.5s minimum.`
        );
        return;
      }
      if (audioBuffer.duration > 120) {
        setAudioValidationErr(
          `Audio duration ${audioBuffer.duration.toFixed(1)}s exceeds the 120s API limit.`
        );
        return;
      }
      const feats = extractRealAudioFeatures(monoSamples, sampleRate);
      if (feats.rmsEnergy < 1e-4) {
        setAudioValidationErr(
          `Audio appears silent (RMS=${feats.rmsEnergy.toExponential(2)} < 1e-4 backend threshold).`
        );
        return;
      }
      const isNativeWav = originalName.toLowerCase().endsWith('.wav');
      const uploadFile =
        isNativeWav && blob instanceof File
          ? blob
          : isNativeWav
            ? new File([blob], originalName, { type: 'audio/wav' })
            : file;
      const nextUrl = URL.createObjectURL(uploadFile);
      setAudioUrl(nextUrl);
      setPreparedWavFile(uploadFile);
      setAudioFeatures(feats);
      setOrigMeta({
        name: originalName,
        size: uploadFile.size,
        note:
          note ||
          (isNativeWav
            ? `Original WAV preserved (${audioBuffer.sampleRate} Hz decoded preview)`
            : `Transcoded in-browser from ${originalName.split('.').pop()?.toUpperCase()} to 16 kHz mono WAV`),
      });
    } catch (err) {
      setAudioValidationErr(
        err instanceof Error
          ? `Unable to decode audio: ${err.message}`
          : 'Unrecognized or corrupt audio file.'
      );
    }
  };

  const handleFilePick = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    const ext = `.${file.name.split('.').pop()?.toLowerCase() ?? ''}`;
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      setAudioValidationErr(
        `Unsupported format '${ext}'. Accepted: ${ALLOWED_EXTENSIONS.join(', ')}`
      );
      return;
    }
    await loadBlobIntoWorkspace(file, file.name);
  };

  const drawLiveOscilloscope = (analyser: AnalyserNode) => {
    const canvas = liveCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const buf = new Uint8Array(analyser.fftSize);

    const draw = () => {
      if (!liveCanvasRef.current) return;
      analyser.getByteTimeDomainData(buf);
      ctx.fillStyle = '#0B1220';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#22D3EE';
      ctx.beginPath();
      const slice = canvas.width / buf.length;
      for (let i = 0; i < buf.length; i += 1) {
        const v = buf[i] / 128.0;
        const y = (v * canvas.height) / 2;
        if (i === 0) ctx.moveTo(0, y);
        else ctx.lineTo(i * slice, y);
      }
      ctx.lineTo(canvas.width, canvas.height / 2);
      ctx.stroke();
      animFrameRef.current = requestAnimationFrame(draw);
    };
    draw();
  };

  const startRecording = async () => {
    setMicError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setMicError('This browser does not support Web Audio / MediaRecorder microphone capture.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: selectedMicId ? { exact: selectedMicId } : undefined,
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      mediaStreamRef.current = stream;

      const audioCtx = new AudioContext();
      liveAudioCtxRef.current = audioCtx;
      const src = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 1024;
      src.connect(analyser);
      drawLiveOscilloscope(analyser);

      const mr = new MediaRecorder(stream);
      recChunksRef.current = [];
      mr.ondataavailable = (evt) => {
        if (evt.data.size > 0) recChunksRef.current.push(evt.data);
      };
      mr.onstop = async () => {
        if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
        stream.getTracks().forEach((t) => t.stop());
        liveAudioCtxRef.current?.close().catch(() => undefined);
        const blob = new Blob(recChunksRef.current, { type: mr.mimeType || 'audio/webm' });
        const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        await loadBlobIntoWorkspace(
          blob,
          `mic_capture_${stamp}.wav`,
          'Captured via browser microphone (OS AGC/NS disabled where supported) & encoded to 16 kHz WAV'
        );
      };
      mediaRecorderRef.current = mr;
      mr.start(250);
      setRecState('recording');
      setRecSeconds(0);
      timerRef.current = window.setInterval(() => {
        setRecSeconds((s) => s + 1);
      }, 1000);
    } catch (err) {
      setMicError(
        err instanceof Error
          ? `Microphone permission or device error: ${err.message}. Verify browser permissions and HTTPS/localhost origin.`
          : 'Microphone access denied.'
      );
    }
  };

  const pauseOrResumeRecording = () => {
    const mr = mediaRecorderRef.current;
    if (!mr) return;
    if (recState === 'recording') {
      mr.pause();
      if (timerRef.current) window.clearInterval(timerRef.current);
      setRecState('paused');
    } else if (recState === 'paused') {
      mr.resume();
      timerRef.current = window.setInterval(() => setRecSeconds((s) => s + 1), 1000);
      setRecState('recording');
    }
  };

  const stopRecording = () => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    mediaRecorderRef.current?.stop();
    setRecState('idle');
  };

  const clearAudio = () => {
    setPreparedWavFile(null);
    setAudioUrl(null);
    setAudioFeatures(null);
    setOrigMeta(null);
    setAudioValidationErr(null);
    setLatestResult(null);
  };

  const handleAnalyzeSubmit = async () => {
    if (!selectedMachine || !preparedWavFile) return;
    setSubmitting(true);
    setSubmitError(null);
    setUploadProgress(0);
    setStageText('Uploading 16 kHz mono WAV payload...');
    const ctrl = new AbortController();
    abortCtrlRef.current = ctrl;

    try {
      const result = await sunoguardApi.analyzeAudio(
        {
          machineId: selectedMachine.id,
          file: preparedWavFile,
          notes: analysisNotes,
          modelScope: matchingModel?.version_tag,
          analysisMode,
        },
        {
          signal: ctrl.signal,
          onProgress: (pct) => {
            setUploadProgress(pct);
            if (pct >= 100) {
              setStageText('Running Log-Mel extraction & Autoencoder inference...');
            }
          },
        }
      );

      if (audioUrl && audioFeatures) {
        const persistentCopy = URL.createObjectURL(preparedWavFile);
        registerPreview(result.analysis_id, {
          objectUrl: persistentCopy,
          fileName: preparedWavFile.name,
          sampleRate: audioFeatures.sampleRate,
          durationS: audioFeatures.durationS,
          features: audioFeatures,
        });
      }

      setLatestResult(result);
      setStageText('Analysis persisted cleanly.');
      pushToast({
        kind: result.status === 'Healthy' ? 'success' : 'info',
        title: `Analysis Complete: ${result.status}`,
        message: `Score ${result.anomaly_score.toFixed(4)} · Health ${result.health_score.toFixed(1)}/100`,
      });
      await qc.invalidateQueries({ queryKey: ['analyses'] });
      await qc.invalidateQueries({ queryKey: ['alerts'] });
      await qc.invalidateQueries({ queryKey: ['machines'] });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Backend analysis failed.');
      pushToast({
        kind: 'error',
        title: 'Analysis Failed',
        message: err instanceof Error ? err.message : 'Check backend status and model scope.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-semibold tracking-tight text-text-primary">
            Analyse Machine Sound
          </h1>
          <p className="mt-1 text-[13px] text-text-secondary">
            Record or upload machine audio to evaluate its acoustic behaviour.
          </p>
        </div>
        <Button variant="outline" onClick={() => setAddMachineOpen(true)}>
          <Plus className="h-4 w-4" />
          Add New Machine
        </Button>
      </div>

      {/* Top Grid: A. Machine Selection + B. Audio Input */}
      <div className="grid gap-6 xl:grid-cols-12">
        {/* A. Machine Selection & C. Configuration */}
        <Card className="xl:col-span-5">
          <CardHeader>
            <CardTitle>1. Select Target Machine & Configuration</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div>
              <label className="mb-1 block font-medium text-text-secondary">
                Search Registered Machines
              </label>
              <input
                type="search"
                value={machineSearch}
                onChange={(e) => setMachineSearch(e.target.value)}
                placeholder="Filter by name, type, location..."
                className="mb-2 h-8 w-full rounded-md border border-border-subtle bg-bg-main px-2.5 text-xs focus:border-accent-cyan focus:outline-none"
              />
              <select
                value={selectedMachineId}
                onChange={(e) => setSelectedMachineId(e.target.value)}
                aria-label="Target machine selector"
                className="h-9 w-full rounded-md border border-border-subtle bg-bg-main px-2.5 text-xs text-text-primary focus:border-accent-cyan focus:outline-none"
              >
                <option value="">-- Choose a machine --</option>
                {filteredMachines.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.machine_type}/{m.machine_model_id}) — {m.location || 'No loc'}
                  </option>
                ))}
              </select>
            </div>

            {selectedMachine && (
              <div className="rounded-md border border-border-subtle bg-bg-main/60 p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-text-primary">{selectedMachine.name}</span>
                  <StatusBadge status={selectedMachine.calibration_status} />
                </div>
                <div className="font-mono text-[11px] text-text-muted">
                  Scope: {selectedMachine.machine_type}/{selectedMachine.machine_model_id} · Location:{' '}
                  {selectedMachine.location || 'Unassigned'}
                </div>
                <div className="text-[11px] text-text-secondary">
                  Active Backend Model:{' '}
                  <span className="font-mono text-accent-cyan">
                    {matchingModel
                      ? `${matchingModel.version_tag} (${matchingModel.model_type})`
                      : 'Unavailable for this machine_type in loaded release'}
                  </span>
                </div>
                {selectedMachine.calibration_status === 'uncalibrated' && (
                  <div className="rounded border border-status-warning/40 bg-status-warning/10 px-2.5 py-1.5 text-[11px] text-status-warning">
                    Uncalibrated machine: smartphone/room audio can drift upward, and maintenance alerts remain suppressed until{' '}
                    <Link to={`/machines/${selectedMachine.id}`} className="font-semibold underline">
                      on-site calibration
                    </Link>{' '}
                    completes.
                  </div>
                )}
                {selectedMachine.machine_type === 'valve' && (
                  <div className="rounded border border-status-critical/40 bg-status-critical/10 px-2.5 py-1.5 text-[11px] text-status-critical">
                    {selectedMachine.machine_type} models are not supported yet. Switch to a registered fan, slider, or pump unit.
                  </div>
                )}
                {getScopeWarnings(
                  selectedMachine.machine_type,
                  selectedMachine.machine_model_id,
                  matchingModel?.weak_scope_flags
                ).map((warnText) => (
                  <div
                    key={warnText}
                    className="rounded border border-status-warning/40 bg-status-warning/10 px-2.5 py-1.5 text-[11px] text-status-warning"
                  >
                    {warnText}
                  </div>
                ))}
                {matchingModel && matchingModel.weak_scope_flags.length > 0 && (
                  <div className="text-[11px] text-status-warning">
                    Model caveat: {matchingModel.weak_scope_flags.join(', ')}
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-medium text-text-secondary">Analysis Mode</label>
                <select
                  aria-label="Analysis Mode"
                  value={analysisMode}
                  onChange={(e) =>
                    setAnalysisMode(e.target.value as 'standard' | 'calibration_check')
                  }
                  className="h-8 w-full rounded-md border border-border-subtle bg-bg-main px-2 text-xs"
                >
                  <option value="standard">Standard Inference</option>
                  <option value="calibration_check">Baseline Spot-Check</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-text-secondary">
                  Pipeline Sample Rate
                </label>
                <div className="flex h-8 items-center rounded-md border border-border-subtle bg-bg-main px-2.5 font-mono text-text-muted">
                  16,000 Hz Mono (Auto)
                </div>
              </div>
            </div>

            <div>
              <label className="mb-1 block font-medium text-text-secondary">Analysis Notes</label>
              <textarea
                rows={2}
                value={analysisNotes}
                onChange={(e) => setAnalysisNotes(e.target.value)}
                placeholder="Operating load, mic mounting point, technician observations..."
                className="w-full rounded-md border border-border-subtle bg-bg-main px-2.5 py-1.5 text-xs focus:border-accent-cyan focus:outline-none"
              />
            </div>

            {/* Submit & Progress */}
            <div className="space-y-2.5 border-t border-border-subtle pt-3">
              {preparedWavFile && selectedMachine && (
                <div className="rounded bg-bg-elevated/60 px-3 py-2 text-[11px] text-text-secondary">
                  Ready to evaluate <strong className="text-text-primary">{preparedWavFile.name}</strong> ({formatDuration(audioFeatures?.durationS)} · {formatBytes(preparedWavFile.size)}) against <strong className="text-text-primary">{selectedMachine.name}</strong>.
                </div>
              )}

              {submitting && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="flex items-center gap-1.5 text-status-processing">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      {stageText}
                    </span>
                    <span className="font-mono tabular-nums">{uploadProgress}%</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-bg-elevated">
                    <div
                      className="h-full bg-accent-cyan transition-all"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}

              {submitError && (
                <div className="rounded-md border border-status-critical/40 bg-status-critical/10 px-3 py-2 text-xs text-status-critical">
                  {submitError}
                </div>
              )}

              <div className="flex gap-2">
                <Button
                  className="flex-1"
                  size="lg"
                  disabled={
                    !selectedMachine ||
                    !preparedWavFile ||
                    submitting ||
                    selectedMachine.machine_type === 'valve'
                  }
                  onClick={handleAnalyzeSubmit}
                >
                  {submitting ? 'Analysing...' : 'Analyse Machine Sound'}
                </Button>
                {submitting && (
                  <Button
                    variant="outline"
                    size="lg"
                    onClick={() => abortCtrlRef.current?.abort()}
                  >
                    Cancel
                  </Button>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* B. Audio Input: Record OR Upload */}
        <Card className="xl:col-span-7">
          <CardHeader>
            <CardTitle>2. Acoustic Signal Capture or Upload</CardTitle>
            <div className="flex gap-1.5">
              <Button
                size="sm"
                variant={inputTab === 'upload' ? 'primary' : 'outline'}
                onClick={() => setInputTab('upload')}
              >
                <Upload className="h-3.5 w-3.5" /> Upload Audio
              </Button>
              <Button
                size="sm"
                variant={inputTab === 'record' ? 'primary' : 'outline'}
                onClick={() => setInputTab('record')}
              >
                <Mic className="h-3.5 w-3.5" /> Record Microphone
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {inputTab === 'upload' ? (
              <label
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  handleFilePick(e.dataTransfer.files);
                }}
                className="flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-border-subtle bg-bg-main/40 p-6 text-center transition-colors hover:border-accent-cyan/60"
              >
                <FileAudio className="mb-2 h-8 w-8 text-accent-cyan" />
                <div className="text-sm font-medium text-text-primary">
                  Drag & drop machine audio or click to browse
                </div>
                <div className="mt-1 text-xs text-text-muted">
                  Supports WAV, MP3, FLAC, M4A · 0.5s – 120s · Max 15 MB (automatically normalized to 16 kHz mono WAV)
                </div>
                <input
                  type="file"
                  accept=".wav,.wave,.mp3,.flac,.m4a,.ogg,audio/*"
                  className="hidden"
                  onChange={(e) => handleFilePick(e.target.files)}
                />
              </label>
            ) : (
              <div className="space-y-3 rounded-lg border border-border-subtle bg-bg-main/50 p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex-1 min-w-[200px]">
                    <label className="mb-1 block text-[11px] text-text-muted">
                      Input Microphone Device
                    </label>
                    <select
                      value={selectedMicId}
                      onChange={(e) => setSelectedMicId(e.target.value)}
                      disabled={recState !== 'idle'}
                      className="h-8 w-full rounded border border-border-subtle bg-bg-secondary px-2 text-xs"
                    >
                      {micDevices.length === 0 ? (
                        <option value="">Default System Microphone (permission needed)</option>
                      ) : (
                        micDevices.map((d, idx) => (
                          <option key={d.deviceId || idx} value={d.deviceId}>
                            {d.label || `Microphone ${idx + 1}`}
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                  <div className="font-mono text-lg font-semibold text-accent-cyan tabular-nums">
                    {Math.floor(recSeconds / 60)}:
                    {(recSeconds % 60).toString().padStart(2, '0')}
                  </div>
                </div>

                <canvas
                  ref={liveCanvasRef}
                  width={700}
                  height={64}
                  className="h-16 w-full rounded border border-border-subtle bg-[#0B1220]"
                />

                {micError && (
                  <div className="flex items-start gap-2 rounded border border-status-critical/40 bg-status-critical/10 p-2.5 text-status-critical">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{micError}</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex gap-2">
                    {recState === 'idle' ? (
                      <Button size="sm" onClick={startRecording}>
                        <Mic className="h-3.5 w-3.5" />
                        Start Recording
                      </Button>
                    ) : (
                      <>
                        <Button size="sm" variant="secondary" onClick={pauseOrResumeRecording}>
                          {recState === 'recording' ? (
                            <>
                              <Pause className="h-3.5 w-3.5" /> Pause
                            </>
                          ) : (
                            <>
                              <Play className="h-3.5 w-3.5" /> Resume
                            </>
                          )}
                        </Button>
                        <Button size="sm" variant="danger" onClick={stopRecording}>
                          <Square className="h-3.5 w-3.5" /> Stop Capture
                        </Button>
                      </>
                    )}
                    {preparedWavFile && recState === 'idle' && (
                      <Button size="sm" variant="outline" onClick={clearAudio}>
                        <RotateCcw className="h-3.5 w-3.5" /> Re-record
                      </Button>
                    )}
                  </div>
                  <span className="text-[11px] text-text-muted">
                    Browser limitation: hardware MEMS/AGC DSP depends on OS driver support.
                  </span>
                </div>
              </div>
            )}

            {audioValidationErr && (
              <div className="rounded-md border border-status-critical/40 bg-status-critical/10 px-3 py-2 text-xs text-status-critical">
                {audioValidationErr}
              </div>
            )}

            {origMeta && preparedWavFile && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border-subtle bg-bg-elevated/40 px-3 py-2 text-xs">
                <div>
                  <span className="font-semibold text-text-primary">{origMeta.name}</span>
                  <span className="ml-2 font-mono text-[11px] text-text-muted">
                    {formatBytes(origMeta.size)} · {formatDuration(audioFeatures?.durationS)}
                  </span>
                  {origMeta.note && (
                    <div className="text-[11px] text-text-muted">{origMeta.note}</div>
                  )}
                </div>
                <Button size="sm" variant="ghost" onClick={clearAudio}>
                  Remove
                </Button>
              </div>
            )}

            {/* WaveSurfer Waveform */}
            <WaveformPlayer audioUrl={audioUrl} />
          </CardContent>
        </Card>
      </div>

      {/* Live Returned Analysis Banner (strictly only after backend returns!) */}
      {latestResult && (
        <Card className="border-accent-cyan/40">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-accent-cyan" />
              Backend AI Inference Result — {latestResult.model_version}
            </CardTitle>
            <Link to={`/reports/${latestResult.analysis_id}`}>
              <Button size="sm">Open Full Health Assessment Report →</Button>
            </Link>
          </CardHeader>
          {selectedMachine &&
            getScopeWarnings(
              selectedMachine.machine_type,
              selectedMachine.machine_model_id,
              matchingModel?.weak_scope_flags
            ).length > 0 && (
              <div className="mx-6 mb-2 space-y-1.5">
                {getScopeWarnings(
                  selectedMachine.machine_type,
                  selectedMachine.machine_model_id,
                  matchingModel?.weak_scope_flags
                ).map((warnText) => (
                  <div
                    key={warnText}
                    className="rounded border border-status-warning/40 bg-status-warning/10 px-3 py-1.5 text-xs text-status-warning"
                  >
                    {warnText}
                  </div>
                ))}
              </div>
            )}
          <CardContent className="space-y-4">
            <div className="flex flex-col gap-6 lg:flex-row lg:items-center">
              <CircularScoreGauge
                score={latestResult.anomaly_score}
                warningThreshold={latestResult.warning_threshold}
                criticalThreshold={latestResult.critical_threshold}
                status={latestResult.status}
              />
              <div className="grid flex-1 gap-4 sm:grid-cols-2 lg:grid-cols-5 text-xs">
                <div>
                  <span className="text-text-muted">Classification</span>
                  <div className="mt-1">
                    <StatusBadge status={latestResult.status} />
                  </div>
                </div>
                <div>
                  <span className="text-text-muted">Anomaly Score (MSE)</span>
                  <div className="mt-1 font-mono text-lg font-semibold tabular-nums">
                    {latestResult.anomaly_score.toFixed(4)}
                  </div>
                </div>
                <div>
                  <span className="text-text-muted">Health Index</span>
                  <div className="mt-1 font-mono text-lg font-semibold text-accent-cyan tabular-nums">
                    {latestResult.health_score.toFixed(1)} / 100
                  </div>
                </div>
                <div>
                  <span className="text-text-muted">Thresholds (Warn / Crit)</span>
                  <div className="mt-1 font-mono text-xs tabular-nums text-text-secondary">
                    {latestResult.warning_threshold.toFixed(4)} /{' '}
                    {latestResult.critical_threshold.toFixed(4)}
                  </div>
                </div>
                <div>
                  <span className="text-text-muted">Confidence / Latency</span>
                  <div className="mt-1 font-mono text-xs text-text-secondary">
                    {latestResult.confidence} · {latestResult.latency_ms.toFixed(1)} ms
                  </div>
                </div>
              </div>
            </div>

            {latestResult.per_frame_errors && latestResult.per_frame_errors.length > 0 && (
              <PerFrameErrorChart
                errors={latestResult.per_frame_errors}
                durationS={latestResult.duration_s}
                warningThreshold={latestResult.warning_threshold}
                criticalThreshold={latestResult.critical_threshold}
              />
            )}
          </CardContent>
        </Card>
      )}

      {/* Acoustic Analysis Laboratory: Real STFT Spectrogram, FFT Spectrum & DSP Features */}
      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Frequency-Domain STFT Spectrogram</CardTitle>
            <span className="font-mono text-[11px] text-text-muted">Real PCM FFT</span>
          </CardHeader>
          <CardContent>
            <SpectrogramCanvas
              spectrogramDb={audioFeatures?.spectrogramDb ?? []}
              durationS={audioFeatures?.durationS ?? 0}
              maxFreqHz={audioFeatures?.maxFreqHz ?? 8000}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Mean Frequency Spectrum (0–8 kHz)</CardTitle>
            <span className="font-mono text-[11px] text-text-muted">Real FFT Bins</span>
          </CardHeader>
          <CardContent>
            <FrequencySpectrumChart spectrum={audioFeatures?.frequencySpectrum ?? []} />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Extracted Acoustic Signal Features</CardTitle>
          <span className="font-mono text-[11px] text-text-muted">Time & Spectral DSP</span>
        </CardHeader>
        <CardContent>
          <AcousticFeaturesGrid features={audioFeatures} />
        </CardContent>
      </Card>

      <MachineFormModal
        open={addMachineOpen}
        onClose={() => setAddMachineOpen(false)}
        onSuccess={(m) => setSelectedMachineId(m.id)}
      />
    </div>
  );
}
