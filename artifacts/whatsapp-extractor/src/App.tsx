import { useState, useEffect } from "react";
import { Switch, Route, Router as WouterRouter } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Layout } from "@/components/layout";
import Home from "@/pages/home";
import Groups from "@/pages/groups";
import GroupDetail from "@/pages/group-detail";
import NotFound from "@/pages/not-found";
import CreateGroup from "@/pages/create-group";
import DirectChats from "@/pages/direct-chats";
import Activation from "@/pages/activation";
import AuthPage from "@/pages/auth";
import { Spinner } from "@/components/ui/spinner";
import { ShieldCheck } from "lucide-react";
import { onAuthChange, logoutUser } from "@/lib/firebase";
import type { User } from "firebase/auth";

const queryClient = new QueryClient();

interface LicenseData {
  active: boolean;
  message: string;
  reason?: string;
  durationType?: string;
  expiresAt?: string;
  machineId?: string;
}

function Router() {
  return (
    <Layout>
      <Switch>
        <Route path="/" component={Home} />
        <Route path="/groups" component={Groups} />
        <Route path="/groups/:groupId" component={GroupDetail} />
        <Route path="/create-group" component={CreateGroup} />
        <Route path="/direct-chats" component={DirectChats} />
        <Route component={NotFound} />
      </Switch>
    </Layout>
  );
}

function App() {
  // ── 1. Firebase auth state ───────────────────────────────────────────────
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  useEffect(() => {
    const unsub = onAuthChange((user) => {
      setFirebaseUser(user);
      setAuthLoading(false);
    });
    return () => unsub();
  }, []);

  // ── 2. License state ─────────────────────────────────────────────────────
  const [license, setLicense] = useState<LicenseData | null>(null);
  const [licenseChecking, setLicenseChecking] = useState(false);

  const checkLicense = async () => {
    if (!firebaseUser) return;
    setLicenseChecking(true);
    try {
      // Pass the logged-in email so the backend can cross-validate it against the stored license
      const emailParam = encodeURIComponent(firebaseUser.email ?? "");
      const response = await fetch(`/api/license/status?email=${emailParam}`);
      const data = await response.json();
      setLicense(data);
    } catch (err) {
      setLicense({ active: false, message: "Failed to verify license status." });
    } finally {
      setLicenseChecking(false);
    }
  };

  // Run license check whenever the Firebase user changes (login/logout)
  useEffect(() => {
    if (firebaseUser) {
      checkLicense();
      const interval = setInterval(checkLicense, 60000);
      return () => clearInterval(interval);
    } else {
      setLicense(null);
      return undefined;
    }
  }, [firebaseUser]);

  // ── 3. Loading screen (Firebase initialising) ────────────────────────────
  if (authLoading || (firebaseUser && licenseChecking && !license)) {
    return (
      <div className="min-h-screen w-full flex flex-col items-center justify-center bg-slate-950 text-slate-100 gap-4">
        <div className="w-12 h-12 bg-gradient-to-tr from-emerald-500 to-teal-400 rounded-xl flex items-center justify-center shadow-lg shadow-emerald-500/20">
          <ShieldCheck className="h-6 w-6 text-slate-950 stroke-[2.5]" />
        </div>
        <div className="flex items-center gap-2 text-sm text-slate-400">
          <Spinner className="h-4 w-4 border-emerald-500" />
          {authLoading ? "Initialising secure session..." : "Verifying commercial license..."}
        </div>
      </div>
    );
  }

  // ── 4. Auth gate — show sign-in page if not logged into Firebase ─────────
  if (!firebaseUser) {
    return (
      <>
        <AuthPage onAuthenticated={() => {/* onAuthChange fires automatically */}} />
        <Toaster />
      </>
    );
  }

  // ── 5. License gate — show activation screen if no active license ─────────
  if (!license || !license.active) {
    return (
      <>
        <Activation
          statusData={license}
          onActivated={checkLicense}
          refetchStatus={checkLicense}
          userEmail={firebaseUser.email ?? ""}
          onSignOut={async () => { await logoutUser(); setFirebaseUser(null); }}
        />
        <Toaster />
      </>
    );
  }

  // ── 6. Full dashboard ─────────────────────────────────────────────────────
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <Router />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;

