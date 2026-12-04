import { Link } from 'react-router-dom';
import { FileText } from 'lucide-react';
import {
  ApiErrorBanner,
  Button,
  Card,
  CardContent,
  EmptyState,
  StatusBadge,
} from '@/components/ui/Primitives';
import { useAnalysesQuery } from '@/hooks/useSunoGuardData';
import { formatTimestamp } from '@/lib/utils';

export function ReportsIndexPage() {
  const analysesQ = useAnalysesQuery();
  const rows = analysesQ.data ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[28px] font-semibold tracking-tight text-text-primary">
          Health Reports
        </h1>
        <p className="mt-1 text-[13px] text-text-secondary">
          Select any completed acoustic analysis to open its printable engineering assessment report.
        </p>
      </div>

      {analysesQ.error && (
        <ApiErrorBanner message={analysesQ.error.message} onRetry={() => analysesQ.refetch()} />
      )}

      {rows.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-6 w-6" />}
          title="No health reports generated yet"
          description="Submit an audio recording on New Analysis to generate your first Machine Health Assessment report."
          action={
            <Link to="/analysis">
              <Button size="sm">Start New Analysis</Button>
            </Link>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((r) => (
            <Card key={r.id}>
              <CardContent className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-text-primary">
                      {r.machine_name}
                    </div>
                    <div className="truncate font-mono text-[11px] text-text-muted">
                      {r.recording_name || r.recording_id.slice(0, 12)}
                    </div>
                  </div>
                  <StatusBadge status={r.status} />
                </div>
                <div className="grid grid-cols-2 gap-2 rounded border border-border-subtle bg-bg-main/60 p-2.5 font-mono text-xs">
                  <div>
                    <span className="block text-[10px] text-text-muted">Anomaly Score</span>
                    {r.anomaly_score.toFixed(4)}
                  </div>
                  <div>
                    <span className="block text-[10px] text-text-muted">Health Index</span>
                    {r.health_score.toFixed(1)}/100
                  </div>
                </div>
                <div className="flex items-center justify-between text-[11px] text-text-muted">
                  <span>{formatTimestamp(r.created_at)}</span>
                  <Link
                    to={`/reports/${r.id}`}
                    className="font-medium text-accent-cyan hover:underline"
                  >
                    Open Report →
                  </Link>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
