import { useState } from "react";
import { api } from "@/api/splitmateApi";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2 } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

export default function SettleUpDialog({ open, onOpenChange, group, debts }) {
  const [paidBy, setPaidBy] = useState("");
  const [paidTo, setPaidTo] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const queryClient = useQueryClient();

  const members = group?.members || [];
  const memberNames = group?.member_names || {};
  const getName = (email) => memberNames[email] || email?.split("@")[0] || email;

  const handleDebtSelect = (debt) => {
    setPaidBy(debt.from);
    setPaidTo(debt.to);
    setAmount(String(debt.amount));
  };

  const handleSave = async () => {
    if (!paidBy || !paidTo) { toast.error("Select both parties"); return; }
    if (paidBy === paidTo) { toast.error("Can't settle with yourself"); return; }
    if (!amount || parseFloat(amount) <= 0) { toast.error("Enter a valid amount"); return; }

    setSaving(true);
    await api.entities.Settlement.create({
      group_id: group.id,
      paid_by: paidBy,
      paid_to: paidTo,
      amount: parseFloat(amount),
      currency: group.currency || "₹",
      note: note.trim(),
    });

    toast.success("Settlement recorded");
    queryClient.invalidateQueries({ queryKey: ["settlements"] });
    queryClient.invalidateQueries({ queryKey: ["expenses"] });
    setSaving(false);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Settle Up</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 mt-2">
          {debts.length > 0 && (
            <div>
              <Label className="mb-2 block">Quick settle a balance</Label>
              <div className="space-y-1.5">
                {debts.map((d, i) => (
                  <button
                    key={i}
                    onClick={() => handleDebtSelect(d)}
                    className="w-full text-left px-3 py-2.5 rounded-lg border border-border hover:bg-muted/50 transition text-sm"
                  >
                    <span className="font-medium">{getName(d.from)}</span>
                    <span className="text-muted-foreground"> owes </span>
                    <span className="font-medium">{getName(d.to)}</span>
                    <span className="text-accent font-bold"> ₹{d.amount.toFixed(2)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          <div>
            <Label>Who paid</Label>
            <Select value={paidBy} onValueChange={setPaidBy}>
              <SelectTrigger className="mt-1.5"><SelectValue placeholder="Select member" /></SelectTrigger>
              <SelectContent>
                {members.map((m) => <SelectItem key={m} value={m}>{getName(m)}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Paid to</Label>
            <Select value={paidTo} onValueChange={setPaidTo}>
              <SelectTrigger className="mt-1.5"><SelectValue placeholder="Select member" /></SelectTrigger>
              <SelectContent>
                {members.map((m) => <SelectItem key={m} value={m}>{getName(m)}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Amount (₹)</Label>
            <Input value={amount} onChange={(e) => setAmount(e.target.value)} type="number" min="0" step="0.01" placeholder="0.00" className="mt-1.5" />
          </div>
          <div>
            <Label>Note (optional)</Label>
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional note" className="mt-1.5" />
          </div>
          <Button onClick={handleSave} disabled={saving} className="w-full rounded-xl">
            {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            Record Settlement
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}