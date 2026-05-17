import { useState, useCallback } from "react";
import { useLocation } from "wouter";
import { read, utils } from "xlsx";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { 
  Upload, 
  FileSpreadsheet, 
  Settings2, 
  Users, 
  CheckCircle2, 
  AlertCircle,
  Loader2,
  ArrowRight,
  Info
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { getGetGroupsQueryKey } from "@workspace/api-client-react";

interface PreviewData {
  headers: string[];
  rows: any[];
}

export default function CreateGroup() {
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [phoneColumn, setPhoneColumn] = useState<string>("");
  const [groupName, setGroupName] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);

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
          
          // Try to auto-detect phone column
          const phoneIdx = headers.findIndex(h => 
            h.toLowerCase().includes("phone") || 
            h.toLowerCase().includes("mobile") || 
            h.toLowerCase().includes("contact") ||
            h.toLowerCase().includes("number")
          );
          if (phoneIdx !== -1) setPhoneColumn(headers[phoneIdx]);
        }
      } catch (err) {
        toast({
          title: "Error reading file",
          description: "Please ensure you uploaded a valid Excel or CSV file.",
          variant: "destructive"
        });
      }
    };
    reader.readAsBinaryString(uploadedFile);
  }, [toast]);

  const createGroupMutation = useMutation({
    mutationFn: async (payload: { name: string, participants: string[] }) => {
      const res = await fetch("/api/whatsapp/groups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.message || "Failed to create group");
      }
      return res.json();
    },
    onSuccess: () => {
      toast({
        title: "Success!",
        description: `Group "${groupName}" has been created successfully.`,
      });
      queryClient.invalidateQueries({ queryKey: getGetGroupsQueryKey() });
      setLocation("/groups");
    },
    onError: (err: Error) => {
      toast({
        title: "Creation failed",
        description: err.message,
        variant: "destructive"
      });
    }
  });

  const handleCreateGroup = () => {
    if (!groupName) {
      toast({ title: "Group Name Required", description: "Please enter a name for your new group.", variant: "destructive" });
      return;
    }
    if (!phoneColumn) {
      toast({ title: "Column Required", description: "Please select the column containing phone numbers.", variant: "destructive" });
      return;
    }

    const colIdx = preview?.headers.indexOf(phoneColumn);
    if (colIdx === undefined || colIdx === -1) return;

    const participants = preview?.rows
      .map(row => String(row[colIdx]).trim())
      .filter(p => p && p.length >= 10);

    if (!participants || participants.length === 0) {
      toast({ title: "No numbers found", description: "We couldn't find any valid phone numbers in that column.", variant: "destructive" });
      return;
    }

    createGroupMutation.mutate({ name: groupName, participants });
  };

  const validCount = preview ? preview.rows.filter(row => {
    const colIdx = preview.headers.indexOf(phoneColumn);
    const val = String(row[colIdx] || "");
    return val.replace(/\D/g, "").length >= 10;
  }).length : 0;

  return (
    <div className="max-w-4xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Bulk Group Creator</h1>
        <p className="text-muted-foreground mt-1">
          Create new WhatsApp groups by uploading a contact list from Excel or CSV.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <div className="space-y-6">
          {/* Step 1: Upload */}
          <Card className="border-0 shadow-sm bg-card/50 backdrop-blur-sm ring-1 ring-border/50">
            <CardHeader>
              <div className="flex items-center gap-2 text-primary font-semibold mb-1">
                <div className="w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center text-xs">1</div>
                Upload Contact List
              </div>
              <CardDescription>Upload your .xlsx, .xls, or .csv file</CardDescription>
            </CardHeader>
            <CardContent>
              <div className={`relative border-2 border-dashed rounded-2xl p-8 transition-all flex flex-col items-center justify-center text-center ${file ? 'border-primary/40 bg-primary/5' : 'border-border hover:border-primary/40 hover:bg-muted/50'}`}>
                <input 
                  type="file" 
                  accept=".xlsx, .xls, .csv" 
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  onChange={handleFileUpload}
                />
                <div className={`w-12 h-12 rounded-xl flex items-center justify-center mb-4 ${file ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>
                  {file ? <FileSpreadsheet className="h-6 w-6" /> : <Upload className="h-6 w-6" />}
                </div>
                {file ? (
                  <div className="space-y-1">
                    <p className="font-medium text-foreground">{file.name}</p>
                    <p className="text-xs text-muted-foreground">{(file.size / 1024).toFixed(1)} KB • {preview?.rows.length || 0} rows detected</p>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <p className="font-medium">Click or drag file here</p>
                    <p className="text-xs text-muted-foreground">Supports Excel and CSV formats</p>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Step 2: Settings */}
          <Card className={`border-0 shadow-sm bg-card/50 backdrop-blur-sm ring-1 ring-border/50 transition-opacity ${!file ? 'opacity-50 pointer-events-none' : ''}`}>
            <CardHeader>
              <div className="flex items-center gap-2 text-primary font-semibold mb-1">
                <div className="w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center text-xs">2</div>
                Configure Group
              </div>
              <CardDescription>Select columns and name your group</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="phone-col">Phone Number Column</Label>
                <Select value={phoneColumn} onValueChange={setPhoneColumn}>
                  <SelectTrigger id="phone-col" className="bg-background">
                    <SelectValue placeholder="Select column..." />
                  </SelectTrigger>
                  <SelectContent>
                    {preview?.headers.map(header => (
                      <SelectItem key={header} value={header}>{header}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="group-name">New Group Name</Label>
                <Input 
                  id="group-name"
                  placeholder="e.g., Marketing Event Q4" 
                  className="bg-background"
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                />
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          {/* Preview / Summary */}
          <Card className={`border-0 shadow-sm bg-card/50 backdrop-blur-sm ring-1 ring-border/50 h-full flex flex-col transition-opacity ${!preview ? 'opacity-50' : ''}`}>
            <CardHeader className="pb-4">
              <CardTitle className="text-lg flex items-center gap-2">
                <Users className="h-5 w-5 text-primary" />
                Review Summary
              </CardTitle>
            </CardHeader>
            <CardContent className="flex-1 space-y-6">
              {preview ? (
                <>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="p-4 rounded-2xl bg-muted/50 border border-border/50">
                      <p className="text-xs text-muted-foreground uppercase font-bold tracking-wider mb-1">Detected</p>
                      <p className="text-2xl font-bold">{preview.rows.length}</p>
                      <p className="text-[10px] text-muted-foreground">Total records in file</p>
                    </div>
                    <div className="p-4 rounded-2xl bg-primary/5 border border-primary/10">
                      <p className="text-xs text-primary uppercase font-bold tracking-wider mb-1">Valid Numbers</p>
                      <p className="text-2xl font-bold text-primary">{validCount}</p>
                      <p className="text-[10px] text-muted-foreground">Ready to be added</p>
                    </div>
                  </div>

                  <div className="space-y-3 p-4 rounded-2xl bg-yellow-500/5 border border-yellow-500/10">
                    <div className="flex gap-2 text-yellow-600">
                      <Info className="h-4 w-4 shrink-0 mt-0.5" />
                      <p className="text-xs font-medium">Important Safety Note</p>
                    </div>
                    <p className="text-[11px] text-muted-foreground leading-relaxed">
                      Adding many people who don't know you can lead to account restrictions. 
                      We recommend adding members in small batches and ensuring they expect to be in this group.
                    </p>
                  </div>

                  <div className="pt-4 mt-auto">
                    <Button 
                      className="w-full h-12 text-base font-bold shadow-lg shadow-primary/20"
                      disabled={!groupName || !phoneColumn || validCount === 0 || createGroupMutation.isPending}
                      onClick={handleCreateGroup}
                    >
                      {createGroupMutation.isPending ? (
                        <>
                          <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                          Creating Group...
                        </>
                      ) : (
                        <>
                          Create Group
                          <ArrowRight className="ml-2 h-5 w-5" />
                        </>
                      )}
                    </Button>
                    <p className="text-[10px] text-center text-muted-foreground mt-4">
                      By clicking create, you agree to follow WhatsApp's terms of service.
                    </p>
                  </div>
                </>
              ) : (
                <div className="flex flex-col items-center justify-center py-20 text-center text-muted-foreground">
                  <div className="w-16 h-16 bg-muted rounded-full flex items-center justify-center mb-4 opacity-50">
                    <Settings2 className="h-8 w-8" />
                  </div>
                  <p className="max-w-[200px] text-sm">Upload a file to see the creation summary here.</p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
