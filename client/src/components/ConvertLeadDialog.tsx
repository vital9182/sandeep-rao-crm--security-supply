import { useEffect, useState } from "react";
import { ArrowRightLeft, Loader2 } from "lucide-react";
import { useConvertLeadToClient } from "@/lib/queries";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { INDUSTRIES } from "@/lib/leads";

/** "Convert to Client": review the details, then the lead and its work move to Clients. */
export function ConvertLeadDialog({ lead, onClose, onConverted }: { lead: any | null; onClose: () => void; onConverted?: (client: { id: string }) => void }) {
  const { mutate: convert, isPending: isConverting } = useConvertLeadToClient();
  const { toast } = useToast();
  const [convertForm, setConvertForm] = useState({
    name: '', industry: '', stage: 'Hot', contactName: '', contactEmail: '', contactPhone: '', expectedRevenue: '', notes: '',
  });

  // Filled once per lead opened: a background refresh must not wipe what is being typed
  useEffect(() => {
    if (!lead) return;
    setConvertForm({
      name: lead.name,
      industry: lead.industry || '',
      stage: 'Hot',
      contactName: lead.contactName || '',
      contactEmail: lead.contactEmail || '',
      contactPhone: lead.contactPhone || '',
      expectedRevenue: lead.estimatedValue ? String(lead.estimatedValue) : '',
      notes: lead.notes || '',
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lead?.id]);

  const handleConvert = () => {
    if (!lead) return;
    if (!convertForm.name.trim() || !convertForm.industry) {
      toast({ title: "Company name and industry are required", variant: "destructive" });
      return;
    }
    const revenueValue = parseFloat(convertForm.expectedRevenue.replace(/[^0-9.]/g, '')) || 0;
    convert({
      leadId: lead.id,
      data: {
        name: convertForm.name.trim(),
        industry: convertForm.industry,
        stage: convertForm.stage,
        averageProgress: '0',
        expectedRevenue: revenueValue.toString(),
        revenueTotal: '0',
        notes: convertForm.notes.trim() || null,
        contactName: convertForm.contactName.trim() || null,
        contactEmail: convertForm.contactEmail.trim() || null,
        contactPhone: convertForm.contactPhone.trim() || null,
      },
    }, {
      onSuccess: (client: any) => {
        onClose();
        toast({ title: '🎉 Lead converted!', description: `${convertForm.name} is now a client.` });
        onConverted?.(client);
      },
    });
  };

  return (
    <Dialog open={!!lead} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="macos-panel sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ArrowRightLeft className="h-5 w-5 text-green-600 dark:text-green-300" />
            Convert Lead to Client
          </DialogTitle>
          <DialogDescription>
            Review and confirm the client details. The lead moves to Clients, with all of its tasks, repeating tasks and their comments.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-2 max-h-[65vh] overflow-y-auto pr-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2 space-y-2">
              <Label htmlFor="convert-name">Company Name *</Label>
              <Input
                id="convert-name"
                value={convertForm.name}
                onChange={(e) => setConvertForm(p => ({ ...p, name: e.target.value }))}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="convert-industry">Industry *</Label>
              <select
                id="convert-industry"
                className="w-full h-9 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
                value={convertForm.industry}
                onChange={(e) => setConvertForm(p => ({ ...p, industry: e.target.value }))}
              >
                <option value="">Select industry</option>
                {INDUSTRIES.map(ind => <option key={ind} value={ind}>{ind}</option>)}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="convert-stage">Client Stage</Label>
              <select
                id="convert-stage"
                className="w-full h-9 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
                value={convertForm.stage}
                onChange={(e) => setConvertForm(p => ({ ...p, stage: e.target.value }))}
              >
                <option value="Hot">Hot</option>
                <option value="Warm">Warm</option>
                <option value="Cold">Cold</option>
                <option value="Hold">Hold</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="convert-contact-name">Contact Name</Label>
              <Input
                id="convert-contact-name"
                value={convertForm.contactName}
                onChange={(e) => setConvertForm(p => ({ ...p, contactName: e.target.value }))}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="convert-contact-email">Contact Email</Label>
              <Input
                id="convert-contact-email"
                type="email"
                value={convertForm.contactEmail}
                onChange={(e) => setConvertForm(p => ({ ...p, contactEmail: e.target.value }))}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="convert-contact-phone">Contact Phone</Label>
              <Input
                id="convert-contact-phone"
                value={convertForm.contactPhone}
                onChange={(e) => setConvertForm(p => ({ ...p, contactPhone: e.target.value }))}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="convert-revenue">Expected Revenue (₹)</Label>
              <Input
                id="convert-revenue"
                type="number"
                value={convertForm.expectedRevenue}
                onChange={(e) => setConvertForm(p => ({ ...p, expectedRevenue: e.target.value }))}
              />
            </div>
            <div className="sm:col-span-2 space-y-2">
              <Label htmlFor="convert-notes">Notes</Label>
              <Textarea
                id="convert-notes"
                value={convertForm.notes}
                onChange={(e) => setConvertForm(p => ({ ...p, notes: e.target.value }))}
                rows={3}
              />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button
            onClick={handleConvert}
            disabled={isConverting}
            className="bg-green-600 hover:bg-green-700 text-white gap-2"
          >
            {isConverting ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRightLeft className="h-4 w-4" />}
            Convert to Client
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
