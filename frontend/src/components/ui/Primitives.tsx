import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function Card({
  className,
  children,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'rounded-lg border border-border-subtle bg-bg-secondary shadow-sm',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  className,
  children,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'flex items-center justify-between gap-3 border-b border-border-subtle px-5 py-3.5',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardTitle({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <h3 className={cn('text-sm font-semibold tracking-tight text-text-primary', className)}>
      {children}
    </h3>
  );
}

export function CardContent({
  className,
  children,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('p-5', className)} {...props}>
      {children}
    </div>
  );
}

type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost';

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: 'sm' | 'md' | 'lg';
}) {
  const variants: Record<ButtonVariant, string> = {
    primary:
      'bg-accent-cyan text-[#08101c] hover:bg-[#38dcf4] font-semibold focus-visible:ring-2 focus-visible:ring-accent-cyan/60',
    secondary:
      'bg-bg-elevated text-text-primary border border-border-subtle hover:border-accent-cyan/50',
    outline:
      'bg-transparent text-text-secondary border border-border-subtle hover:bg-bg-elevated hover:text-text-primary',
    danger:
      'bg-status-critical/15 text-status-critical border border-status-critical/40 hover:bg-status-critical/25',
    ghost: 'bg-transparent text-text-secondary hover:bg-bg-elevated hover:text-text-primary',
  };
  const sizes: Record<'sm' | 'md' | 'lg', string> = {
    sm: 'h-8 px-2.5 text-xs',
    md: 'h-9 px-3.5 text-[13px]',
    lg: 'h-10 px-5 text-sm',
  };

  return (
    <button
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors disabled:pointer-events-none disabled:opacity-50 focus:outline-none',
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const normalized = status.toLowerCase();
  let cls = 'border-status-unknown/40 bg-status-unknown/10 text-status-unknown';
  if (normalized === 'healthy') {
    cls = 'border-status-healthy/40 bg-status-healthy/10 text-status-healthy';
  } else if (normalized === 'warning' || normalized === 'attention required' || normalized === 'uncalibrated' || normalized === 'calibrating') {
    cls = 'border-status-warning/40 bg-status-warning/10 text-status-warning';
  } else if (normalized === 'critical' || normalized === 'critical anomaly') {
    cls = 'border-status-critical/40 bg-status-critical/10 text-status-critical';
  } else if (normalized === 'processing' || normalized === 'calibrated') {
    cls = 'border-status-processing/40 bg-status-processing/10 text-status-processing';
  }

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] font-medium',
        cls
      )}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {status}
    </span>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded bg-bg-elevated', className)} />;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border-subtle bg-bg-secondary/60 px-6 py-10 text-center">
      <div className="mb-3 rounded-lg bg-bg-elevated p-3 text-text-muted">{icon}</div>
      <h4 className="text-sm font-semibold text-text-primary">{title}</h4>
      <p className="mt-1 max-w-md text-xs text-text-muted">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ApiErrorBanner({
  title = 'Backend Communication Error',
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-status-critical/40 bg-status-critical/10 px-4 py-3 text-xs text-text-primary"
    >
      <div>
        <div className="font-semibold text-status-critical">{title}</div>
        <div className="mt-0.5 text-text-secondary">{message}</div>
      </div>
      {onRetry && (
        <Button size="sm" variant="outline" onClick={onRetry}>
          Retry Connection
        </Button>
      )}
    </div>
  );
}
