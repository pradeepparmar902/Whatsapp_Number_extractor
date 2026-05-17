import { QRCodeSVG } from "qrcode.react";
import { useGetWhatsAppStatus, getGetWhatsAppStatusQueryKey } from "@workspace/api-client-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Smartphone, ShieldCheck, Loader2 } from "lucide-react";
import { useLocation } from "wouter";
import { useEffect } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";

export default function Home() {
  const [, setLocation] = useLocation();
  const { data: status, isLoading } = useGetWhatsAppStatus({
    query: {
      queryKey: getGetWhatsAppStatusQueryKey(),
      refetchInterval: 2000,
    }
  });

  useEffect(() => {
    if (status?.state === "ready" || status?.state === "authenticated") {
      setLocation("/groups");
    }
  }, [status?.state, setLocation]);



  return (
    <div className="max-w-2xl mx-auto mt-8">
      <Card className="border-0 shadow-xl bg-card/50 backdrop-blur-sm">
        <CardHeader className="text-center pb-8 pt-10">
          <div className="mx-auto w-16 h-16 bg-primary/10 rounded-2xl flex items-center justify-center mb-4">
            <Smartphone className="h-8 w-8 text-primary" />
          </div>
          <CardTitle className="text-3xl font-bold tracking-tight">Connect WhatsApp</CardTitle>
          <CardDescription className="text-base mt-2">
            Link your account to instantly extract members from your groups
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col items-center pb-12">
          <div className="bg-white p-6 rounded-3xl shadow-sm border border-black/5 ring-1 ring-black/5 mb-8 min-h-[300px] min-w-[300px] flex items-center justify-center">
            {status?.state === "qr" && status.qrCode ? (
              <QRCodeSVG 
                value={status.qrCode} 
                size={256}
                level="L"
                includeMargin={false}
              />
            ) : status?.state === "initializing" ? (
              <div className="flex flex-col items-center gap-4 text-muted-foreground">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
                <p>Generating QR code...</p>
              </div>
            ) : status?.state === "authenticated" ? (
              <div className="flex flex-col items-center gap-4 text-primary text-center px-4">
                <ShieldCheck className="h-12 w-12 animate-pulse" />
                <div>
                  <p className="font-medium text-foreground text-lg">Authenticated! Syncing...</p>
                  <p className="text-sm text-muted-foreground mt-2">
                    WhatsApp is securely downloading your chat history to this device. For accounts with many groups, this initial sync can take <strong>3 to 8 minutes</strong>. Please keep this page open.
                  </p>
                </div>
              </div>
            ) : status?.state === "disconnected" ? (
              <div className="flex flex-col items-center gap-4 text-destructive">
                <p className="font-medium text-destructive">Disconnected</p>
                <Button 
                  variant="outline"
                  size="sm"
                  onClick={() => window.location.reload()}
                >
                  Click to reconnect
                </Button>
              </div>
            ) : (
              <Skeleton className="w-[256px] h-[256px] rounded-xl" />
            )}
          </div>

          <div className="grid gap-6 w-full max-w-sm">
            <div className="flex gap-4 items-start">
              <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold shrink-0">1</div>
              <div>
                <p className="font-medium">Open WhatsApp</p>
                <p className="text-sm text-muted-foreground">Open WhatsApp on your phone</p>
              </div>
            </div>
            <div className="flex gap-4 items-start">
              <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold shrink-0">2</div>
              <div>
                <p className="font-medium">Linked Devices</p>
                <p className="text-sm text-muted-foreground">Tap Menu or Settings and select Linked Devices</p>
              </div>
            </div>
            <div className="flex gap-4 items-start">
              <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold shrink-0">3</div>
              <div>
                <p className="font-medium">Scan QR Code</p>
                <p className="text-sm text-muted-foreground">Point your phone to this screen to capture the code</p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
