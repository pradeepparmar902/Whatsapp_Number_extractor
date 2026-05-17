import React, { useState } from "react";
import { Key, ShieldAlert, Cpu, LogOut, Copy, Check, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { useToast } from "@/hooks/use-toast";
import { Spinner } from "@/components/ui/spinner";

interface ActivationProps {
  onActivated: () => void;
  statusData: any;
  refetchStatus: () => Promise<void>;
  userEmail: string;
  onSignOut: () => Promise<void>;
}

export default function Activation({ onActivated, statusData, refetchStatus, userEmail, onSignOut }: ActivationProps) {
  const [couponCode, setCouponCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [copied, setCopied] = useState(false);
  const { toast } = useToast();

  const machineId      = statusData?.machineId || "Generating...";
  const isExpired      = statusData?.reason === "expired";
  const isTampered     = statusData?.reason === "clock_tampering";
  const isHwidMismatch = statusData?.reason === "hwid_mismatch";

  const handleCopyHwid = () => {
    navigator.clipboard.writeText(machineId);
    setCopied(true);
    toast({ title: "Copied!", description: "Machine ID copied to clipboard." });
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    await onSignOut();
    setSigningOut(false);
  };

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!couponCode.trim()) {
      toast({ variant: "destructive", title: "Key Required", description: "Please enter a valid Coupon Code." });
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/license/activate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // ✅ Send the logged-in email so the server binds this key to the user's account
        body: JSON.stringify({ licenseKey: couponCode.trim(), email: userEmail }),
      });

      const data = await response.json();

      if (response.ok && data.active) {
        toast({ title: "Activation Successful! 🎉", description: data.message || "Your application is now unlocked." });
        await refetchStatus();
        onActivated();
      } else {
        toast({ variant: "destructive", title: "Activation Failed", description: data.message || "Invalid or expired Coupon Code." });
      }
    } catch (err) {
      toast({ variant: "destructive", title: "Connection Error", description: "Failed to connect to the licensing server. Please check your internet." });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-gradient-to-br from-slate-900 via-slate-800 to-emerald-950 p-4">
      {/* Animated background blobs */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none opacity-20">
        <div className="absolute -top-[20%] -left-[10%] w-[500px] h-[500px] rounded-full bg-emerald-500 blur-[120px] animate-pulse" />
        <div className="absolute -bottom-[20%] -right-[10%] w-[500px] h-[500px] rounded-full bg-teal-500 blur-[120px] animate-pulse" />
      </div>

      <Card className="w-full max-w-md border-slate-700/50 bg-slate-900/80 backdrop-blur-md shadow-2xl text-slate-100 relative overflow-hidden">
        {/* Top gradient accent bar */}
        <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-emerald-500 via-teal-400 to-cyan-500" />

        {/* ── Logged-in user banner + sign-out ── */}
        <div className="flex items-center justify-between px-5 pt-5 pb-0">
          <div className="flex items-center gap-2 rounded-full bg-slate-800/70 border border-slate-700/50 px-3 py-1.5">
            <Mail className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
            <span className="text-xs text-slate-300 font-medium truncate max-w-[200px]">{userEmail}</span>
          </div>
          <button
            onClick={handleSignOut}
            disabled={signingOut}
            title="Sign out and return to login"
            className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-red-400 transition-colors rounded-full px-2.5 py-1.5 hover:bg-red-500/10 border border-transparent hover:border-red-500/20"
          >
            {signingOut
              ? <Spinner className="h-3 w-3 border-red-400" />
              : <LogOut className="h-3.5 w-3.5" />}
            Sign Out
          </button>
        </div>

        <CardHeader className="text-center pt-5">
          <div className="mx-auto w-16 h-16 bg-gradient-to-tr from-emerald-500 to-teal-400 rounded-2xl flex items-center justify-center mb-4 shadow-lg shadow-emerald-500/20">
            <Key className="h-8 w-8 text-slate-950 stroke-[2.5]" />
          </div>
          <CardTitle className="text-2xl font-bold tracking-tight text-white">
            Software Activation
          </CardTitle>
          <CardDescription className="text-slate-400">
            Unlock WhatsApp Extractor Commercial Edition
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-6">
          {/* Status-specific warning alerts */}
          {isExpired && (
            <Alert variant="destructive" className="bg-red-950/40 border-red-800/50 text-red-200">
              <ShieldAlert className="h-4 w-4 text-red-400" />
              <AlertTitle className="font-semibold">Coupon Expired</AlertTitle>
              <AlertDescription className="text-xs text-red-300">
                Your license lifetime has ended. Please enter a new valid Coupon Code to renew your access.
              </AlertDescription>
            </Alert>
          )}

          {isTampered && (
            <Alert variant="destructive" className="bg-amber-950/40 border-amber-800/50 text-amber-200">
              <ShieldAlert className="h-4 w-4 text-amber-400" />
              <AlertTitle className="font-semibold">System Clock Discrepancy</AlertTitle>
              <AlertDescription className="text-xs text-amber-300">
                We detected your Windows system clock was altered. Please restore it to the correct time to continue.
              </AlertDescription>
            </Alert>
          )}

          {isHwidMismatch && (
            <Alert variant="destructive" className="bg-red-950/40 border-red-800/50 text-red-200">
              <ShieldAlert className="h-4 w-4 text-red-400" />
              <AlertTitle className="font-semibold">Hardware Mismatch Detected</AlertTitle>
              <AlertDescription className="text-xs text-red-300">
                This license key is cryptographically bound to a different computer and cannot be shared.
              </AlertDescription>
            </Alert>
          )}

          {!isExpired && !isTampered && !isHwidMismatch && (
            <div className="bg-emerald-950/20 border border-emerald-800/30 rounded-lg p-4 text-center">
              <p className="text-sm text-emerald-300/90 leading-relaxed">
                Welcome! Enter the Coupon Code provided to you. It will be permanently bound to your account{" "}
                <span className="font-semibold text-emerald-400">({userEmail})</span>.
              </p>
            </div>
          )}

          <form onSubmit={handleActivate} className="space-y-4">
            <div className="space-y-2">
              <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                Coupon Code
              </label>
              <Input
                type="text"
                placeholder="WA-XXXX-XXXX-XXXX-XXXX"
                value={couponCode}
                onChange={(e) => setCouponCode(e.target.value)}
                className="bg-slate-950/50 border-slate-700/60 text-white placeholder-slate-500 focus:border-emerald-500 focus:ring-emerald-500/20 rounded-xl"
                disabled={loading}
              />
            </div>

            <Button
              type="submit"
              disabled={loading}
              className="w-full bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-slate-950 font-bold py-2 rounded-xl transition-all shadow-md shadow-emerald-500/10 hover:shadow-emerald-500/20"
            >
              {loading ? (
                <div className="flex items-center justify-center gap-2">
                  <Spinner className="h-4 w-4 border-slate-950" />
                  Activating App...
                </div>
              ) : (
                "Activate Now"
              )}
            </Button>
          </form>

          {/* Machine Hardware ID display */}
          <div className="pt-4 border-t border-slate-800 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="flex items-center gap-1">
                <Cpu className="h-3 w-3" /> Machine HWID
              </span>
              <button
                onClick={handleCopyHwid}
                className="hover:text-emerald-400 flex items-center gap-1 transition-colors"
                title="Copy Machine ID"
              >
                {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                Copy ID
              </button>
            </div>
            <div className="bg-slate-950/60 border border-slate-800 rounded-lg p-2.5 font-mono text-[10px] text-slate-400 text-center select-all truncate">
              {machineId}
            </div>
          </div>
        </CardContent>

        <CardFooter className="text-center pb-8 pt-0 flex justify-center">
          <p className="text-xs text-slate-500">
            For support or key renewals, contact your platform administrator.
          </p>
        </CardFooter>
      </Card>
    </div>
  );
}
