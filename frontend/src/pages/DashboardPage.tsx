import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Eye,
  Mic,
  Plus,
  Server,
  ShieldAlert,
} from 'lucide-react';
import {
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { MachineFormModal } from '@/components/machine/MachineFormModal';
import {
  ApiErrorBanner,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  Skeleton,
  StatusBadge,
} from '@/components/ui/Primitives';
import { useAlertsQuery, useAnalysesQuery, useMachinesQuery } from '@/hooks/useSunoGuardData';
import { formatRelativeTime, formatTimestamp } from '@/lib/utils';
import { useAppStore } from '@/stores/useAppStore';
import type { AnalysisRecord } from '@/types/api';

function getGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good Morning';
  if (hr < 17) return 'Good Afternoon';
  return 'Good Evening';
}

export function DashboardPage() {
  const { operatorName } = useAppStore();
  const machinesQ = useMachinesQuery();
  const analysesQ = useAnalysesQuery();
  const alertsQ = useAlertsQuery(false);

  const [addModalOpen, setAddModalOpen] = useState(false);

  const latestByMachine = useMemo(() => {
    const map = new Map<string, AnalysisRecord>();
    for (const a of analysesQ.data ?? []) {
      const prev = map.get(a.machine_id);
      if (!prev || new Date(a.created_at) > new Date(prev.created_at)) {
        map.set(a.machine_id, a);
      }
    }
    return map;
  }, [analysesQ.data]);

  const kpis = useMemo(() => {
    const machines = machinesQ.data ?? [];
    let healthy = 0;
    let underObservation = 0;
    let critical = 0;
    let insufficient = 0;

    for (const m of machines) {
      const latest = latestByMachine.get(m.id);
      if (!latest) {
        insufficient += 1;
      } else if (latest.status === 'Healthy') {
        healthy += 1;
      } else if (latest.status === 'Warning') {
        underObservation += 1;
      } else if (latest.status === 'Critical') {
        critical += 1;
      }
    }
    return {
      total: machines.length,
      healthy,
      underObservation,
      criticalAlerts: (alertsQ.data ?? []).filter((al) => al.severity === 'Critical').length,
      criticalMachines: critical,
      insufficient,
      totalAnalyses: analysesQ.data?.length ?? 0,
    };
  }, [machinesQ.data, latestByMachine, alertsQ.data, analysesQ.data]);

  const donutData = useMemo(
    () =>
      [
        { name: 'Healthy', value: kpis.healthy, color: '#25C991' },
        { name: 'Warning', value: kpis.underObservation, color: '#F5B942' },
        { name: 'Critical', value: kpis.criticalMachines, color: '#F06464' },
        { name: 'Insufficient Data', value: kpis.insufficient, color: '#91A1B5' },
      ].filter((d) => d.value > 0),
    [kpis]
  );

  const trendSeries = useMemo(
    () =>
      [...(analysesQ.data ?? [])]
        .slice(0, 20)
        .reverse()
        .map((a, i) => ({
          idx: `#${i + 1}`,
          time: new Date(a.created_at).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          }),
          anomalyScore: a.anomaly_score,
          healthScore: a.health_score,
        })),
    [analysesQ.data]
  );

  const recentAnomalies = useMemo(
    () =>
      (machinesQ.data ?? [])
        .map((m) => ({ machine: m, latest: latestByMachine.get(m.id) }))
        .sort((a, b) => (b.latest?.anomaly_score ?? -1) - (a.latest?.anomaly_score ?? -1))
        .slice(0, 6),
    [machinesQ.data, latestByMachine]
  );

  const activityEvents = useMemo(() => {
    const evs: { id: string; time: string; title: string; detail: string; status: string }[] = [];
    for (const a of (analysesQ.data ?? []).slice(0, 6)) {
      evs.push({
        id: `an-${a.id}`,
        time: a.created_at,
        title:
          a.status === 'Healthy'
            ? 'Machine analysis generated'
            : 'Abnormal acoustic pattern detected',
        detail: `${a.machine_name} · ${a.recording_name || 'recording'} (score ${a.anomaly_score.toFixed(4)})`,
        status: a.status,
      });
    }
    for (const al of (alertsQ.data ?? []).slice(0, 4)) {
      evs.push({
        id: `al-${al.id}`,
        time: al.created_at,
        title: 'Maintenance alert created',
        detail: al.message,
        status: al.severity,
      });
    }
    return evs
      .sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime())
      .slice(0, 8);
  }, [analysesQ.data, alertsQ.data]);

  const apiError = machinesQ.error || analysesQ.error || alertsQ.error;

  const kpiCards = [
    {
      label: 'Total Machines',
      value: kpis.total,
      sub: 'Registered industrial units',
      icon: Server,
      color: 'text-accent-cyan',
    },
    {
      label: 'Healthy Machines',
      value: kpis.healthy,
      sub: 'Verified healthy latest run',
      icon: CheckCircle2,
      color: 'text-status-healthy',
    },
    {
      label: 'Machines Under Observation',
      value: kpis.underObservation,
      sub: 'Warning status active',
      icon: Eye,
      color: 'text-status-warning',
    },
    {
      label: 'Critical Alerts',
      value: kpis.criticalAlerts,
      sub: 'Unacknowledged critical pages',
      icon: ShieldAlert,
      color: 'text-status-critical',
    },
    {
      label: 'Total Audio Analyses',
      value: kpis.totalAnalyses,
      sub: 'Evaluated acoustic clips',
      icon: Activity,
      color: 'text-accent-blue',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Welcome Section */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight text-text-primary">
            {getGreeting()}, {operatorName.split(' ')[0]}
          </h1>
          <p className="mt-1 text-[13px] text-text-secondary">
            Here&apos;s your industrial acoustic monitoring overview.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button variant="secondary" onClick={() => setAddModalOpen(true)}>
            <Plus className="h-4 w-4" />
            Add Machine
          </Button>
          <Link to="/analysis">
            <Button size="lg">
              <Mic className="h-4 w-4" />+ Analyze Machine Sound
            </Button>
          </Link>
        </div>
      </div>

      {apiError && (
        <ApiErrorBanner
          message={apiError.message}
          onRetry={() => {
            machinesQ.refetch();
            analysesQ.refetch();
            alertsQ.refetch();
          }}
        />
      )}

      {/* 5 KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <motion.div key={card.label} whileHover={{ y: -2 }} transition={{ duration: 0.15 }}>
              <Card className="h-full">
                <CardContent className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-medium text-text-muted">{card.label}</div>
                    <div className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${card.color}`}>
                      {machinesQ.isLoading ? <Skeleton className="h-7 w-10" /> : card.value}
                    </div>
                    <div className="mt-1 text-[11px] text-text-secondary">{card.sub}</div>
                  </div>
                  <div className={`rounded-md border border-border-subtle bg-bg-elevated p-2 ${card.color}`}>
                    <Icon className="h-4 w-4" />
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          );
        })}
      </div>

      {/* Machine Health Donut + Machine Performance Trends */}
      <div className="grid gap-6 xl:grid-cols-12">
        <Card className="xl:col-span-5">
          <CardHeader>
            <CardTitle>Machine Health Overview</CardTitle>
            <span className="font-mono text-[11px] text-text-muted">Fleet Distribution</span>
          </CardHeader>
          <CardContent>
            {donutData.length === 0 ? (
              <EmptyState
                icon={<Server className="h-5 w-5" />}
                title="No machines registered"
                description="Register equipment to inspect healthy vs warning/critical fleet distribution."
              />
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={donutData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={58}
                      outerRadius={86}
                      paddingAngle={3}
                    >
                      {donutData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#111E30',
                        borderColor: '#213247',
                        fontSize: 12,
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="xl:col-span-7">
          <CardHeader>
            <CardTitle>Machine Performance Trends</CardTitle>
            <span className="font-mono text-[11px] text-text-muted">
              Latest {trendSeries.length} Evaluations
            </span>
          </CardHeader>
          <CardContent>
            {trendSeries.length === 0 ? (
              <EmptyState
                icon={<Activity className="h-5 w-5" />}
                title="No historical trend data"
                description="Evaluations submitted to /v1/analyze appear here chronologically."
              />
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trendSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#213247" />
                    <XAxis dataKey="time" stroke="#91A1B5" fontSize={11} />
                    <YAxis yAxisId="left" stroke="#20D5E8" fontSize={11} />
                    <YAxis yAxisId="right" orientation="right" stroke="#25C991" fontSize={11} domain={[0, 100]} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#111E30',
                        borderColor: '#213247',
                        fontSize: 12,
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Line
                      yAxisId="left"
                      type="monotone"
                      dataKey="anomalyScore"
                      stroke="#20D5E8"
                      strokeWidth={2}
                      name="Anomaly MSE"
                    />
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="healthScore"
                      stroke="#25C991"
                      strokeWidth={2}
                      name="Health Score"
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent Anomalies Table + Recent Activity Feed */}
      <div className="grid gap-6 xl:grid-cols-12">
        <Card className="xl:col-span-7">
          <CardHeader>
            <CardTitle>Recent Anomalies & Fleet Status</CardTitle>
            <Link to="/machines" className="text-xs font-medium text-accent-cyan hover:underline">
              All Machines
            </Link>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            {recentAnomalies.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  icon={<Server className="h-5 w-5" />}
                  title="No machines registered"
                  description="Add a machine or enable Demo Mode in Settings to inspect fleet telemetry."
                />
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border-subtle text-[11px] uppercase tracking-wider text-text-muted">
                    <th className="px-4 py-3">Machine Name</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Anomaly Score</th>
                    <th className="px-4 py-3">Health Status</th>
                    <th className="px-4 py-3">Last Analysis</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {recentAnomalies.map(({ machine, latest }) => (
                    <tr key={machine.id} className="hover:bg-bg-elevated/40">
                      <td className="px-4 py-3 font-medium text-text-primary">
                        <Link to={`/machines/${machine.id}`} className="hover:text-accent-cyan">
                          {machine.name}
                        </Link>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-text-muted">
                        {machine.machine_type}/{machine.machine_model_id}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums">
                        {latest ? latest.anomaly_score.toFixed(4) : '—'}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={latest ? latest.status : 'Insufficient Data'} />
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-text-muted">
                        {latest ? formatRelativeTime(latest.created_at) : 'Never'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          to={latest ? `/reports/${latest.id}` : `/analysis?machine=${machine.id}`}
                          className="font-medium text-accent-cyan hover:underline"
                        >
                          {latest ? 'Report' : 'Analyse'}
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>

        <Card className="xl:col-span-5">
          <CardHeader>
            <CardTitle>Recent Activity</CardTitle>
            <Link to="/history" className="text-xs font-medium text-accent-cyan hover:underline">
              Full Log
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {activityEvents.length === 0 ? (
              <EmptyState
                icon={<AlertTriangle className="h-5 w-5" />}
                title="No recent monitoring events"
                description="Audio uploads, anomaly detections, and maintenance alerts appear chronologically here."
              />
            ) : (
              activityEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-md border border-border-subtle bg-bg-main/60 p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-text-primary">{ev.title}</span>
                    <StatusBadge status={ev.status} />
                  </div>
                  <p className="mt-1 truncate text-text-secondary">{ev.detail}</p>
                  <div className="mt-1 font-mono text-[10px] text-text-muted">
                    {formatTimestamp(ev.time)}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <MachineFormModal open={addModalOpen} onClose={() => setAddModalOpen(false)} />
    </div>
  );
}
