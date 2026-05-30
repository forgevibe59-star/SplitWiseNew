import { useState, useEffect } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { api } from "@/api/splitmateApi";
import { useAuth } from "@/lib/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Loader2, Mail, Lock, ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { useFeatureFlags } from "@/lib/useFeatureFlags";

/** Same artwork as the in-app sidebar — your SplitMate branding. */
const SPLITMATE_LOGO_URL =
  "https://media.base44.com/images/public/69fae8285d7b354e78a859ab/5dc84bbf0_ChatGPTImageMay6202611_57_11AM.png";

function createNonce() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const rand = Math.random().toString(36).slice(2);
  return `nonce_${Date.now()}_${rand}`;
}

function GoogleIcon({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden>
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

function IconInput({ id, type, icon: Icon, value, onChange, autoComplete }) {
  return (
    <div className="relative">
      <Icon className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground pointer-events-none" />
      <Input
        id={id}
        type={type}
        value={value}
        onChange={onChange}
        autoComplete={autoComplete}
        className="h-11 rounded-lg border-slate-200 bg-white pl-10 pr-3 shadow-none focus-visible:ring-slate-900/15"
      />
    </div>
  );
}

export default function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const { isAuthenticated, isLoadingAuth, checkUserAuth, user } = useAuth();
  const { googleAuth } = useFeatureFlags();
  const [view, setView] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  const googleRedirectUri =
    import.meta.env.VITE_GOOGLE_REDIRECT_URI || `${window.location.origin}/auth/google/callback`;

  useEffect(() => {
    if (!isLoadingAuth && isAuthenticated) {
      navigate(location.state?.from || "/", { replace: true });
    }
  }, [isAuthenticated, isLoadingAuth, navigate, location.state, user]);

  const handleGoogle = () => {
    if (!googleClientId) {
      toast.error("Google sign-in is not configured. Missing client ID.");
      return;
    }
    const oauthUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    oauthUrl.searchParams.set("client_id", googleClientId);
    oauthUrl.searchParams.set("redirect_uri", googleRedirectUri);
    oauthUrl.searchParams.set("response_type", "id_token");
    oauthUrl.searchParams.set("response_mode", "fragment");
    oauthUrl.searchParams.set("scope", "openid email profile");
    oauthUrl.searchParams.set("prompt", "select_account");
    oauthUrl.searchParams.set("nonce", createNonce());
    window.location.assign(oauthUrl.toString());
  };

  const handleSignIn = async (e) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      toast.error("Email and password are required");
      return;
    }
    setBusy(true);
    try {
      await api.auth.login(email.trim(), password);
      toast.success("Signed in");
      const currentUser = await checkUserAuth();
      navigate(location.state?.from || "/", { replace: true });
    } catch (err) {
      toast.error(err.message || "Sign in failed");
    } finally {
      setBusy(false);
    }
  };

  const handleCreateAccount = async (e) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      toast.error("Email and password are required");
      return;
    }
    if (password.length < 8) {
      toast.error("Password must be at least 8 characters");
      return;
    }
    if (password !== confirmPassword) {
      toast.error("Passwords do not match");
      return;
    }
    const local = email.trim().split("@")[0] || "User";
    const full_name = local.replace(/[._-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
    setBusy(true);
    try {
      await api.auth.register(email.trim(), password, full_name);
      toast.success("Account created");
      await checkUserAuth();
      navigate(location.state?.from || "/", { replace: true });
    } catch (err) {
      toast.error(err.message || "Could not create account");
    } finally {
      setBusy(false);
    }
  };

  if (isLoadingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin" />
      </div>
    );
  }

  const BrandHeader = () => (
    <div className="flex flex-col items-center text-center space-y-3">
      <img
        src={SPLITMATE_LOGO_URL}
        alt=""
        className="h-[72px] w-[72px] rounded-full object-cover ring-2 ring-slate-100 shadow-sm"
      />
      <div>
        <p className="text-xl font-bold tracking-tight text-slate-900">SplitMate</p>
        <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-500">
          Split expenses | Share easily
        </p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-100 p-4 sm:p-6">
      <div
        className={cn(
          "w-full max-w-[420px] rounded-2xl border border-slate-200/80 bg-white p-8 sm:p-10 shadow-xl",
          "shadow-[0_4px_24px_-4px_rgba(15,23,42,0.12)]"
        )}
      >
        {view === "login" ? (
          <>
            <BrandHeader />
            <div className="mt-8 space-y-1 text-center">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">Welcome to SplitMate</h1>
              <p className="text-sm text-slate-500">Sign in to continue</p>
            </div>

            <div className="mt-8 space-y-4">
              {googleAuth && googleClientId ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-11 w-full rounded-lg border-slate-200 bg-white font-medium text-slate-700 hover:bg-slate-50"
                    onClick={handleGoogle}
                  >
                    <GoogleIcon className="h-5 w-5 shrink-0" />
                    Continue with Google
                  </Button>

                  <div className="flex items-center gap-3 py-1">
                    <span className="h-px flex-1 bg-slate-200" />
                    <span className="text-xs font-medium uppercase tracking-wide text-slate-400">Or</span>
                    <span className="h-px flex-1 bg-slate-200" />
                  </div>
                </>
              ) : null}

              <form onSubmit={handleSignIn} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="login-email" className="text-sm font-medium text-slate-700">
                    Email
                  </Label>
                  <IconInput
                    id="login-email"
                    type="email"
                    icon={Mail}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="email"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="login-password" className="text-sm font-medium text-slate-700">
                    Password
                  </Label>
                  <IconInput
                    id="login-password"
                    type="password"
                    icon={Lock}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                  />
                </div>
                <Button
                  type="submit"
                  disabled={busy}
                  className="mt-2 h-11 w-full rounded-lg bg-slate-900 text-[15px] font-semibold text-white hover:bg-slate-800"
                >
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Sign in"}
                </Button>
              </form>

              <p className="pt-2 text-center text-sm text-slate-500">
                New here?{" "}
                <button
                  type="button"
                  className="font-semibold text-slate-900 underline-offset-4 hover:underline"
                  onClick={() => {
                    setView("register");
                    setConfirmPassword("");
                  }}
                >
                  Create an account
                </button>
              </p>
            </div>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => {
                setView("login");
                setConfirmPassword("");
              }}
              className="flex items-center gap-2 text-sm font-medium text-slate-600 transition hover:text-slate-900"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to sign in
            </button>

            <div className="mt-6 space-y-1">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">Create your account</h1>
              <p className="text-sm text-slate-500">Use your work or personal email</p>
            </div>

            <form onSubmit={handleCreateAccount} className="mt-8 space-y-4">
              <div className="space-y-2">
                <Label htmlFor="reg-email" className="text-sm font-medium text-slate-700">
                  Email
                </Label>
                <IconInput
                  id="reg-email"
                  type="email"
                  icon={Mail}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="reg-password" className="text-sm font-medium text-slate-700">
                  Password
                </Label>
                <IconInput
                  id="reg-password"
                  type="password"
                  icon={Lock}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="reg-confirm" className="text-sm font-medium text-slate-700">
                  Confirm Password
                </Label>
                <IconInput
                  id="reg-confirm"
                  type="password"
                  icon={Lock}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                />
              </div>
              <Button
                type="submit"
                disabled={busy}
                className="mt-2 h-11 w-full rounded-lg bg-slate-900 text-[15px] font-semibold text-white hover:bg-slate-800"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Create account"}
              </Button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
