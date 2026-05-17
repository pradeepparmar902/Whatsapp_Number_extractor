import { useState } from "react";
import {
  ShieldCheck, Mail, Lock, Eye, EyeOff,
  UserPlus, LogIn, KeyRound, ArrowLeft, Loader2
} from "lucide-react";
import {
  registerUser, loginUser, resetPassword
} from "@/lib/firebase";

type Tab = "login" | "register" | "forgot";

interface AuthPageProps {
  onAuthenticated: () => void;
}

export default function AuthPage({ onAuthenticated }: AuthPageProps) {
  const [tab, setTab] = useState<Tab>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [resetSent, setResetSent] = useState(false);

  const clearForm = (newTab: Tab) => {
    setTab(newTab);
    setError("");
    setPassword("");
    setConfirm("");
    setResetSent(false);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    const res = await loginUser(email.trim(), password);
    setLoading(false);
    if (res.success) {
      onAuthenticated();
    } else {
      setError(res.error ?? "Login failed. Please try again.");
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (password !== confirm) {
      setError("Passwords do not match. Please re-enter them.");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters long.");
      return;
    }
    setLoading(true);
    const res = await registerUser(email.trim(), password);
    setLoading(false);
    if (res.success) {
      onAuthenticated();
    } else {
      setError(res.error ?? "Registration failed. Please try again.");
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    const res = await resetPassword(email.trim());
    setLoading(false);
    if (res.success) {
      setResetSent(true);
    } else {
      setError(res.error ?? "Failed to send reset email.");
    }
  };

  return (
    <div className="min-h-screen w-full flex items-center justify-center relative overflow-hidden bg-slate-950">
      {/* Animated gradient background */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-40 -left-40 w-[600px] h-[600px] rounded-full bg-emerald-500/10 blur-3xl animate-pulse" />
        <div className="absolute -bottom-40 -right-40 w-[600px] h-[600px] rounded-full bg-teal-500/8 blur-3xl animate-pulse" style={{ animationDelay: "1.5s" }} />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] rounded-full bg-emerald-900/10 blur-3xl" />
      </div>

      {/* Subtle grid texture */}
      <div
        className="absolute inset-0 pointer-events-none opacity-[0.03]"
        style={{ backgroundImage: "linear-gradient(rgba(255,255,255,.3) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.3) 1px, transparent 1px)", backgroundSize: "40px 40px" }}
      />

      {/* Card */}
      <div className="relative z-10 w-full max-w-md mx-4">
        {/* Logo / Brand */}
        <div className="flex flex-col items-center mb-8 gap-3">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-500 flex items-center justify-center shadow-2xl shadow-emerald-500/30 ring-1 ring-emerald-400/30">
            <ShieldCheck className="h-7 w-7 text-slate-950 stroke-[2.5]" />
          </div>
          <div className="text-center">
            <h1 className="text-2xl font-bold text-white tracking-tight">WhatsApp Extractor</h1>
            <p className="text-slate-400 text-sm mt-1">
              {tab === "login"   ? "Sign in to access your license" :
               tab === "register" ? "Create your account to get started" :
               "Reset your account password"}
            </p>
          </div>
        </div>

        {/* Glass card */}
        <div className="rounded-2xl border border-slate-700/50 bg-slate-900/70 backdrop-blur-xl shadow-2xl shadow-black/40 overflow-hidden">

          {/* Tab switcher (only login/register) */}
          {tab !== "forgot" && (
            <div className="flex border-b border-slate-700/50">
              <button
                onClick={() => clearForm("login")}
                className={`flex-1 py-4 text-sm font-semibold transition-all flex items-center justify-center gap-2 ${
                  tab === "login"
                    ? "text-emerald-400 border-b-2 border-emerald-500 bg-emerald-500/5"
                    : "text-slate-500 hover:text-slate-300 hover:bg-slate-800/40"
                }`}
              >
                <LogIn className="h-4 w-4" /> Sign In
              </button>
              <button
                onClick={() => clearForm("register")}
                className={`flex-1 py-4 text-sm font-semibold transition-all flex items-center justify-center gap-2 ${
                  tab === "register"
                    ? "text-emerald-400 border-b-2 border-emerald-500 bg-emerald-500/5"
                    : "text-slate-500 hover:text-slate-300 hover:bg-slate-800/40"
                }`}
              >
                <UserPlus className="h-4 w-4" /> Create Account
              </button>
            </div>
          )}

          {/* Forgot password header */}
          {tab === "forgot" && (
            <div className="px-7 pt-7 pb-4">
              <button
                onClick={() => clearForm("login")}
                className="flex items-center gap-1.5 text-sm text-slate-400 hover:text-emerald-400 transition-colors mb-4"
              >
                <ArrowLeft className="h-4 w-4" /> Back to Sign In
              </button>
              <div className="flex items-center gap-2">
                <KeyRound className="h-5 w-5 text-emerald-400" />
                <h2 className="text-lg font-bold text-white">Reset Password</h2>
              </div>
              <p className="text-slate-400 text-sm mt-1">
                Enter your registered email and we'll send you a reset link.
              </p>
            </div>
          )}

          <div className="p-7 pt-6">
            {/* Error banner */}
            {error && (
              <div className="mb-5 rounded-xl border border-red-500/30 bg-red-500/8 p-3.5 text-sm text-red-400 flex items-start gap-2.5">
                <span className="text-lg leading-none">⚠️</span>
                <span>{error}</span>
              </div>
            )}

            {/* Reset email sent confirmation */}
            {resetSent && (
              <div className="mb-5 rounded-xl border border-emerald-500/30 bg-emerald-500/8 p-3.5 text-sm text-emerald-400 flex items-start gap-2.5">
                <span className="text-lg leading-none">✅</span>
                <span>Password reset email sent! Check your inbox (and spam folder).</span>
              </div>
            )}

            {/* ── SIGN IN FORM ─────────────────────────────── */}
            {tab === "login" && (
              <form onSubmit={handleLogin} className="space-y-5">
                <InputField
                  label="Email Address"
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={setEmail}
                  icon={<Mail className="h-4 w-4 text-slate-500" />}
                  required
                />
                <div className="relative">
                  <InputField
                    label="Password"
                    type={showPass ? "text" : "password"}
                    placeholder="Enter your password"
                    value={password}
                    onChange={setPassword}
                    icon={<Lock className="h-4 w-4 text-slate-500" />}
                    required
                  />
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => setShowPass(!showPass)}
                    className="absolute right-3 bottom-3 text-slate-500 hover:text-slate-300 transition-colors"
                  >
                    {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <div className="text-right -mt-2">
                  <button
                    type="button"
                    onClick={() => clearForm("forgot")}
                    className="text-xs text-slate-500 hover:text-emerald-400 transition-colors"
                  >
                    Forgot password?
                  </button>
                </div>
                <SubmitButton loading={loading} label="Sign In" icon={<LogIn className="h-4 w-4" />} />
              </form>
            )}

            {/* ── REGISTER FORM ─────────────────────────────── */}
            {tab === "register" && (
              <form onSubmit={handleRegister} className="space-y-5">
                <InputField
                  label="Email Address"
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={setEmail}
                  icon={<Mail className="h-4 w-4 text-slate-500" />}
                  required
                />
                <div className="relative">
                  <InputField
                    label="Password"
                    type={showPass ? "text" : "password"}
                    placeholder="Create a strong password (min 6 chars)"
                    value={password}
                    onChange={setPassword}
                    icon={<Lock className="h-4 w-4 text-slate-500" />}
                    required
                  />
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => setShowPass(!showPass)}
                    className="absolute right-3 bottom-3 text-slate-500 hover:text-slate-300 transition-colors"
                  >
                    {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <InputField
                  label="Confirm Password"
                  type={showPass ? "text" : "password"}
                  placeholder="Re-enter your password"
                  value={confirm}
                  onChange={setConfirm}
                  icon={<Lock className="h-4 w-4 text-slate-500" />}
                  required
                />
                <p className="text-xs text-slate-500 -mt-2 leading-relaxed">
                  By creating an account, you agree that your email will be bound
                  to your license key and used only for verification and support.
                </p>
                <SubmitButton loading={loading} label="Create Account" icon={<UserPlus className="h-4 w-4" />} />
              </form>
            )}

            {/* ── FORGOT PASSWORD FORM ─────────────────────── */}
            {tab === "forgot" && !resetSent && (
              <form onSubmit={handleReset} className="space-y-5">
                <InputField
                  label="Registered Email Address"
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={setEmail}
                  icon={<Mail className="h-4 w-4 text-slate-500" />}
                  required
                />
                <SubmitButton loading={loading} label="Send Reset Link" icon={<KeyRound className="h-4 w-4" />} />
              </form>
            )}
          </div>
        </div>

        <p className="text-center text-xs text-slate-600 mt-6">
          🔒 Secured by Firebase Authentication · WhatsApp Extractor © 2026
        </p>
      </div>
    </div>
  );
}

// ─── Reusable field sub-component ─────────────────────────────────────────────
interface FieldProps {
  label: string;
  type: string;
  placeholder: string;
  value: string;
  onChange: (val: string) => void;
  icon?: React.ReactNode;
  required?: boolean;
}

function InputField({ label, type, placeholder, value, onChange, icon, required }: FieldProps) {
  return (
    <div className="space-y-1.5">
      <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">{label}</label>
      <div className="relative">
        {icon && (
          <div className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">{icon}</div>
        )}
        <input
          type={type}
          placeholder={placeholder}
          value={value}
          onChange={e => onChange(e.target.value)}
          required={required}
          className={`
            w-full rounded-xl border border-slate-700/70 bg-slate-800/60 text-white placeholder-slate-600
            py-3 pr-4 text-sm outline-none
            focus:border-emerald-500/60 focus:ring-2 focus:ring-emerald-500/15 transition-all
            ${icon ? "pl-10" : "pl-4"}
          `}
        />
      </div>
    </div>
  );
}

function SubmitButton({ loading, label, icon }: { loading: boolean; label: string; icon: React.ReactNode }) {
  return (
    <button
      type="submit"
      disabled={loading}
      className="w-full mt-2 py-3 rounded-xl font-bold text-sm bg-gradient-to-r from-emerald-500 to-teal-400 text-slate-950 shadow-lg shadow-emerald-500/25 hover:shadow-emerald-500/40 hover:opacity-90 transition-all flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : icon}
      {loading ? "Please wait..." : label}
    </button>
  );
}
