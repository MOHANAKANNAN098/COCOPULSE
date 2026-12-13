import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, ArrowRight, KeyRound, CheckCircle2, AlertCircle, Shield } from 'lucide-react';
import { apiRequest, setMemoryToken } from '../lib/api.ts';
import type { Capabilities, User } from '../types/index.ts';
import { CocoCountLogo } from './Logo.tsx';
import { CocoPulse3DStage } from './CocoPulse3DStage.tsx';
import { WorkspaceBackdrop } from './WorkspaceBackdrop.tsx';

interface AuthViewProps {
  capabilities?: Capabilities;
  onAuthenticated: (user: User, capabilities?: Capabilities) => void;
}

type AuthMode = 'login' | 'register' | 'admin' | 'forgot';

const HERO_GROVE_IMAGE = '/src/assets/images/login_coconut_grove_1796966211882.jpg';

export function AuthView({ capabilities, onAuthenticated }: AuthViewProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Forgot / Reset password flow
  const [resetStage, setResetStage] = useState<'request' | 'verify'>('request');
  const [resetCode, setResetCode] = useState('');
  const [previewCode, setPreviewCode] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const passwordHasMinLen = password.length >= 8;
  const passwordHasLetter = /[A-Za-z]/.test(password);
  const passwordHasNumber = /[0-9]/.test(password);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setInfoMsg(null);
    setResetStage('request');
    setPreviewCode(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);

    if (mode === 'register') {
      if (!passwordHasMinLen || !passwordHasLetter || !passwordHasNumber) {
        setError('Password must be at least 8 characters and include both letters and numbers.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await apiRequest<{ user: User; token: string; capabilities?: Capabilities }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        setMemoryToken(res.token);
        onAuthenticated(res.user, res.capabilities);
      } else if (mode === 'admin') {
        const endpoint = capabilities?.needsAdminBootstrap ? '/api/auth/admin-setup' : '/api/auth/admin-login';
        const res = await apiRequest<{ user: User; token: string; capabilities?: Capabilities }>(endpoint, {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        setMemoryToken(res.token);
        onAuthenticated(res.user, res.capabilities);
      } else if (mode === 'register') {
        const res = await apiRequest<{ user: User; token: string; capabilities?: Capabilities }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            name,
            email,
            password,
            businessName: businessName || undefined,
            mobile: mobile || undefined,
          }),
        });
        setMemoryToken(res.token);
        onAuthenticated(res.user, res.capabilities);
      } else if (mode === 'forgot') {
        if (resetStage === 'request') {
          const res = await apiRequest<{ message: string; previewResetCode?: string }>(
            '/api/auth/forgot-password',
            {
              method: 'POST',
              body: JSON.stringify({ email }),
            },
          );
          setInfoMsg(res.message);
          if (res.previewResetCode) {
            setPreviewCode(res.previewResetCode);
          }
          setResetStage('verify');
        } else {
          const res = await apiRequest<{ message: string }>('/api/auth/reset-password', {
            method: 'POST',
            body: JSON.stringify({ email, code: resetCode, newPassword }),
          });
          setInfoMsg(res.message);
          setPassword('');
          setResetCode('');
          setNewPassword('');
          setPreviewCode(null);
          setMode('login');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen grid lg:grid-cols-12 overflow-x-hidden">
      <WorkspaceBackdrop />

      {/* Cinematic 3D Botanical Showcase Panel */}
      <div className="relative hidden lg:flex lg:col-span-6 xl:col-span-7 flex-col justify-between p-10 xl:p-14 overflow-hidden bg-[#061810]">
        {!imgFailed && (
          <img
            src={HERO_GROVE_IMAGE}
            alt="Sunlit South Indian coconut plantation with harvested coconuts in woven baskets"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover opacity-30 mix-blend-luminosity"
          />
        )}
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 65% 34%, rgba(132, 204, 22, 0.24) 0%, rgba(20, 61, 43, 0.55) 42%, rgba(6, 22, 15, 0.96) 85%)',
          }}
          aria-hidden="true"
        />

        <div className="relative z-10 flex items-center justify-between">
          <CocoCountLogo inverted />
          <span className="text-xs font-medium text-[#A9CBB8]">
            Drag 3D model to inspect
          </span>
        </div>

        {/* Live Interactive 3D Coconut & AI Vision Stage */}
        <div className="relative z-10 flex-1 min-h-[280px] max-h-[380px] my-2">
          <CocoPulse3DStage variant="auth" className="w-full h-full" />
        </div>

        <div className="relative z-10 max-w-xl space-y-5">
          <p className="text-sm font-medium text-[#BEF264] tracking-wide">
            Smart Counting · Transparent Harvesting
          </p>
          <h1 className="font-display text-3xl xl:text-5xl font-extrabold text-white leading-[1.12] [text-wrap:balance]">
            Accurate coconut counts and farmer-wise harvest ledgers in every grove.
          </h1>
          <p className="text-sm xl:text-base text-[#DCE9E1] leading-relaxed">
            Built for coconut brokers, mandi operators, and plantation managers across India.
            Eliminate manual tally disputes with interactive vision verification, instant INR payment
            calculation, and printable digital harvest receipts.
          </p>

          <div className="grid grid-cols-3 gap-6 pt-4 border-t border-white/15 text-white">
            <div>
              <div className="font-mono text-xl font-semibold tabular-nums text-[#BEF264]">
                1 Farmer
              </div>
              <div className="text-xs text-[#C8DBD0] mt-1">Isolated per harvest session</div>
            </div>
            <div>
              <div className="font-mono text-xl font-semibold tabular-nums text-[#BEF264]">
                INR (₹)
              </div>
              <div className="text-xs text-[#C8DBD0] mt-1">Locked session-rate payouts</div>
            </div>
            <div>
              <div className="font-mono text-xl font-semibold tabular-nums text-[#BEF264]">
                AI + IoT
              </div>
              <div className="text-xs text-[#C8DBD0] mt-1">Vision count &amp; basket API ready</div>
            </div>
          </div>
        </div>

        <div className="relative z-10 pt-6 text-xs text-[#9BBAA9]">
          COCOPULSE Agricultural Management Platform · Broker Account Portal
        </div>
      </div>

      {/* Elevated Auth Form Column */}
      <div className="relative z-10 lg:col-span-6 xl:col-span-5 flex flex-col justify-center px-5 py-10 sm:px-10 lg:px-12">
        <div className="w-full max-w-md mx-auto rounded-3xl bg-white/95 dark:bg-[#0E1C15]/95 border border-[#D4E3DA] dark:border-[#1F382C] p-6 sm:p-8 shadow-[0_24px_56px_-22px_rgba(11,38,27,0.28)] dark:shadow-[0_24px_56px_-18px_rgba(0,0,0,0.75)]">
          <div className="lg:hidden mb-6">
            <CocoCountLogo />
            <p className="text-sm text-[#5C7065] dark:text-[#9CB3A6] mt-1.5">
              Smart Counting. Transparent Harvesting.
            </p>
          </div>

          <div className="mb-6">
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-[#0F1F17] dark:text-[#ECF2EE] tracking-tight">
              {mode === 'login' && 'Sign in to your broker account'}
              {mode === 'register' && 'Create your broker account'}
              {mode === 'admin' && 'Super Admin Login'}
              {mode === 'forgot' && 'Reset account password'}
            </h2>
            <p className="text-sm text-[#5C7065] dark:text-[#9CB3A6] mt-1.5">
              {mode === 'login' &&
                'Access your farmers, live coconut counting sessions, and payment ledgers.'}
              {mode === 'register' &&
                'Each broker workspace keeps farmer records and payouts strictly isolated.'}
              {mode === 'admin' &&
                (capabilities?.needsAdminBootstrap
                  ? 'First-run setup: enter your Super Admin email and password to initialize the Admin Panel.'
                  : 'Enter the authorized Super Admin email and password to open the Admin Panel.')}
              {mode === 'forgot' &&
                'Verify your registered email to receive a 6-digit recovery code.'}
            </p>
          </div>

          {/* Mode Tabs */}
          {mode !== 'forgot' && (
            <div className="grid grid-cols-3 gap-1 p-1 mb-6 rounded-xl bg-[#EAF2EC] dark:bg-[#172820]">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`py-2.5 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'login'
                    ? 'bg-[#143D2B] dark:bg-[#84CC16] text-white dark:text-[#071A12] shadow-xs'
                    : 'text-[#52695D] dark:text-[#9CB3A6] hover:text-[#0F1F17] dark:hover:text-white'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => switchMode('register')}
                className={`py-2.5 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'register'
                    ? 'bg-[#143D2B] dark:bg-[#84CC16] text-white dark:text-[#071A12] shadow-xs'
                    : 'text-[#52695D] dark:text-[#9CB3A6] hover:text-[#0F1F17] dark:hover:text-white'
                }`}
              >
                Register
              </button>
              <button
                type="button"
                onClick={() => switchMode('admin')}
                className={`py-2.5 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap inline-flex items-center justify-center gap-1 cursor-pointer ${
                  mode === 'admin'
                    ? 'bg-[#143D2B] dark:bg-[#84CC16] text-white dark:text-[#071A12] shadow-xs'
                    : 'text-[#52695D] dark:text-[#9CB3A6] hover:text-[#0F1F17] dark:hover:text-white'
                }`}
              >
                <Shield className="w-3.5 h-3.5 shrink-0" />
                Admin
              </button>
            </div>
          )}

          {error && (
            <div className="mb-5 flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-sm text-red-800 dark:text-red-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {infoMsg && (
            <div className="mb-5 flex items-start gap-2.5 p-3.5 rounded-xl bg-[#ECF7EE] dark:bg-[#163122] border border-[#C5E3CB] dark:border-[#245339] text-sm text-[#143D2B] dark:text-[#BEF264]">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p>{infoMsg}</p>
                {previewCode && (
                  <p className="mt-1.5 font-mono font-semibold text-base tracking-widest">
                    Recovery Code: {previewCode}
                  </p>
                )}
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <>
                <div>
                  <label className="block text-sm font-medium text-[#2A3F34] dark:text-[#CFE0D6] mb-1.5">
                    Broker / Admin Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g., Mohan Sampath"
                    className="w-full h-11 px-3.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-[#0F1F17] dark:text-white placeholder:text-[#8DA196] focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-[#2A3F34] dark:text-[#CFE0D6] mb-1.5">
                      Business / Mandi Name
                    </label>
                    <input
                      type="text"
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      placeholder="Pollachi Agro Traders"
                      className="w-full h-11 px-3.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-[#0F1F17] dark:text-white placeholder:text-[#8DA196] focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[#2A3F34] dark:text-[#CFE0D6] mb-1.5">
                      Mobile Number
                    </label>
                    <input
                      type="tel"
                      value={mobile}
                      onChange={(e) => setMobile(e.target.value)}
                      placeholder="98422 00000"
                      className="w-full h-11 px-3.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-[#0F1F17] dark:text-white placeholder:text-[#8DA196] focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-sm font-medium text-[#2A3F34] dark:text-[#CFE0D6] mb-1.5">
                Email Address
              </label>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="broker@cocopulse.in"
                className="w-full h-11 px-3.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-[#0F1F17] dark:text-white placeholder:text-[#8DA196] focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
              />
            </div>

            {mode !== 'forgot' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-sm font-medium text-[#2A3F34] dark:text-[#CFE0D6]">
                    Password
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="text-xs font-medium text-[#2E7D32] dark:text-[#84CC16] hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full h-11 pl-3.5 pr-11 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-[#0F1F17] dark:text-white placeholder:text-[#8DA196] focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#5C7065] hover:text-[#0F1F17] dark:hover:text-white p-1 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                {mode === 'register' && (
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#5C7065] dark:text-[#9CB3A6]">
                    <span className={passwordHasMinLen ? 'text-[#2E7D32] dark:text-[#84CC16] font-medium' : ''}>
                      {passwordHasMinLen ? '✓' : '·'} 8+ characters
                    </span>
                    <span className={passwordHasLetter ? 'text-[#2E7D32] dark:text-[#84CC16] font-medium' : ''}>
                      {passwordHasLetter ? '✓' : '·'} Letter
                    </span>
                    <span className={passwordHasNumber ? 'text-[#2E7D32] dark:text-[#84CC16] font-medium' : ''}>
                      {passwordHasNumber ? '✓' : '·'} Number
                    </span>
                  </div>
                )}
              </div>
            )}

            {mode === 'register' && (
              <div>
                <label className="block text-sm font-medium text-[#2A3F34] dark:text-[#CFE0D6] mb-1.5">
                  Confirm Password
                </label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full h-11 px-3.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-[#0F1F17] dark:text-white placeholder:text-[#8DA196] focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
                />
              </div>
            )}

            {mode === 'admin' && (
              <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[#ECF7EE] dark:bg-[#152B1F] border border-[#C5E3CB] dark:border-[#254A35]">
                <Shield className="w-4 h-4 text-[#2E7D32] dark:text-[#84CC16] shrink-0 mt-0.5" />
                <p className="text-xs text-[#143D2B] dark:text-[#CBE6D6] leading-relaxed">
                  {capabilities?.needsAdminBootstrap
                    ? 'One-time setup: enter your chosen Super Admin email and password (8+ characters). Once saved, only these credentials can open the Admin Panel.'
                    : 'Restricted portal: only the authorized Super Admin email and password can unlock the Admin Panel.'}
                </p>
              </div>
            )}

            {mode === 'forgot' && resetStage === 'verify' && (
              <>
                <div>
                  <label className="block text-sm font-medium text-[#2A3F34] dark:text-[#CFE0D6] mb-1.5">
                    6-Digit Recovery Code
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value)}
                    placeholder="123456"
                    className="w-full h-11 px-3.5 font-mono tracking-widest rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-[#0F1F17] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#2A3F34] dark:text-[#CFE0D6] mb-1.5">
                    New Password
                  </label>
                  <input
                    type="password"
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="At least 8 chars with a number"
                    className="w-full h-11 px-3.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-[#0F1F17] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
                  />
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={loading}
              className="coco-btn-emerald w-full h-12 mt-2 inline-flex items-center justify-center gap-2 px-5 rounded-xl disabled:opacity-60 text-white font-semibold text-sm cursor-pointer whitespace-nowrap"
            >
              {loading ? (
                'Please wait...'
              ) : mode === 'login' ? (
                <>
                  Sign In to COCOPULSE
                  <ArrowRight className="w-4 h-4 text-[#BEF264]" />
                </>
              ) : mode === 'admin' ? (
                <>
                  <Shield className="w-4 h-4 text-[#BEF264]" />
                  {capabilities?.needsAdminBootstrap ? 'Save & Open Admin Panel' : 'Open Admin Panel'}
                </>
              ) : mode === 'register' ? (
                <>
                  Create Broker Account
                  <ArrowRight className="w-4 h-4 text-[#BEF264]" />
                </>
              ) : resetStage === 'request' ? (
                <>
                  Generate Recovery Code
                  <KeyRound className="w-4 h-4 text-[#BEF264]" />
                </>
              ) : (
                'Confirm New Password'
              )}
            </button>
          </form>

          {mode === 'forgot' && (
            <button
              type="button"
              onClick={() => switchMode('login')}
              className="mt-5 w-full text-center text-sm font-medium text-[#2E7D32] dark:text-[#84CC16] hover:underline cursor-pointer"
            >
              Back to Sign In
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
