import { useState, useMemo, useEffect } from "react";
import { Link, useLocation } from "wouter";
import { useGetWhatsAppStatus, getGetWhatsAppStatusQueryKey } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Search, MessageSquare, FileDown, Loader2, ArrowLeft, Inbox, CircleDot } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";

interface DirectChat {
  id: string;
  phone: string;
  name: string;
  isSaved: boolean;
  unreadCount: number;
  lastMessage: string;
  timestamp: string;
}

export default function DirectChats() {
  const [chats, setChats] = useState<DirectChat[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [isExporting, setIsExporting] = useState(false);
  const { toast } = useToast();
  const [, setLocation] = useLocation();

  const { data: status } = useGetWhatsAppStatus({
    query: {
      queryKey: getGetWhatsAppStatusQueryKey(),
      refetchInterval: 2000,
    }
  });

  useEffect(() => {
    if (status && status.state !== "ready" && status.state !== "authenticated") {
      setLocation("/");
    }
  }, [status, setLocation]);

  const fetchDirectChats = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/whatsapp/chats/direct");
      if (!response.ok) {
        throw new Error("Failed to fetch direct chats. Ensure WhatsApp is connected.");
      }
      const data = await response.json();
      setChats(data.chats || []);
    } catch (err: any) {
      console.error(err);
      setError(err.message || "Failed to load chats");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchDirectChats();
  }, []);

  const filteredChats = useMemo(() => {
    if (!search) return chats;
    const lower = search.toLowerCase();
    return chats.filter(chat => 
      chat.name.toLowerCase().includes(lower) || 
      chat.phone.toLowerCase().includes(lower) ||
      chat.lastMessage.toLowerCase().includes(lower)
    );
  }, [chats, search]);

  const handleExportChats = async () => {
    if (isExporting || chats.length === 0) return;
    
    setIsExporting(true);
    try {
      // Create clean CSV layout
      let csvContent = "Contact Name,Phone Number,Saved in Phonebook,Unread Messages,Last Message Preview,Last Active Time\n";
      
      chats.forEach((chat) => {
        // Enforce safe phone number display for Excel (+ prefix + enclosed in quotes)
        let phoneStr = chat.phone || "";
        if (phoneStr && !phoneStr.startsWith("+")) phoneStr = "+" + phoneStr;
        
        const row = [
          `"${(chat.name || '').replace(/"/g, '""')}"`,
          `"${phoneStr}"`,
          chat.isSaved ? "Yes" : "No",
          chat.unreadCount || 0,
          `"${(chat.lastMessage || '').replace(/"/g, '""').replace(/\n/g, ' ')}"`,
          `"${chat.timestamp ? new Date(chat.timestamp).toLocaleString() : ''}"`
        ];
        csvContent += row.join(",") + "\n";
      });

      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.setAttribute("href", url);
      link.setAttribute("download", `direct_contacts_${new Date().toISOString().split('T')[0]}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      toast({
        title: "Export Successful",
        description: `Exported contact details for ${chats.length} direct contacts.`,
      });
    } catch (err: any) {
      console.error(err);
      toast({
        title: "Export Failed",
        description: "An unexpected error occurred during direct chat export.",
        variant: "destructive",
      });
    } finally {
      setIsExporting(false);
    }
  };


  const formatDate = (dateStr: string) => {
    if (!dateStr) return "";
    try {
      const date = new Date(dateStr);
      const now = new Date();
      if (date.toDateString() === now.toDateString()) {
        return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      }
      return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
    } catch (e) {
      return "";
    }
  };

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] text-center px-4">
        <div className="w-16 h-16 bg-destructive/10 rounded-2xl flex items-center justify-center mb-6">
          <MessageSquare className="h-8 w-8 text-destructive" />
        </div>
        <h2 className="text-2xl font-bold mb-2">Could not load direct chats</h2>
        <p className="text-muted-foreground mb-8 max-w-md">{error}</p>
        <div className="flex gap-4">
          <Button onClick={fetchDirectChats}>Retry Now</Button>
          <Link href="/groups">
            <Button variant="outline">Go to Groups</Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Direct Chats</h1>
          <p className="text-muted-foreground mt-1 font-medium">
            {isLoading ? "Retrieving conversations..." : `Found ${chats.length} direct contacts (Saved phonebook & Unsaved chat histories)`}
          </p>
        </div>
        
        <div className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto">
          <Button 
            variant="outline" 
            className="gap-2 border-primary/20 hover:border-primary/50 bg-card hover:bg-primary/5 font-bold"
            onClick={handleExportChats}
            disabled={isExporting || isLoading || chats.length === 0}
          >
            {isExporting ? (
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
            ) : (
              <FileDown className="h-4 w-4 text-primary" />
            )}
            {isExporting ? "Exporting..." : "Export Direct Chats"}
          </Button>
          
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input 
              placeholder="Search contacts..." 
              className="pl-9 bg-card"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
      </div>

      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map(i => (
            <Card key={i} className="border-0 shadow-sm">
              <CardHeader className="pb-4">
                <Skeleton className="h-6 w-3/4 mb-2" />
                <Skeleton className="h-4 w-1/4" />
              </CardHeader>
              <CardContent>
                <Skeleton className="h-12 w-full rounded-xl" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : filteredChats.length === 0 ? (
        <Card className="border-dashed bg-transparent shadow-none border-2">
          <CardContent className="flex flex-col items-center justify-center py-20 text-center">
            <Inbox className="h-12 w-12 text-muted-foreground mb-4 opacity-50" />
            <h3 className="text-lg font-medium">No contacts found</h3>
            <p className="text-sm text-muted-foreground mt-1">
              {search ? "No direct contacts match your search query." : "We couldn't find any direct contacts."}
            </p>
            {search && (
              <Button variant="link" className="mt-4" onClick={() => setSearch("")}>
                Clear search
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredChats.map(chat => (
            <Card key={chat.id} className="group hover:border-primary/50 hover:shadow-md transition-all duration-200 border-border/50 bg-card/65 flex flex-col justify-between">
              <CardHeader className="pb-3 flex flex-row items-start justify-between space-y-0">
                <div className="space-y-1 pr-4 max-w-[80%] flex-1">
                  <CardTitle className="line-clamp-1 text-lg group-hover:text-primary transition-colors">
                    {chat.name || chat.phone}
                  </CardTitle>
                  <CardDescription className="font-mono text-xs select-all">
                    {chat.phone}
                  </CardDescription>
                  <div className="flex gap-1.5 flex-wrap">
                    {chat.isSaved ? (
                      <span className="inline-flex items-center text-[10px] font-bold text-blue-600 bg-blue-500/10 px-2 py-0.5 rounded-md mt-1 ring-1 ring-blue-500/20">
                        Saved Contact
                      </span>
                    ) : (
                      <span className="inline-flex items-center text-[10px] font-bold text-amber-600 bg-amber-500/10 px-2 py-0.5 rounded-md mt-1 ring-1 ring-amber-500/20">
                        Unsaved Chat
                      </span>
                    )}
                  </div>
                </div>
                {chat.unreadCount > 0 ? (
                  <div className="flex items-center gap-1 bg-green-500/10 text-green-600 font-bold px-2 py-0.5 rounded-full text-xs shrink-0 ring-1 ring-green-500/20">
                    <CircleDot className="h-3 w-3 animate-pulse" />
                    {chat.unreadCount} new
                  </div>
                ) : (
                  <span className="text-[10px] text-muted-foreground shrink-0 mt-1 font-medium">
                    {formatDate(chat.timestamp)}
                  </span>
                )}
              </CardHeader>
              <CardContent className="pt-0 flex-1 flex flex-col justify-between">
                <div className="p-3 rounded-xl bg-muted/30 border border-muted-foreground/5 min-h-[3.75rem] flex items-center">
                  <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed italic">
                    {chat.lastMessage ? `"${chat.lastMessage}"` : "No conversation preview"}
                  </p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
