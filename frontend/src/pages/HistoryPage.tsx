import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpDown, History } from 'lucide-react';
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
import { useAnalysesQuery, useMachinesQuery } from '@/hooks/useSunoGuardData';
import { formatDuration, formatTimestamp } from '@/lib/utils';

export function HistoryPage() {
  const [machineFilter, setMachineFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortDesc, setSortDesc] = useState(true);
  const [page, setPage] = useState(0);
  const pageSize = 15;

  const machinesQ = useMachinesQuery();
  const analysesQ = useAnalysesQuery(
    machineFilter === 'all' ? undefined : machineFilter,
    statusFilter === 'all' ? undefined : statusFilter
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = (analysesQ.data ?? []).filter((a) => {
      if (dateFrom && new Date(a.created_at) < new Date(dateFrom)) return false;
      if (dateTo && new Date(a.created_at) > new Date(`${dateTo}T23:59:59`)) return false;
      if (!q) return true;
      return (
        a.id.toLowerCase().includes(q) ||
        a.machine_name.toLowerCase().includes(q) ||
        (a.recording_name ?? '').toLowerCase().includes(q) ||
        a.model_version.toLowerCase().includes(q)
      );
    });
    list.sort((a, b) => {
      const diff = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      return sortDesc ? -diff : diff;
    });
    return list;
  }, [analysesQ.data, search, dateFrom, dateTo, sortDesc]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const slice = filtered.slice(page * pageSize, (page + 1) * pageSize);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[28px] font-semibold tracking-tight text-text-primary">
          Analysis History
        </h1>
        <p className="mt-1 text-[13px] text-text-secondary">
          Complete audit trail of persisted audio evaluations, anomaly scores, and generated reports.
        </p>
      </div>

      {analysesQ.error && (
        <ApiErrorBanner message={analysesQ.error.message} onRetry={() => analysesQ.refetch()} />
      )}

      <Card>
        <CardHeader className="flex-wrap gap-3">
          <CardTitle>Evaluation Log ({filtered.length})</CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
              placeholder="Search ID, recording, model..."
              className="h-8 rounded-md border border-border-subtle bg-bg-main px-2.5 text-xs"
            />
            <select
              value={machineFilter}
              onChange={(e) => {
                setMachineFilter(e.target.value);
                setPage(0);
              }}
              className="h-8 rounded-md border border-border-subtle bg-bg-main px-2.5 text-xs"
            >
              <option value="all">All Machines</option>
              {(machinesQ.data ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(0);
              }}
              className="h-8 rounded-md border border-border-subtle bg-bg-main px-2.5 text-xs"
            >
              <option value="all">All Classifications</option>
              <option value="Healthy">Healthy</option>
              <option value="Warning">Warning</option>
              <option value="Critical">Critical</option>
            </select>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              aria-label="From date"
              className="h-8 rounded-md border border-border-subtle bg-bg-main px-2 text-xs"
            />
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              aria-label="To date"
              className="h-8 rounded-md border border-border-subtle bg-bg-main px-2 text-xs"
            />
            <Button size="sm" variant="outline" onClick={() => setSortDesc((s) => !s)}>
              <ArrowUpDown className="h-3.5 w-3.5" />
              {sortDesc ? 'Newest' : 'Oldest'}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {analysesQ.isLoading ? (
            <div className="p-6 space-y-2">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : slice.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<History className="h-6 w-6" />}
                title="No analyses match filters"
                description="Run a new acoustic analysis or clear active filters."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border-subtle text-[11px] uppercase tracking-wider text-text-muted">
                    <th className="px-4 py-3">Analysis ID</th>
                    <th className="px-4 py-3">Machine</th>
                    <th className="px-4 py-3">Recording</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Score</th>
                    <th className="px-4 py-3">Classification</th>
                    <th className="px-4 py-3">Model</th>
                    <th className="px-4 py-3">Latency</th>
                    <th className="px-4 py-3 text-right">Report</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {slice.map((a) => (
                    <tr key={a.id} className="hover:bg-bg-elevated/40">
                      <td className="px-4 py-3 font-mono text-[11px] text-text-muted">
                        {a.id.slice(0, 8)}
                      </td>
                      <td className="px-4 py-3">
                        <Link
                          to={`/machines/${a.machine_id}`}
                          className="font-medium text-text-primary hover:text-accent-cyan"
                        >
                          {a.machine_name}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-text-secondary">
                        {a.recording_name || a.recording_id.slice(0, 10)}{' '}
                        <span className="font-mono text-[10px] text-text-muted">
                          ({formatDuration(a.duration_s)})
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] tabular-nums">
                        {formatTimestamp(a.created_at)}
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold tabular-nums">
                        {a.anomaly_score.toFixed(4)}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={a.status} />
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-text-muted">
                        {a.model_version}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] tabular-nums text-text-muted">
                        {a.latency_ms.toFixed(1)} ms
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          to={`/reports/${a.id}`}
                          className="font-medium text-accent-cyan hover:underline"
                        >
                          View
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {filtered.length > pageSize && (
            <div className="flex items-center justify-between border-t border-border-subtle px-4 py-3 text-xs text-text-muted">
              <span>
                Page {page + 1} of {totalPages}
              </span>
              <div className="flex gap-1.5">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page === 0}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Prev
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page + 1 >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
