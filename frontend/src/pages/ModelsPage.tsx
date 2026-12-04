import { Cpu, ShieldCheck } from 'lucide-react';
import {
  ApiErrorBanner,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  StatusBadge,
} from '@/components/ui/Primitives';
import { useModelsQuery, useReadyQuery } from '@/hooks/useSunoGuardData';

export function ModelsPage() {
  const modelsQ = useModelsQuery();
  const readyQ = useReadyQuery();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[28px] font-semibold tracking-tight text-text-primary">
          Model Information
        </h1>
        <p className="mt-1 text-[13px] text-text-secondary">
          Live metadata from preloaded ONNX / TorchScript anomaly detection bundles, distinct from offline MIMII evaluation metrics.
        </p>
      </div>

      {modelsQ.error && (
        <ApiErrorBanner message={modelsQ.error.message} onRetry={() => modelsQ.refetch()} />
      )}

      {/* Architecture & Dataset Card */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardContent className="space-y-1 text-xs">
            <div className="text-text-muted">Active Release & Integrity</div>
            <div className="font-mono text-lg font-semibold text-accent-cyan">
              v{readyQ.data?.release_version ?? '1.0.0'}
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-text-secondary">
              <ShieldCheck className="h-3.5 w-3.5 text-status-healthy" />
              {readyQ.data ? `${readyQ.data.checksums_verified_count} SHA-256 files verified` : 'Pending readiness check'}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="space-y-1 text-xs">
            <div className="text-text-muted">Input & Feature Extraction</div>
            <div className="font-mono text-sm font-semibold text-text-primary">
              16 kHz Mono · 128-bin Log-Mel
            </div>
            <div className="text-[11px] text-text-secondary">
              Frame stack=5 (640-D), clip_dc DC centering, train-only scaler
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="space-y-1 text-xs">
            <div className="text-text-muted">Architecture & Calibration</div>
            <div className="font-mono text-sm font-semibold text-text-primary">
              DenseAutoencoder (`dense_ae`)
            </div>
            <div className="text-[11px] text-text-secondary">
              Unsupervised normal-only MSE · mean_std(1.5, 3.0) · MIMII 6 dB (CC BY-SA 4.0)
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-accent-cyan" />
            Loaded Inference Scopes ({modelsQ.data?.length ?? 0})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border-subtle text-[11px] uppercase tracking-wider text-text-muted">
                  <th className="px-4 py-3">Scope</th>
                  <th className="px-4 py-3">Model Version</th>
                  <th className="px-4 py-3">Architecture</th>
                  <th className="px-4 py-3">Granularity</th>
                  <th className="px-4 py-3">Base Warn / Crit</th>
                  <th className="px-4 py-3">Val Clips</th>
                  <th className="px-4 py-3">Disclosed Caveats</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {(modelsQ.data ?? []).map((m) => (
                  <tr key={m.version_tag} className="hover:bg-bg-elevated/40">
                    <td className="px-4 py-3 font-mono font-semibold text-accent-cyan">
                      {m.scope}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-text-primary">
                      {m.version_tag}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px]">{m.model_type}</td>
                    <td className="px-4 py-3 text-text-secondary">{m.granularity}</td>
                    <td className="px-4 py-3 font-mono text-[11px] tabular-nums">
                      {m.warning_threshold.toFixed(4)} / {m.critical_threshold.toFixed(4)}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums">{m.n_val_clips}</td>
                    <td className="px-4 py-3">
                      {m.weak_scope_flags.length === 0 ? (
                        <StatusBadge status="Healthy" />
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {m.weak_scope_flags.map((f) => (
                            <span
                              key={f}
                              className="rounded border border-status-warning/40 bg-status-warning/10 px-1.5 py-0.5 font-mono text-[10px] text-status-warning"
                            >
                              {f}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
