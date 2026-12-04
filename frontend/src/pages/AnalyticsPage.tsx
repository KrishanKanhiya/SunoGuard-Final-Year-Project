import { useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ApiErrorBanner,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  StatusBadge,
} from '@/components/ui/Primitives';
import { useAnalysesQuery, useMachinesQuery } from '@/hooks/useSunoGuardData';

export function AnalyticsPage() {
  const machinesQ = useMachinesQuery();
  const analysesQ = useAnalysesQuery();

  const [selectedMachines, setSelectedMachines] = useState<string[]>([]);
  const [dateRangeDays, setDateRangeDays] = useState<number>(30);

  const scopedAnalyses = useMemo(() => {
    const cutoff = Date.now() - dateRangeDays * 86_400_000;
    return (analysesQ.data ?? []).filter((a) => {
      if (new Date(a.created_at).getTime() < cutoff) return false;
      if (selectedMachines.length > 0 && !selectedMachines.includes(a.machine_id)) return false;
      return true;
    });
  }, [analysesQ.data, selectedMachines, dateRangeDays]);

  const statusDist = useMemo(() => {
    const counts = { Healthy: 0, Warning: 0, Critical: 0 };
    for (const a of scopedAnalyses) {
      if (a.status in counts) counts[a.status as keyof typeof counts] += 1;
    }
    return [
      { status: 'Healthy', count: counts.Healthy },
      { status: 'Warning', count: counts.Warning },
      { status: 'Critical', count: counts.Critical },
    ];
  }, [scopedAnalyses]);

  const machineComparison = useMemo(() => {
    const byM = new Map<string, { name: string; scores: number[]; anomalies: number }>();
    for (const a of scopedAnalyses) {
      const entry = byM.get(a.machine_id) || { name: a.machine_name, scores: [], anomalies: 0 };
      entry.scores.push(a.anomaly_score);
      if (a.status !== 'Healthy') entry.anomalies += 1;
      byM.set(a.machine_id, entry);
    }
    return Array.from(byM.values()).map((v) => ({
      machine: v.name.slice(0, 22),
      meanScore: Number((v.scores.reduce((s, x) => s + x, 0) / v.scores.length).toFixed(4)),
      maxScore: Number(Math.max(...v.scores).toFixed(4)),
      anomalies: v.anomalies,
    }));
  }, [scopedAnalyses]);

  const dailyFrequency = useMemo(() => {
    const byDay = new Map<string, { day: string; total: number; anomalous: number }>();
    for (const a of [...scopedAnalyses].reverse()) {
      const day = a.created_at.slice(0, 10);
      const cur = byDay.get(day) || { day, total: 0, anomalous: 0 };
      cur.total += 1;
      if (a.status !== 'Healthy') cur.anomalous += 1;
      byDay.set(day, cur);
    }
    return Array.from(byDay.values());
  }, [scopedAnalyses]);

  const trendSeries = useMemo(
    () =>
      [...scopedAnalyses]
        .reverse()
        .map((a, i) => ({
          seq: `#${i + 1}`,
          score: a.anomaly_score,
          health: a.health_score,
          machine: a.machine_name,
        })),
    [scopedAnalyses]
  );

  const repeatedAnomalies = useMemo(() => {
    const counts = new Map<string, { name: string; scope: string; count: number; latestStatus: string }>();
    for (const a of scopedAnalyses) {
      if (a.status === 'Healthy') continue;
      const cur = counts.get(a.machine_id) || {
        name: a.machine_name,
        scope: `${a.machine_type}/${a.machine_model_id}`,
        count: 0,
        latestStatus: a.status,
      };
      cur.count += 1;
      counts.set(a.machine_id, cur);
    }
    return Array.from(counts.values()).sort((x, y) => y.count - x.count);
  }, [scopedAnalyses]);

  const toggleMachine = (id: string) => {
    setSelectedMachines((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-semibold tracking-tight text-text-primary">
            Machine Analytics
          </h1>
          <p className="mt-1 text-[13px] text-text-secondary">
            Historical anomaly distributions, cross-machine baselines, and evaluation frequency.
          </p>
        </div>
        <select
          value={dateRangeDays}
          onChange={(e) => setDateRangeDays(Number(e.target.value))}
          aria-label="Date window filter"
          className="h-9 rounded-md border border-border-subtle bg-bg-secondary px-3 text-xs"
        >
          <option value={7}>Last 7 Days</option>
          <option value={30}>Last 30 Days</option>
          <option value={90}>Last 90 Days</option>
          <option value={3650}>All Time</option>
        </select>
      </div>

      {analysesQ.error && (
        <ApiErrorBanner message={analysesQ.error.message} onRetry={() => analysesQ.refetch()} />
      )}

      {/* Machine multi-select filter */}
      {(machinesQ.data ?? []).length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {(machinesQ.data ?? []).map((m) => {
            const active = selectedMachines.includes(m.id);
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => toggleMachine(m.id)}
                className={`rounded-md border px-2.5 py-1 text-xs transition-colors ${
                  active
                    ? 'border-accent-cyan bg-accent-cyan/15 text-accent-cyan'
                    : 'border-border-subtle bg-bg-secondary text-text-secondary hover:text-text-primary'
                }`}
              >
                {m.name}
              </button>
            );
          })}
          {selectedMachines.length > 0 && (
            <button
              type="button"
              onClick={() => setSelectedMachines([])}
              className="px-2 text-xs text-text-muted hover:text-text-primary"
            >
              Clear selection
            </button>
          )}
        </div>
      )}

      {scopedAnalyses.length === 0 ? (
        <EmptyState
          icon={<BarChart3 className="h-6 w-6" />}
          title="No telemetry points in selected range"
          description="Submit audio analyses or broaden date/machine filters to inspect fleet charts."
        />
      ) : (
        <div className="grid gap-6 xl:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>A. Anomaly Score Trend</CardTitle>
            </CardHeader>
            <CardContent className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trendSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#26364a" />
                  <XAxis dataKey="seq" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#121e30', borderColor: '#26364a', fontSize: 12 }}
                  />
                  <Line type="monotone" dataKey="score" stroke="#22D3EE" strokeWidth={2} name="Anomaly MSE" />
                </LineChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>B. Machine Mean vs Peak Score Comparison</CardTitle>
            </CardHeader>
            <CardContent className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={machineComparison}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#26364a" />
                  <XAxis dataKey="machine" stroke="#94a3b8" fontSize={10} />
                  <YAxis stroke="#94a3b8" fontSize={11} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#121e30', borderColor: '#26364a', fontSize: 12 }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="meanScore" fill="#3B82F6" name="Mean Score" />
                  <Bar dataKey="maxScore" fill="#F59E0B" name="Max Score" />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>C. Classification Distribution</CardTitle>
            </CardHeader>
            <CardContent className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={statusDist}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#26364a" />
                  <XAxis dataKey="status" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#121e30', borderColor: '#26364a', fontSize: 12 }}
                  />
                  <Bar dataKey="count" fill="#14B8A6" name="Evaluations" />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>D. Analysis Frequency Over Time</CardTitle>
            </CardHeader>
            <CardContent className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailyFrequency}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#26364a" />
                  <XAxis dataKey="day" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#121e30', borderColor: '#26364a', fontSize: 12 }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="total" fill="#38BDF8" name="Total Runs" />
                  <Bar dataKey="anomalous" fill="#EF4444" name="Warning/Critical" />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Repeated Unusual Acoustic Pattern Summary</CardTitle>
        </CardHeader>
        <CardContent>
          {repeatedAnomalies.length === 0 ? (
            <p className="text-xs text-text-muted">
              No repeated Warning/Critical sequences observed in the current window.
            </p>
          ) : (
            <div className="space-y-2">
              {repeatedAnomalies.map((r) => (
                <div
                  key={r.name}
                  className="flex items-center justify-between rounded border border-border-subtle bg-bg-main/60 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-medium text-text-primary">{r.name}</span>{' '}
                    <span className="font-mono text-[11px] text-text-muted">({r.scope})</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-[11px] text-text-secondary">
                      {r.count} anomalous run(s)
                    </span>
                    <StatusBadge status={r.latestStatus} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
