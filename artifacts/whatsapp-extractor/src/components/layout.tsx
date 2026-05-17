import { useState, useEffect } from "react";
import { Link, useLocation } from "wouter";
import { MessageCircle, LogOut, Activity, ShieldCheck, Crown, UserCircle } from "lucide-react";
import { useGetWhatsAppStatus, useLogoutWhatsApp, getGetWhatsAppStatusQueryKey, useHealthCheck, getHealthCheckQueryKey } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useQueryClient } from "@tanstack/react-query";
import { auth, logoutUser } from "@/lib/firebase";

export function Layout({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();
  const queryClient = useQueryClient();
  const [license, setLicense] = useState<any>(null);
  const [userEmail, setUserEmail] = useState<string | null>(auth.currentUser?.email || null);

  useEffect(() => {
    const unsub = auth.onAuthStateChanged((user) => {
      if (user) setUserEmail(user.email);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    fetch("/api/license/status")
      .then(r => r.json())
      .then(data => {
        if (data.active) setLicense(data);
      })
      .catch(() => {});
  }, []);
  
  const { data: status, isLoading } = useGetWhatsAppStatus({
    query: {
      queryKey: getGetWhatsAppStatusQueryKey(),
      refetchInterval: 2000,
    }
  });

  const { data: healthStatus } = useHealthCheck({
    query: {
      queryKey: getHealthCheckQueryKey(),
      refetchInterval: 30000,
    }
  });

  const logoutMutation = useLogoutWhatsApp({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetWhatsAppStatusQueryKey() });
      }
    }
  });

  let licenseText = "";
  if (license && license.expiresAt && license.durationType !== "lifetime") {
    const remainingMs = new Date(license.expiresAt).getTime() - Date.now();
    if (remainingMs > 0) {
      const hours = Math.ceil(remainingMs / (1000 * 60 * 60));
      if (hours > 24) {
        licenseText = `${Math.ceil(hours / 24)} Days Left`;
      } else {
        licenseText = `${hours} Hours Left`;
      }
    } else {
      licenseText = "Expired";
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-muted/30">
      <header className="sticky top-0 z-50 w-full border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="container flex h-14 items-center max-w-5xl mx-auto px-4">
          <div className="mr-4 flex">
            <Link href="/" className="flex items-center space-x-2">
              <div className="w-8 h-8 bg-primary rounded-xl flex items-center justify-center text-primary-foreground shadow-sm">
                <MessageCircle className="h-5 w-5" />
              </div>
              <span className="font-bold sm:inline-block">
                Extractor
              </span>
            </Link>
          </div>
          
          <div className="flex flex-1 items-center justify-between space-x-2 md:justify-end">
            <nav className="flex items-center space-x-6 text-sm font-medium">
              {(status?.state === "ready" || status?.state === "authenticated") && (
                <>
                  <Link 
                    href="/groups"
                    className={`transition-colors hover:text-foreground/80 ${location.startsWith('/groups') ? 'text-foreground' : 'text-foreground/60'}`}
                  >
                    Groups
                  </Link>
                  <Link 
                    href="/create-group"
                    className={`transition-colors hover:text-foreground/80 ${location === '/create-group' ? 'text-foreground' : 'text-foreground/60'}`}
                  >
                    Create Group
                  </Link>
                  <Link 
                    href="/direct-chats"
                    className={`transition-colors hover:text-foreground/80 ${location === '/direct-chats' ? 'text-foreground' : 'text-foreground/60'}`}
                  >
                    Direct Chats
                  </Link>
                </>
              )}
            </nav>
            <div className="flex items-center space-x-4">
              {userEmail && (
                <div className="flex items-center gap-2 text-sm text-muted-foreground bg-muted/50 px-3 py-1 rounded-full border shadow-sm">
                  <UserCircle className="h-4 w-4" />
                  <span className="truncate max-w-[150px] font-medium">{userEmail}</span>
                  <div className="w-[1px] h-3 bg-border mx-1"></div>
                  <button 
                    onClick={() => logoutUser()} 
                    className="text-xs font-bold text-destructive hover:underline"
                  >
                    Sign Out
                  </button>
                </div>
              )}
              
              {license && (
                <div className={`hidden sm:flex items-center gap-1.5 text-xs px-3 py-1 rounded-full font-bold border shadow-sm ${
                  license.durationType === "lifetime"
                    ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/20"
                    : "bg-amber-500/10 text-amber-500 border-amber-500/20"
                }`}>
                  {license.durationType === "lifetime" ? (
                    <>
                      <Crown className="h-3 w-3 text-emerald-500" />
                      Lifetime License
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="h-3 w-3 text-amber-500" />
                      {licenseText}
                    </>
                  )}
                </div>
              )}
              {isLoading ? (
                <Skeleton className="h-8 w-24 rounded-full" />
              ) : (status?.state === "ready" || status?.state === "authenticated") ? (
                <div className="flex items-center gap-3">
                  <div className="hidden sm:flex items-center gap-2 text-sm text-muted-foreground bg-muted px-3 py-1 rounded-full">
                    <div className="w-2 h-2 rounded-full bg-primary animate-pulse" />
                    {status.phone}
                  </div>
                  <Button 
                    variant="ghost" 
                    size="sm" 
                    className="text-muted-foreground hover:text-destructive"
                    onClick={() => logoutMutation.mutate()}
                    disabled={logoutMutation.isPending}
                  >
                    <LogOut className="h-4 w-4 mr-2" />
                    Disconnect
                  </Button>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1">
        <div className="container max-w-5xl mx-auto px-4 py-8">
          {children}
        </div>
      </main>

      <footer className="border-t py-4 text-center text-xs text-muted-foreground flex items-center justify-center gap-2">
        <Activity className="h-3.5 w-3.5" /> 
        API Status: {healthStatus?.status === "ok" ? "Online" : "Checking..."}
      </footer>
    </div>
  );
}
