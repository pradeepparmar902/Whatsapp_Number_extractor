import { useState, useMemo, useEffect } from "react";
import { Link, useLocation } from "wouter";
import { useGetGroups, getGetGroupsQueryKey, useGetWhatsAppStatus, getGetWhatsAppStatusQueryKey } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Search, Users, ArrowRight, ServerCrash, Download, FileDown, Loader2 } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";

export default function Groups() {
  const [search, setSearch] = useState("");
  const [isExporting, setIsExporting] = useState(false);
  const { toast } = useToast();
  
  const { data: status } = useGetWhatsAppStatus({
    query: {
      queryKey: getGetWhatsAppStatusQueryKey(),
      refetchInterval: 2000,
    }
  });

  const [, setLocation] = useLocation();

  useEffect(() => {
    if (status && status.state !== "ready" && status.state !== "authenticated") {
      setLocation("/");
    }
  }, [status, setLocation]);

  const { data: groupsResponse, isLoading, error } = useGetGroups({
    query: {
      queryKey: getGetGroupsQueryKey(),
      // Auto-refetch every 5 seconds if we have 0 groups, because WhatsApp might still be syncing in the background
      refetchInterval: (query) => {
        const data = query.state.data as any;
        return (!data || !data.groups || data.groups.length === 0) ? 5000 : false;
      }
    }
  });

  const filteredGroups = useMemo(() => {
    if (!groupsResponse?.groups) return [];
    if (!search) return groupsResponse.groups;
    const lower = search.toLowerCase();
    return groupsResponse.groups.filter(g => 
      g.name.toLowerCase().includes(lower) || 
      (g.description && g.description.toLowerCase().includes(lower))
    );
  }, [groupsResponse?.groups, search]);

  const [exportProgress, setExportProgress] = useState({ current: 0, total: 0 });

  const handleExportAll = async () => {
    if (isExporting || !groupsResponse?.groups) return;
    
    setIsExporting(true);
    setExportProgress({ current: 0, total: groupsResponse.groups.length });
    
    try {
      const allData: any[] = [];
      const groups = groupsResponse.groups;
      
      for (let i = 0; i < groups.length; i++) {
        const group = groups[i];
        setExportProgress({ current: i + 1, total: groups.length });
        
        try {
          const res = await fetch(`/api/whatsapp/groups/${encodeURIComponent(group.id)}/participants`);
          if (!res.ok) continue;
          
          const groupData = await res.json();
          if (groupData && groupData.participants) {
            allData.push(groupData);
          }
        } catch (e) {
          console.error(`Failed to fetch group ${group.name}`, e);
        }
      }

      if (allData.length === 0) {
        toast({
          title: "No data to export",
          description: "No groups or participants could be resolved.",
          variant: "destructive",
        });
        return;
      }

      // Flatten data for CSV
      let csvContent = "Group Name,Group ID,Name,Phone,Is Admin\n";
      allData.forEach((group: any) => {
        group.participants.forEach((p: any) => {
          let phone = p.phone || "";
          if (phone && !phone.startsWith("+")) phone = "+" + phone;
          
          const row = [
            `"${(group.groupName || '').replace(/"/g, '""')}"`,
            `"${group.groupId || ''}"`,
            `"${(p.name || '').replace(/"/g, '""')}"`,
            `"${phone}"`,
            p.isAdmin ? "Yes" : "No"
          ];
          csvContent += row.join(",") + "\n";
        });
      });

      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.setAttribute("href", url);
      link.setAttribute("download", `all_whatsapp_groups_${new Date().toISOString().split('T')[0]}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      
      toast({
        title: "Export Successful",
        description: `Successfully exported ${allData.length} groups.`,
      });
    } catch (error) {
      console.error("Export failed:", error);
      toast({
        title: "Export Failed",
        description: "An unexpected error occurred during bulk extraction.",
        variant: "destructive",
      });
    } finally {
      setIsExporting(false);
      setExportProgress({ current: 0, total: 0 });
    }
  };

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] text-center px-4">
        <div className="w-16 h-16 bg-destructive/10 rounded-2xl flex items-center justify-center mb-6">
          <ServerCrash className="h-8 w-8 text-destructive" />
        </div>
        <h2 className="text-2xl font-bold mb-2">Could not load groups</h2>
        <p className="text-muted-foreground mb-8 max-w-md">
          {error instanceof Error ? error.message : "Make sure your WhatsApp is connected and try again."}
        </p>
        <div className="flex gap-4">
          <Button onClick={() => window.location.reload()}>
            Retry Now
          </Button>
          <Link href="/">
            <Button variant="outline">Return to Home</Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Your Groups</h1>
          <p className="text-muted-foreground mt-1">
            {isLoading ? "Loading your groups..." : `Found ${groupsResponse?.total || 0} groups connected to your account`}
          </p>
        </div>
        <div className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto">
          <Button 
            variant="outline" 
            className="gap-2 border-primary/20 hover:border-primary/50 bg-card hover:bg-primary/5"
            onClick={handleExportAll}
            disabled={isExporting || isLoading || filteredGroups.length === 0}
          >
            {isExporting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileDown className="h-4 w-4 text-primary" />
            )}
            {isExporting ? `Extracting ${exportProgress.current}/${exportProgress.total}...` : "Export All Groups"}
          </Button>
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input 
              placeholder="Search groups..." 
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
                <Skeleton className="h-10 w-full rounded-xl" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : filteredGroups.length === 0 ? (
        <Card className="border-dashed bg-transparent shadow-none border-2">
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <Users className="h-12 w-12 text-muted-foreground mb-4 opacity-50" />
            <h3 className="text-lg font-medium">No groups found</h3>
            <p className="text-sm text-muted-foreground mt-1">
              {search ? "No groups match your search query." : "You are not part of any WhatsApp groups."}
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
          {filteredGroups.map(group => (
            <Link key={group.id} href={`/groups/${encodeURIComponent(group.id)}`}>
              <Card className="group cursor-pointer hover:border-primary/50 hover:shadow-md transition-all duration-200 border-border/50 bg-card">
                <CardHeader className="pb-4">
                  <CardTitle className="line-clamp-1 text-lg group-hover:text-primary transition-colors">
                    {group.name}
                  </CardTitle>
                  <CardDescription className="flex items-center gap-1.5 font-medium">
                    <Users className="h-3.5 w-3.5" />
                    {group.participantCount} members
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-muted-foreground line-clamp-2 min-h-[2.5rem]">
                    {group.description || "No description available"}
                  </p>
                  <div className="mt-6 flex items-center text-sm font-medium text-primary opacity-0 -translate-x-2 group-hover:opacity-100 group-hover:translate-x-0 transition-all">
                    Extract numbers <ArrowRight className="ml-1.5 h-4 w-4" />
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
