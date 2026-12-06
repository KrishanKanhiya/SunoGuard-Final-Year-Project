import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { AudioLines, Building2, Lock, Mail, User } from 'lucide-react';
import { Button } from '@/components/ui/Primitives';
import { useToastStore } from '@/components/ui/ToastViewport';
import { useAppStore } from '@/stores/useAppStore';

export function RegisterPage() {
  const navigate = useNavigate();
  const pushToast = useToastStore((s) => s.push);
  const { loginDevSession, updatePreferences } = useAppStore();

  const [fullName, setFullName] = useState('');
  const [orgName, setOrgName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirm) {
      setError('Password and confirmation do not match.');
      return;
    }
    setError(null);
    updatePreferences({
      operatorName: fullName.trim(),
      workspaceName: orgName.trim(),
    });
    loginDevSession({ email: email.trim(), name: fullName.trim(), workspace: orgName.trim() });
    pushToast({
      kind: 'success',
      title: 'Workspace Profile Created',
      message: `Initialized operator profile for ${orgName.trim()} (local dev mode).`,
    });
    navigate('/dashboard');
  };

  return (
    <div className="grid min-h-screen bg-bg-main text-text-primary lg:grid-cols-2">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="flex flex-col justify-center px-6 py-12 sm:px-12 lg:px-16"
      >
        <div className="mx-auto w-full max-w-md space-y-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-accent-cyan/40 bg-accent-cyan/10 text-accent-cyan">
              <AudioLines className="h-5 w-5" />
            </div>
            <div>
              <div className="text-base font-semibold">SunoGuard AI</div>
              <div className="text-xs text-text-muted">Create Plant Engineering Account</div>
            </div>
          </div>

          <h1 className="text-2xl font-semibold tracking-tight">Register Organization</h1>

          {error && (
            <div className="rounded border border-status-critical/40 bg-status-critical/10 px-3 py-2 text-xs text-status-critical">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
            <div>
              <label className="mb-1 block font-medium text-text-secondary">Full Name</label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Krishan Kanhiya"
                  className="h-9 w-full rounded-md border border-border-subtle bg-bg-secondary pl-9 pr-3 focus:border-accent-cyan focus:outline-none"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block font-medium text-text-secondary">Organization Name</label>
              <div className="relative">
                <Building2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
                <input
                  required
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  placeholder="Apex Manufacturing Facility B"
                  className="h-9 w-full rounded-md border border-border-subtle bg-bg-secondary pl-9 pr-3 focus:border-accent-cyan focus:outline-none"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block font-medium text-text-secondary">Work Email</label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="alex@apexmfg.io"
                  className="h-9 w-full rounded-md border border-border-subtle bg-bg-secondary pl-9 pr-3 focus:border-accent-cyan focus:outline-none"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-medium text-text-secondary">Password</label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="h-9 w-full rounded-md border border-border-subtle bg-bg-secondary pl-9 pr-3 focus:border-accent-cyan focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-medium text-text-secondary">Confirm</label>
                <input
                  type="password"
                  required
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  className="h-9 w-full rounded-md border border-border-subtle bg-bg-secondary px-3 focus:border-accent-cyan focus:outline-none"
                />
              </div>
            </div>

            <Button type="submit" size="lg" className="w-full">
              Create Account
            </Button>
          </form>

          <p className="text-center text-xs text-text-muted">
            Already configured?{' '}
            <Link to="/login" className="font-medium text-accent-cyan hover:underline">
              Sign in here
            </Link>
          </p>
        </div>
      </motion.div>

      <div className="hidden flex-col justify-center border-l border-border-subtle bg-bg-sidebar p-12 lg:flex">
        <div className="space-y-4">
          <div className="font-mono text-xs text-accent-cyan">NO PROPRIETARY SENSOR LOCK-IN</div>
          <h2 className="text-3xl font-semibold tracking-tight">
            Predictive Maintenance From Any Smartphone or Edge Mic
          </h2>
          <p className="max-w-md text-sm text-text-secondary">
            Register rotating equipment, collect 3–5 minutes of healthy baseline sound on-site, and receive debounced early anomaly indicators backed by auditable ONNX autoencoders.
          </p>
        </div>
      </div>
    </div>
  );
}
