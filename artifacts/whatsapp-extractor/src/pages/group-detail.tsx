import { useParams, Link } from "wouter";
import { useGetGroupParticipants, getGetGroupParticipantsQueryKey } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { 
  ArrowLeft, 
  Download, 
  Copy, 
  CheckCircle2, 
  Shield, 
  User, 
  UserPlus, 
  Upload, 
  Loader2,
  FileSpreadsheet,
  Info
} from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { useState, useCallback } from "react";
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogTrigger,
  DialogDescription,
  DialogFooter
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { read, utils } from "xlsx";
import { useMutation, useQueryClient } from "@tanstack/react-query";

interface PreviewData {
  headers: string[];
  rows: any[];
}

export default function GroupDetail() {
  const { groupId } = useParams();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [copiedType, setCopiedType] = useState<string | null>(null);
  
  // Bulk Add States
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [phoneColumn, setPhoneColumn] = useState<string>("");

  const { data, isLoading } = useGetGroupParticipants(groupId || "", {
    query: {
      queryKey: getGetGroupParticipantsQueryKey(groupId || ""),
      enabled: !!groupId,
    }
  });

  const handleFileUpload = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const uploadedFile = e.target.files?.[0];
    if (!uploadedFile) return;

    setFile(uploadedFile);
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const bstr = evt.target?.result;
        const wb = read(bstr, { type: 'binary' });
        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];
        const data = utils.sheet_to_json(ws, { header: 1 }) as any[][];
        
        if (data.length > 0) {
          const headers = data[0].map(h => String(h));
          const rows = data.slice(1);
          setPreview({ headers, rows });
          const phoneIdx = headers.findIndex(h => 
            h.toLowerCase().includes("phone") || h.toLowerCase().includes("mobile") || h.toLowerCase().includes("contact")
          );
          if (phoneIdx !== -1) setPhoneColumn(headers[phoneIdx]);
        }
      } catch (err) {
        toast({ title: "Error reading file", description: "Invalid Excel or CSV file.", variant: "destructive" });
      }
    };
    reader.readAsBinaryString(uploadedFile);
  }, [toast]);

  const addMembersMutation = useMutation({
    mutationFn: async (participants: string[]) => {
      const res = await fetch(`/api/whatsapp/groups/${groupId}/participants`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ participants }),
      });
      const data = await res.json();
      if (!res.ok && res.status !== 207) {
        throw new Error(data.message || "Failed to add members");
      }
      return data;
    },
    onSuccess: (res) => {
      if (res.error === "partial_success") {
        toast({ 
          title: "Partial Success", 
          description: res.message,
          variant: "default" 
        });
      } else {
        toast({ title: "Success!", description: res.message });
      }
      setIsDialogOpen(false);
      setFile(null);
      setPreview(null);
      queryClient.invalidateQueries({ queryKey: getGetGroupParticipantsQueryKey(groupId || "") });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    }
  });

  const handleBulkAdd = () => {
    if (!phoneColumn || !preview) return;
    const colIdx = preview.headers.indexOf(phoneColumn);
    const participants = preview.rows
      .map(row => String(row[colIdx] || "").trim())
      .filter(p => p && p.length >= 10);
    
    if (participants.length === 0) {
      toast({ title: "No numbers found", description: "No valid numbers in selected column.", variant: "destructive" });
      return;
    }
    addMembersMutation.mutate(participants);
  };

  const handleCopyLines = () => {
    if (!data?.participants) return;
    const text = data.participants.map(p => p.phone).join("\n");
    navigator.clipboard.writeText(text);
    setCopiedType("lines");
    toast({ title: "Copied!", description: "Numbers copied to clipboard." });
    setTimeout(() => setCopiedType(null), 2000);
  };

  const handleCopyCommas = () => {
    if (!data?.participants) return;
    const text = data.participants.map(p => p.phone).join(", ");
    navigator.clipboard.writeText(text);
    setCopiedType("commas");
    toast({ title: "Copied!", description: "Comma-separated numbers copied." });
    setTimeout(() => setCopiedType(null), 2000);
  };

  const handleDownloadCSV = () => {
    if (!data?.participants) return;
    const headers = ["Phone", "Name", "Is Admin"];
    const rows = data.participants.map(p => [p.phone, `"${(p.name || "").replace(/"/g, '""')}"`, p.isAdmin ? "Yes" : "No"]);
    const csvContent = [headers.join(","), ...rows.map(r => r.join(","))].join("\n");
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.setAttribute("href", url);
    link.setAttribute("download", `${data.groupName.replace(/[^a-z0-9]/gi, '_').toLowerCase()}_members.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col sm:flex-row sm:items-center gap-4 mb-8">
        <div className="flex items-center gap-4">
          <Link href="/groups">
            <Button variant="outline" size="icon" className="shrink-0 h-10 w-10 rounded-full">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div className="flex-1 min-w-0">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight truncate">
              {isLoading ? <Skeleton className="h-8 w-64" /> : data?.groupName}
            </h1>
            <p className="text-muted-foreground mt-1">
              {isLoading ? <Skeleton className="h-4 w-32 mt-1" /> : `${data?.total || 0} members`}
            </p>
          </div>
        </div>

        <div className="sm:ml-auto">
          <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
            <DialogTrigger asChild>
              <Button className="w-full sm:w-auto h-11 px-6 shadow-lg shadow-primary/20">
                <UserPlus className="h-4 w-4 mr-2" />
                Bulk Add Members
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[500px] p-0 overflow-hidden border-0 shadow-2xl">
              <DialogHeader className="p-6 pb-0">
                <DialogTitle className="text-xl">Add Members from Excel</DialogTitle>
                <DialogDescription>
                  Upload an Excel/CSV file to add multiple members at once.
                </DialogDescription>
              </DialogHeader>
              
              <div className="p-6 space-y-6">
                <div className={`relative border-2 border-dashed rounded-2xl p-8 transition-all flex flex-col items-center justify-center text-center ${file ? 'border-primary/40 bg-primary/5' : 'border-border hover:border-primary/40 hover:bg-muted/50'}`}>
                  <input type="file" accept=".xlsx, .xls, .csv" className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" onChange={handleFileUpload} />
                  <div className={`w-12 h-12 rounded-xl flex items-center justify-center mb-4 ${file ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>
                    {file ? <FileSpreadsheet className="h-6 w-6" /> : <Upload className="h-6 w-6" />}
                  </div>
                  {file ? (
                    <div className="space-y-1">
                      <p className="font-medium text-foreground">{file.name}</p>
                      <p className="text-xs text-muted-foreground">{preview?.rows.length || 0} rows detected</p>
                    </div>
                  ) : (
                    <p className="font-medium">Click or drag file here</p>
                  )}
                </div>

                {preview && (
                  <div className="space-y-4 animate-in fade-in slide-in-from-top-2">
                    <div className="space-y-2">
                      <Label>Phone Number Column</Label>
                      <Select value={phoneColumn} onValueChange={setPhoneColumn}>
                        <SelectTrigger className="bg-background">
                          <SelectValue placeholder="Select column..." />
                        </SelectTrigger>
                        <SelectContent>
                          {preview.headers.map(h => <SelectItem key={h} value={h}>{h}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="p-4 rounded-xl bg-yellow-500/5 border border-yellow-500/10 flex gap-3 text-yellow-600">
                      <Info className="h-4 w-4 shrink-0 mt-0.5" />
                      <p className="text-[11px] leading-relaxed">
                        WhatsApp may block accounts that add many unknown people at once. We recommend small batches.
                      </p>
                    </div>
                  </div>
                )}
              </div>

              <DialogFooter className="p-6 bg-muted/50 border-t">
                <Button variant="ghost" onClick={() => setIsDialogOpen(false)}>Cancel</Button>
                <Button 
                  disabled={!file || !phoneColumn || addMembersMutation.isPending}
                  onClick={handleBulkAdd}
                  className="px-8"
                >
                  {addMembersMutation.isPending ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Adding...
                    </>
                  ) : (
                    "Add Members"
                  )}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Button variant="outline" className="h-14 font-medium" onClick={handleCopyLines} disabled={isLoading || !data?.participants?.length}>
          {copiedType === "lines" ? <CheckCircle2 className="h-4 w-4 mr-2 text-primary" /> : <Copy className="h-4 w-4 mr-2" />}
          Copy All (Newlines)
        </Button>
        <Button variant="outline" className="h-14 font-medium" onClick={handleCopyCommas} disabled={isLoading || !data?.participants?.length}>
          {copiedType === "commas" ? <CheckCircle2 className="h-4 w-4 mr-2 text-primary" /> : <Copy className="h-4 w-4 mr-2" />}
          Copy All (Commas)
        </Button>
        <Button className="h-14 font-medium" onClick={handleDownloadCSV} disabled={isLoading || !data?.participants?.length}>
          <Download className="h-4 w-4 mr-2" />
          Download CSV
        </Button>
      </div>

      <Card className="overflow-hidden border-border/50 shadow-sm bg-card">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader className="bg-muted/50">
              <TableRow>
                <TableHead className="w-[300px]">Phone Number</TableHead>
                <TableHead>Contact Name</TableHead>
                <TableHead className="w-[100px] text-right">Role</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell><Skeleton className="h-5 w-32" /></TableCell>
                    <TableCell><Skeleton className="h-5 w-48" /></TableCell>
                    <TableCell className="text-right"><Skeleton className="h-5 w-16 ml-auto" /></TableCell>
                  </TableRow>
                ))
              ) : !data?.participants?.length ? (
                <TableRow>
                  <TableCell colSpan={3} className="h-32 text-center text-muted-foreground">No participants found</TableCell>
                </TableRow>
              ) : (
                data.participants.map((participant) => (
                  <TableRow key={participant.id} className="hover:bg-muted/30">
                    <TableCell className="font-medium font-mono text-sm">{participant.phone}</TableCell>
                    <TableCell>
                      {participant.name ? (
                        <div className="flex items-center gap-2">
                          <div className="h-6 w-6 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                            <span className="text-[10px] font-bold text-primary">{participant.name.charAt(0).toUpperCase()}</span>
                          </div>
                          {participant.name}
                        </div>
                      ) : (
                        <span className="text-muted-foreground italic flex items-center gap-2">
                          <User className="h-3.5 w-3.5 opacity-50" />
                          Unknown
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      {participant.isAdmin ? (
                        <div className="inline-flex items-center text-xs font-medium text-primary bg-primary/10 px-2 py-1 rounded-md">
                          <Shield className="h-3 w-3 mr-1" />
                          Admin
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">Member</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </Card>
    </div>
  );
}
