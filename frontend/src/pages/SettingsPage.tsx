import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LogOut, RefreshCw, Server, ShieldAlert } from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  StatusBadge,
} from '@/components/ui/Primitives';
import { useToastStore } from '@/components/ui/ToastViewport';
import { useHealthQuery, useReadyQuery } from '@/hooks/useSunoGuardData';
import { MOCKS_ENABLED_BY_ENV, useAppStore } from '@/stores/useAppStore';
import { useQueryClient } from '@tanstack/react-query';

export function SettingsPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const pushToast = useToastStore((s) => s.push);
  const store = useAppStore();

  const [apiUrlInput, setApiUrlInput] = useState(store.apiBaseUrl);

  const healthQ = useHealthQuery();
  const readyQ = useReadyQuery();

  const saveConnection = async (e: React.FormEvent) => {
    e.preventDefault();
    store.setApiBaseUrl(apiUrlInput);
    await qc.invalidateQueries();
    pushToast({
      kind: 'success',
      title: 'Backend Proxy Path Updated',
      message: `Target set to ${apiUrlInput || '/api'}`,
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[28px] font-semibold tracking-tight text-text-primary">
          Platform Settings
        </h1>
        <p className="mt-1 text-[13px] text-text-secondary">
          Manage API endpoints, acoustic capture preferences, theme, and system diagnostics.
        </p>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        {/* SYSTEM: API & Database Connection */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Server className="h-4 w-4 text-accent-cyan" />
              System & FastAPI Connection
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <form onSubmit={saveConnection} className="space-y-3">
              <div>
                <label className="mb-1 block font-medium text-text-secondary">
                  API Proxy / Base Path
                </label>
                <input
                  value={apiUrlInput}
                  onChange={(e) => setApiUrlInput(e.target.value)}
                  className="h-9 w-full rounded-md border border-border-subtle bg-bg-main px-3 font-mono text-xs"
                />
                <p className="mt-1 text-[11px] text-text-muted">
                  Defaults to <code className="font-mono">/api</code> so the Vite/Nginx proxy attaches <code className="font-mono">X-API-Key</code> server-side with zero secrets in browser JS.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" size="sm">
                  Save & Reconnect
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    healthQ.refetch();
                    readyQ.refetch();
                  }}
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Test Probe
                </Button>
              </div>
            </form>

            <div className="grid grid-cols-2 gap-3 rounded-md border border-border-subtle bg-bg-main/60 p-3 font-mono text-[11px]">
              <div>
                <span className="block text-text-muted">API Health</span>
                <StatusBadge status={healthQ.data?.status === 'ok' ? 'Healthy' : 'Critical'} />
              </div>
              <div>
                <span className="block text-text-muted">Database Status</span>
                <StatusBadge status={readyQ.data?.db_reachable ? 'Healthy' : 'Critical'} />
              </div>
              <div>
                <span className="block text-text-muted">Release Version</span>
                <span>{readyQ.data?.release_version ?? '—'}</span>
              </div>
              <div>
                <span className="block text-text-muted">Loaded Bundles</span>
                <span>{readyQ.data ? `${readyQ.data.models_loaded} models` : '—'}</span>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-md border border-status-warning/30 bg-status-warning/5 p-3">
              <div>
                <div className="flex items-center gap-1.5 font-semibold text-status-warning">
                  <ShieldAlert className="h-4 w-4" /> Demonstration Data Mode
                </div>
                <p className="mt-0.5 text-[11px] text-text-secondary">
                  {MOCKS_ENABLED_BY_ENV
                    ? 'Explicit dev flag VITE_USE_MOCKS=true is active; toggle local fixtures for UI preview.'
                    : 'Synthetic mock data is disabled (VITE_USE_MOCKS=false). All screens use live FastAPI endpoints.'}
                </p>
              </div>
              {MOCKS_ENABLED_BY_ENV ? (
                <input
                  type="checkbox"
                  checked={store.demoMode}
                  onChange={(e) => store.setDemoMode(e.target.checked)}
                  aria-label="Toggle Demonstration Data Mode"
                  className="h-4 w-4 accent-accent-cyan"
                />
              ) : (
                <span className="rounded border border-border-subtle px-2 py-0.5 font-mono text-[10px] text-text-muted">
                  LIVE ONLY
                </span>
              )}
            </div>
          </CardContent>
        </Card>

        {/* GENERAL */}
        <Card>
          <CardHeader>
            <CardTitle>General & Workspace Appearance</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div>
              <label className="mb-1 block font-medium text-text-secondary">Workspace Name</label>
              <input
                value={store.workspaceName}
                onChange={(e) => store.updatePreferences({ workspaceName: e.target.value })}
                className="h-9 w-full rounded-md border border-border-subtle bg-bg-main px-3 text-xs"
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-medium text-text-secondary">Operator Name</label>
                <input
                  value={store.operatorName}
                  onChange={(e) => store.updatePreferences({ operatorName: e.target.value })}
                  className="h-9 w-full rounded-md border border-border-subtle bg-bg-main px-3 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-text-secondary">Operator Role</label>
                <input
                  value={store.operatorRole}
                  onChange={(e) => store.updatePreferences({ operatorRole: e.target.value })}
                  className="h-9 w-full rounded-md border border-border-subtle bg-bg-main px-3 text-xs"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block font-medium text-text-secondary">Operator Email</label>
              <input
                type="email"
                value={store.operatorEmail}
                onChange={(e) => store.updatePreferences({ operatorEmail: e.target.value })}
                className="h-9 w-full rounded-md border border-border-subtle bg-bg-main px-3 text-xs"
              />
            </div>
            <div className="flex items-center justify-between rounded-md border border-border-subtle bg-bg-main/60 px-3 py-2.5">
              <div>
                <div className="font-medium text-text-primary">Local Operator Session</div>
                <div className="text-[11px] text-text-muted">
                  Authenticates against FastAPI via configured <code className="font-mono">X-API-Key</code>.
                </div>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  store.logoutSession();
                  navigate('/login');
                }}
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out / Switch
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-medium text-text-secondary">Appearance</label>
                <select
                  value={store.theme}
                  onChange={(e) => store.setTheme(e.target.value as 'dark' | 'light')}
                  className="h-9 w-full rounded-md border border-border-subtle bg-bg-main px-2.5 text-xs"
                >
                  <option value="dark">Industrial Dark (#0B1220)</option>
                  <option value="light">Clean Daylight (#F4F7FB)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-text-secondary">Language / Units</label>
                <select
                  value={store.language}
                  onChange={(e) => store.updatePreferences({ language: e.target.value })}
                  className="h-9 w-full rounded-md border border-border-subtle bg-bg-main px-2.5 text-xs"
                >
                  <option value="English (Industrial SI)">English (Industrial SI)</option>
                </select>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* AUDIO & AI */}
        <Card>
          <CardHeader>
            <CardTitle>Audio Capture & AI Preferences</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-medium text-text-secondary">
                  Preferred Capture Format
                </label>
                <select
                  value={store.preferredAudioFormat}
                  onChange={(e) =>
                    store.updatePreferences({
                      preferredAudioFormat: e.target.value as 'wav' | 'flac',
                    })
                  }
                  className="h-9 w-full rounded-md border border-border-subtle bg-bg-main px-2.5 text-xs"
                >
                  <option value="wav">16 kHz Mono PCM WAV (Backend Native)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-text-secondary">
                  Telemetry Polling Interval
                </label>
                <select
                  value={store.pollingIntervalMs}
                  onChange={(e) =>
                    store.updatePreferences({ pollingIntervalMs: Number(e.target.value) })
                  }
                  className="h-9 w-full rounded-md border border-border-subtle bg-bg-main px-2.5 text-xs"
                >
                  <option value={5000}>5 seconds</option>
                  <option value={15000}>15 seconds</option>
                  <option value={30000}>30 seconds</option>
                </select>
              </div>
            </div>
            <p className="text-[11px] text-text-muted">
              Threshold calibration is managed per-machine using verified healthy audio overlays (`mean_std(1.5, 3.0)`) under each Machine&apos;s Settings tab.
            </p>
          </CardContent>
        </Card>

        {/* NOTIFICATIONS */}
        <Card>
          <CardHeader>
            <CardTitle>Notification Preferences</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            {[
              { key: 'notifyInApp', label: 'In-app toast alerts for completed evaluations' },
              { key: 'notifyOnWarning', label: 'Highlight Warning severity transitions' },
              { key: 'notifyOnCritical', label: 'Highlight Critical anomaly transitions' },
            ].map((item) => (
              <label key={item.key} className="flex items-center justify-between py-1">
                <span className="text-text-secondary">{item.label}</span>
                <input
                  type="checkbox"
                  checked={Boolean(store[item.key as keyof typeof store])}
                  onChange={(e) =>
                    store.updatePreferences({ [item.key]: e.target.checked } as Record<string, unknown>)
                  }
                  className="h-4 w-4 accent-accent-cyan"
                />
              </label>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
