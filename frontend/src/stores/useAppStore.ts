import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export const MOCKS_ENABLED_BY_ENV = import.meta.env.VITE_USE_MOCKS === 'true';

export interface MaintenanceNote {
  id: string;
  targetId: string;
  author: string;
  text: string;
  createdAt: string;
}

export interface AudioPreviewRecord {
  objectUrl: string;
  fileName: string;
  sampleRate: number;
  durationS: number;
  features?: import('@/types/api').ExtractedAudioFeatures;
}

interface AppState {
  theme: 'dark' | 'light';
  sidebarCollapsed: boolean;
  apiBaseUrl: string;
  workspaceName: string;
  operatorName: string;
  operatorEmail: string;
  operatorRole: string;
  authenticated: boolean;
  sessionExpired: boolean;
  language: string;
  preferredAudioFormat: 'wav' | 'flac';
  defaultModelScope: string;
  notifyInApp: boolean;
  notifyOnWarning: boolean;
  notifyOnCritical: boolean;
  pollingIntervalMs: number;
  demoMode: boolean;
  maintenanceNotes: MaintenanceNote[];

  setTheme: (theme: 'dark' | 'light') => void;
  toggleTheme: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  setApiBaseUrl: (apiBaseUrl: string) => void;
  updatePreferences: (patch: Partial<AppState>) => void;
  loginDevSession: (params: {
    email: string;
    name?: string;
    workspace?: string;
  }) => void;
  logoutSession: () => void;
  setSessionExpired: (expired: boolean) => void;
  setDemoMode: (enabled: boolean) => void;
  addMaintenanceNote: (targetId: string, text: string, author?: string) => void;
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      theme: 'dark',
      sidebarCollapsed: false,
      apiBaseUrl: import.meta.env.VITE_API_BASE_URL || '/api',
      workspaceName: 'Plant Alpha — Predictive Acoustics',
      operatorName: 'Krishan Kanhiya',
      operatorEmail: 'engineer@plant-alpha.io',
      operatorRole: 'Reliability Engineer',
      authenticated: true,
      sessionExpired: false,
      language: 'English (Industrial SI)',
      preferredAudioFormat: 'wav',
      defaultModelScope: 'auto',
      notifyInApp: true,
      notifyOnWarning: true,
      notifyOnCritical: true,
      pollingIntervalMs: 15000,
      demoMode: false,
      maintenanceNotes: [],

      setTheme: (theme) => {
        document.documentElement.setAttribute('data-theme', theme);
        set({ theme });
      },
      toggleTheme: () => {
        const next = get().theme === 'dark' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', next);
        set({ theme: next });
      },
      setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),
      setApiBaseUrl: (apiBaseUrl) =>
        set({ apiBaseUrl: (apiBaseUrl || '/api').replace(/\/+$/, '') || '/api' }),
      updatePreferences: (patch) => set(patch),
      loginDevSession: ({ email, name, workspace }) =>
        set((s) => ({
          authenticated: true,
          sessionExpired: false,
          operatorEmail: email,
          operatorName: name ?? s.operatorName,
          workspaceName: workspace ?? s.workspaceName,
        })),
      logoutSession: () => set({ authenticated: false }),
      setSessionExpired: (sessionExpired) => set({ sessionExpired }),
      setDemoMode: (demoMode) => set({ demoMode: MOCKS_ENABLED_BY_ENV ? demoMode : false }),
      addMaintenanceNote: (targetId, text, author) => {
        const note: MaintenanceNote = {
          id: crypto.randomUUID(),
          targetId,
          author: author || get().operatorName,
          text: text.trim(),
          createdAt: new Date().toISOString(),
        };
        if (!note.text) return;
        set({ maintenanceNotes: [note, ...get().maintenanceNotes] });
      },
    }),
    {
      name: 'sunoguard-app-settings-v2',
      onRehydrateStorage: () => (state) => {
        if (state) {
          document.documentElement.setAttribute('data-theme', state.theme);
          if (!MOCKS_ENABLED_BY_ENV && state.demoMode) {
            state.demoMode = false;
          }
        }
      },
    }
  )
);

interface SessionAudioState {
  previewsByAnalysisId: Record<string, AudioPreviewRecord>;
  registerPreview: (analysisId: string, preview: AudioPreviewRecord) => void;
  clearAllPreviews: () => void;
}

export const useAudioSessionStore = create<SessionAudioState>((set, get) => ({
  previewsByAnalysisId: {},
  registerPreview: (analysisId, preview) => {
    const existing = get().previewsByAnalysisId[analysisId];
    if (existing && existing.objectUrl !== preview.objectUrl) {
      URL.revokeObjectURL(existing.objectUrl);
    }
    set({
      previewsByAnalysisId: {
        ...get().previewsByAnalysisId,
        [analysisId]: preview,
      },
    });
  },
  clearAllPreviews: () => {
    Object.values(get().previewsByAnalysisId).forEach((item) => {
      URL.revokeObjectURL(item.objectUrl);
    });
    set({ previewsByAnalysisId: {} });
  },
}));
