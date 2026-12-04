import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { AudioLines, Lock, Mail, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/Primitives';
import { Modal } from '@/components/ui/Modal';
import { useToastStore } from '@/components/ui/ToastViewport';
import { useAppStore } from '@/stores/useAppStore';

const BARS = [28, 54, 42, 76, 62, 88, 49, 71, 94, 58, 40, 67, 81, 46, 63, 35];

export function LoginPage() {
  const navigate = useNavigate();
  const pushToast = useToastStore((s) => s.push);
  const { operatorEmail, loginDevSession } = useAppStore();

  const [email, setEmail] = useState(operatorEmail || 'engineer@plant-alpha.io');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [forgotOpen, setForgotOpen] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    loginDevSession({
      email: email.trim() || 'engineer@plant-alpha.io',
    });
    pushToast({
      kind: 'success',
      title: 'Operator Session Active',
      message: `Signed in as ${email} (API requests authenticate server-side via /api proxy).`,
    });
    navigate('/dashboard');
  };

  return (
    <div className="grid min-h-screen bg-bg-main text-text-primary lg:grid-cols-2">
      {/* Left: Split-screen Sign-in Form */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="flex flex-col justify-center px-6 py-12 sm:px-12 lg:px-16"
      >
        <div className="mx-auto w-full max-w-md space-y-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-accent-cyan/40 bg-accent-cyan/10 text-accent-cyan">
              <AudioLines className="h-5 w-5" />
            </div>
            <div>
              <div className="text-base font-semibold tracking-tight">SunoGuard AI</div>
              <div className="text-xs text-text-muted">
                Listen to Machines. Detect Problems Early.
              </div>
            </div>
          </div>

          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Sign in to Monitoring Console</h1>
            <p className="mt-1 text-xs text-text-secondary">
              Access fleet acoustic health, real-time sound analysis, and maintenance alerts.
            </p>
          </div>

          <div className="flex items-start gap-2 rounded-md border border-status-warning/35 bg-status-warning/10 p-3 text-[11px] text-status-warning">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              <strong>Reverse-Proxy Authentication:</strong> FastAPI requests pass through the <code className="font-mono">/api</code> server proxy where <code className="font-mono">X-API-Key</code> is injected server-side. No API secrets are stored in browser code.
            </span>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            <div>
              <label className="mb-1 block font-medium text-text-secondary">Work Email</label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="h-10 w-full rounded-md border border-border-subtle bg-bg-secondary pl-9 pr-3 text-xs text-text-primary focus:border-accent-cyan focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block font-medium text-text-secondary">Password</label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="h-10 w-full rounded-md border border-border-subtle bg-bg-secondary pl-9 pr-3 text-xs text-text-primary focus:border-accent-cyan focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-text-secondary">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                  className="h-3.5 w-3.5 accent-accent-cyan"
                />
                Remember operator session
              </label>
              <button
                type="button"
                onClick={() => setForgotOpen(true)}
                className="text-accent-cyan hover:underline"
              >
                Forgot password?
              </button>
            </div>

            <Button type="submit" size="lg" className="w-full">
              Sign In
            </Button>
          </form>

          <p className="text-center text-xs text-text-muted">
            New engineering team?{' '}
            <Link to="/register" className="font-medium text-accent-cyan hover:underline">
              Create organization account
            </Link>
          </p>
        </div>
      </motion.div>

      {/* Right: Industrial Acoustic Visual Showcase */}
      <div className="relative hidden flex-col justify-between overflow-hidden border-l border-border-subtle bg-bg-sidebar p-12 lg:flex">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 rounded-md border border-accent-cyan/30 bg-accent-cyan/10 px-3 py-1 font-mono text-[11px] text-accent-cyan">
            PREDICTIVE ACOUSTIC TELEMETRY · v1.0.0
          </div>
          <h2 className="max-w-lg text-3xl font-semibold tracking-tight text-text-primary">
            Listen to Machines. Detect Problems Early.
          </h2>
          <p className="max-w-md text-sm text-text-secondary">
            Normal-only Autoencoder acoustic fingerprinting calibrated per site to catch bearing drift, cavitation, and tonal anomalies without costly wired sensors.
          </p>
        </div>

        {/* Clean Precision Waveform Graphic */}
        <div className="my-8 rounded-lg border border-border-subtle bg-bg-secondary p-6">
          <div className="mb-4 flex items-center justify-between font-mono text-[11px] text-text-muted">
            <span>128-BIN LOG-MEL ENVELOPE</span>
            <span className="text-status-healthy">UNSUPERVISED ONNX READY</span>
          </div>
          <div className="flex h-36 items-end justify-between gap-2">
            {BARS.map((h, i) => (
              <motion.div
                key={i}
                initial={{ scaleY: 0.4 }}
                animate={{ scaleY: [0.55, 1, 0.7] }}
                transition={{
                  repeat: Infinity,
                  duration: 2.2,
                  delay: i * 0.09,
                  repeatType: 'reverse',
                }}
                className="flex-1 origin-bottom rounded-t bg-gradient-to-t from-accent-blue to-accent-cyan"
                style={{ height: `${h}%` }}
              />
            ))}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-4 border-t border-border-subtle pt-6 font-mono text-xs">
          <div>
            <div className="text-text-muted">Inference Engine</div>
            <div className="mt-0.5 font-semibold text-text-primary">58.6 ms CPU p50</div>
          </div>
          <div>
            <div className="text-text-muted">Calibration Window</div>
            <div className="mt-0.5 font-semibold text-text-primary">3–5 min Healthy Audio</div>
          </div>
          <div>
            <div className="text-text-muted">Auditability</div>
            <div className="mt-0.5 font-semibold text-text-primary">33/33 SHA-256 Verified</div>
          </div>
        </div>
      </div>

      <Modal
        open={forgotOpen}
        onClose={() => setForgotOpen(false)}
        title="Reset Operator Access"
        subtitle="Password recovery instructions"
      >
        <p className="text-xs text-text-secondary">
          In development / X-API-Key mode, manage authorized API tokens inside{' '}
          <code className="font-mono text-accent-cyan">backend/.env</code> (<code className="font-mono">SUNOGUARD_API_KEYS</code>) and reconnect from Settings.
        </p>
      </Modal>
    </div>
  );
}
