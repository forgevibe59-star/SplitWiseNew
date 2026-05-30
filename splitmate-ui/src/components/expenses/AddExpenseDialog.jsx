import { useState, useEffect } from "react";
import { api } from "@/api/splitmateApi";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Loader2 } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { format } from "date-fns";
import { useFeatureFlags } from "@/lib/useFeatureFlags";

function toDateTimeLocalValue(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function toIsoWithLocalOffset(localDateTime) {
  if (!localDateTime) return null;
  const date = new Date(localDateTime);
  if (Number.isNaN(date.getTime())) return null;
  const tzo = -date.getTimezoneOffset();
  const sign = tzo >= 0 ? "+" : "-";
  const pad = (n) => String(Math.floor(Math.abs(n))).padStart(2, "0");
  const hh = pad(tzo / 60);
  const mm = pad(tzo % 60);
  const yyyy = date.getFullYear();
  const mon = pad(date.getMonth() + 1);
  const dd = pad(date.getDate());
  const h = pad(date.getHours());
  const m = pad(date.getMinutes());
  const s = pad(date.getSeconds());
  return `${yyyy}-${mon}-${dd}T${h}:${m}:${s}${sign}${hh}:${mm}`;
}

export default function AddExpenseDialog({ open, onOpenChange, group, editExpense }) {
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [paidBy, setPaidBy] = useState("");
  const [splitType, setSplitType] = useState("equal");
  const [customSplits, setCustomSplits] = useState({});
  const [date, setDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [dueAt, setDueAt] = useState("");
  const [reminderDays, setReminderDays] = useState("3,1,0");
  const [isRecurring, setIsRecurring] = useState(false);
  const [frequency, setFrequency] = useState("monthly");
  const [saving, setSaving] = useState(false);
  const queryClient = useQueryClient();
  const { recurringExpenses } = useFeatureFlags();

  useEffect(() => {
    if (editExpense) {
      setDescription(editExpense.description || "");
      setAmount(String(editExpense.amount || ""));
      setPaidBy(editExpense.paid_by || "");
      setSplitType(editExpense.split_type || "equal");
      setCustomSplits(editExpense.splits || {});
      setDate(editExpense.date || format(new Date(), "yyyy-MM-dd"));
      setDueAt(toDateTimeLocalValue(editExpense.due_at));
      setReminderDays((editExpense.reminder_days || [3, 1, 0]).join(","));
      setIsRecurring(Boolean(editExpense.is_recurring));
    } else {
      setDescription("");
      setAmount("");
      setPaidBy(group?.members?.[0] || "");
      setSplitType("equal");
      setCustomSplits({});
      setDate(format(new Date(), "yyyy-MM-dd"));
      setDueAt("");
      setReminderDays("3,1,0");
      setIsRecurring(false);
      setFrequency("monthly");
    }
  }, [editExpense, open, group]);

  const members = group?.members || [];
  const memberNames = group?.member_names || {};
  const getName = (email) => memberNames[email] || email?.split("@")[0] || email;

  const handleCustomSplitChange = (email, value) => {
    setCustomSplits((prev) => ({ ...prev, [email]: parseFloat(value) || 0 }));
  };

  const handleSave = async () => {
    if (!description.trim()) { toast.error("Description is required"); return; }
    if (!amount || parseFloat(amount) <= 0) { toast.error("Enter a valid amount"); return; }
    if (!paidBy) { toast.error("Select who paid"); return; }

    let splits = {};
    const totalAmount = parseFloat(amount);

    if (splitType === "equal") {
      const perPerson = totalAmount / members.length;
      members.forEach((m) => (splits[m] = Math.round(perPerson * 100) / 100));
    } else {
      splits = { ...customSplits };
      const customTotal = Object.values(splits).reduce((sum, v) => sum + v, 0);
      if (Math.abs(customTotal - totalAmount) > 0.01) {
        toast.error(`Split total (₹${customTotal.toFixed(2)}) doesn't match expense (₹${totalAmount.toFixed(2)})`);
        return;
      }
    }

    setSaving(true);
    const data = {
      group_id: group.id,
      description: description.trim(),
      amount: totalAmount,
      paid_by: paidBy,
      split_type: splitType,
      splits,
      date,
      due_at: toIsoWithLocalOffset(dueAt),
      reminder_days: reminderDays.split(",").map((v) => Number(v.trim())).filter((v) => Number.isFinite(v) && v >= 0),
      is_recurring: recurringExpenses && isRecurring,
      currency: group.currency || "₹",
    };

    if (editExpense) {
      await api.entities.Expense.update(editExpense.id, data);
      toast.success("Expense updated");
    } else {
      await api.entities.Expense.create(data);
      if (recurringExpenses && isRecurring && dueAt) {
        await api.entities.RecurringTemplate.create({
          group_id: group.id,
          title: description.trim(),
          amount: totalAmount,
          currency: group.currency || "₹",
          split_type: splitType,
          splits,
          paid_by: paidBy,
          frequency,
          next_due_at: new Date(dueAt).toISOString(),
          reminder_days: data.reminder_days,
          active: true,
        });
      }
      toast.success("Expense added");
    }

    queryClient.invalidateQueries({ queryKey: ["expenses"] });
    setSaving(false);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editExpense ? "Edit Expense" : "Add Expense"}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 mt-2">
          <div>
            <Label>Description *</Label>
            <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g., Dinner at restaurant" className="mt-1.5" />
          </div>
          <div>
            <Label>Amount (₹) *</Label>
            <Input value={amount} onChange={(e) => setAmount(e.target.value)} type="number" min="0" step="0.01" placeholder="0.00" className="mt-1.5" />
          </div>
          <div>
            <Label>Paid by</Label>
            <Select value={paidBy} onValueChange={setPaidBy}>
              <SelectTrigger className="mt-1.5"><SelectValue /></SelectTrigger>
              <SelectContent>
                {members.map((m) => (
                  <SelectItem key={m} value={m}>{getName(m)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Date</Label>
            <Input value={date} onChange={(e) => setDate(e.target.value)} type="date" className="mt-1.5" />
          </div>
          <div>
            <Label>Due date & time</Label>
            <Input value={dueAt} onChange={(e) => setDueAt(e.target.value)} type="datetime-local" className="mt-1.5" />
          </div>
          <div>
            <Label>Reminder days (comma separated)</Label>
            <Input value={reminderDays} onChange={(e) => setReminderDays(e.target.value)} placeholder="3,1,0" className="mt-1.5" />
          </div>
          {recurringExpenses ? (
            <>
              <div>
                <Label>Recurring bill?</Label>
                <Select value={isRecurring ? "yes" : "no"} onValueChange={(v) => setIsRecurring(v === "yes")}>
                  <SelectTrigger className="mt-1.5"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="no">No</SelectItem>
                    <SelectItem value="yes">Yes</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {isRecurring ? (
                <div>
                  <Label>Frequency</Label>
                  <Select value={frequency} onValueChange={setFrequency}>
                    <SelectTrigger className="mt-1.5"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="monthly">Monthly</SelectItem>
                      <SelectItem value="weekly">Weekly</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              ) : null}
            </>
          ) : null}
          <div>
            <Label>Split Type</Label>
            <Tabs value={splitType} onValueChange={setSplitType} className="mt-1.5">
              <TabsList className="w-full">
                <TabsTrigger value="equal" className="flex-1">Equal</TabsTrigger>
                <TabsTrigger value="custom" className="flex-1">Custom</TabsTrigger>
              </TabsList>
              <TabsContent value="equal">
                <p className="text-sm text-muted-foreground mt-2">
                  Split equally among {members.length} members — ₹{amount ? (parseFloat(amount) / members.length).toFixed(2) : "0.00"} each
                </p>
              </TabsContent>
              <TabsContent value="custom">
                <div className="space-y-2 mt-2">
                  {members.map((m) => (
                    <div key={m} className="flex items-center gap-3">
                      <span className="text-sm flex-1 truncate">{getName(m)}</span>
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        value={customSplits[m] || ""}
                        onChange={(e) => handleCustomSplitChange(m, e.target.value)}
                        placeholder="0.00"
                        className="w-28"
                      />
                    </div>
                  ))}
                  <p className="text-xs text-muted-foreground">
                    Total: ₹{Object.values(customSplits).reduce((s, v) => s + v, 0).toFixed(2)} / ₹{amount || "0.00"}
                  </p>
                </div>
              </TabsContent>
            </Tabs>
          </div>
          <Button onClick={handleSave} disabled={saving} className="w-full rounded-xl">
            {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            {editExpense ? "Update Expense" : "Add Expense"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}