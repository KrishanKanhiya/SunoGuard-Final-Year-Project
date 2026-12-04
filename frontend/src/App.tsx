import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from '@/components/layout/AppShell';
import { ToastViewport } from '@/components/ui/ToastViewport';
import { AlertsPage } from '@/pages/AlertsPage';
import { AnalysisPage } from '@/pages/AnalysisPage';
import { AnalyticsPage } from '@/pages/AnalyticsPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { HistoryPage } from '@/pages/HistoryPage';
import { LoginPage } from '@/pages/LoginPage';
import { MachineDetailPage } from '@/pages/MachineDetailPage';
import { MachinesPage } from '@/pages/MachinesPage';
import { ModelsPage } from '@/pages/ModelsPage';
import {
  InsightsPage,
  LiveMonitoringPage,
  RecordingsPage,
} from '@/pages/RecordingsInsightsPages';
import { RegisterPage } from '@/pages/RegisterPage';
import { ReportDetailPage } from '@/pages/ReportDetailPage';
import { ReportsIndexPage } from '@/pages/ReportsIndexPage';
import { SettingsPage } from '@/pages/SettingsPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      refetchOnWindowFocus: false,
    },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route
            path="/*"
            element={
              <AppShell>
                <Routes>
                  <Route path="/" element={<Navigate to="/dashboard" replace />} />
                  <Route path="/dashboard" element={<DashboardPage />} />
                  <Route path="/machines" element={<MachinesPage />} />
                  <Route path="/machines/:machineId" element={<MachineDetailPage />} />
                  <Route path="/monitoring" element={<LiveMonitoringPage />} />
                  <Route path="/analysis" element={<AnalysisPage />} />
                  <Route path="/recordings" element={<RecordingsPage />} />
                  <Route path="/history" element={<HistoryPage />} />
                  <Route path="/reports" element={<ReportsIndexPage />} />
                  <Route path="/reports/:analysisId" element={<ReportDetailPage />} />
                  <Route path="/insights" element={<InsightsPage />} />
                  <Route path="/analytics" element={<AnalyticsPage />} />
                  <Route path="/alerts" element={<AlertsPage />} />
                  <Route path="/models" element={<ModelsPage />} />
                  <Route path="/settings" element={<SettingsPage />} />
                  <Route path="*" element={<Navigate to="/dashboard" replace />} />
                </Routes>
              </AppShell>
            }
          />
        </Routes>
        <ToastViewport />
      </BrowserRouter>
    </QueryClientProvider>
  );
}

export default App;
