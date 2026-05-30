import { useState, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api/splitmateApi";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Plus, Pencil, Trash2, HandCoins, Receipt, Users, MessageCircle } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { format } from "date-fns";
import { calculateGroupBalances } from "@/lib/balanceCalculator";
import { useFeatureFlags } from "@/lib/useFeatureFlags";
import BalanceSummary from "@/components/groups/BalanceSummary";
import AddExpenseDialog from "@/components/expenses/AddExpenseDialog";
import SettleUpDialog from "@/components/groups/SettleUpDialog";
import CreateGroupDialog from "@/components/groups/CreateGroupDialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export default function GroupDetail() {
  const urlParams = new URLSearchParams(window.location.search);
  const groupId = window.location.pathname.split("/groups/")[1];
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { paymentScoring } = useFeatureFlags();

  const [showAddExpense, setShowAddExpense] = useState(false);
  const [editExpense, setEditExpense] = useState(null);
  const [showSettle, setShowSettle] = useState(false);
  const [showEditGroup, setShowEditGroup] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [accessMessage, setAccessMessage] = useState("");
  const [requestName, setRequestName] = useState("");
  const [requestPhone, setRequestPhone] = useState("");

  useEffect(() => {
    api.auth.me().then(setCurrentUser);
  }, []);

  const { data: groups = [], isLoading: loadingGroup } = useQuery({
    queryKey: ["groups", currentUser?.email],
    queryFn: () => currentUser
      ? api.entities.Group.filter({ members: currentUser.email })
      : [],
    enabled: !!currentUser,
  });

  const group = groups.find((g) => g.id === groupId);
  const canEditGroupData = currentUser?.email === group?.created_by;
  const { data: previewGroup } = useQuery({
    queryKey: ["group-preview", groupId],
    queryFn: () => api.entities.Group.preview(groupId),
    enabled: !!currentUser && !group,
  });
  const { data: accessRequests = [] } = useQuery({
    queryKey: ["group-access-requests", groupId],
    queryFn: () => api.entities.Group.listAccessRequests(groupId),
    enabled: !!group && !!currentUser && currentUser.email === group.created_by,
  });
  const pendingAccessRequests = accessRequests.filter((r) => r.status === "pending");

  const { data: allExpenses = [], isLoading: loadingExpenses } = useQuery({
    queryKey: ["expenses"],
    queryFn: () => api.entities.Expense.list("-created_date", 500),
  });

  const { data: allSettlements = [] } = useQuery({
    queryKey: ["settlements"],
    queryFn: () => api.entities.Settlement.list("-created_date", 500),
  });
  const { data: payerScores = [] } = useQuery({
    queryKey: ["payer-scores"],
    queryFn: () => api.entities.Settlement.scores(),
    enabled: paymentScoring,
  });

  const expenses = allExpenses.filter((e) => e.group_id === groupId);
  const settlements = allSettlements.filter((s) => s.group_id === groupId);

  const members = group?.members || [];
  const memberNames = group?.member_names || {};
  const getName = (email) => memberNames[email] || email?.split("@")[0] || email;
  const scoreByEmail = Object.fromEntries(payerScores.map((r) => [r.user_email, r.score]));

  const { balances, debts } = group
    ? calculateGroupBalances(expenses, settlements, members)
    : { balances: {}, debts: [] };

  const totalGroupExpenses = expenses.reduce((s, e) => s + (e.amount || 0), 0);

  const handleDeleteExpense = async (expenseId) => {
    await api.entities.Expense.delete(expenseId);
    queryClient.invalidateQueries({ queryKey: ["expenses"] });
    toast.success("Expense deleted");
  };

  const handleDeleteGroup = async () => {
    // Delete all associated expenses and settlements
    for (const e of expenses) await api.entities.Expense.delete(e.id);
    for (const s of settlements) await api.entities.Settlement.delete(s.id);
    await api.entities.Group.delete(groupId);
    queryClient.invalidateQueries({ queryKey: ["groups"] });
    toast.success("Group deleted");
    navigate("/groups");
  };

  const handleRequestAccess = async () => {
    const msg = `Name: ${requestName || "-"}, Number: ${requestPhone || "-"}, Message: ${accessMessage || "-"}`;
    await api.entities.Group.requestAccess(groupId, msg);
    toast.success("Access request sent to admin");
  };

  const handleApproveRequest = async (requestId) => {
    await api.entities.Group.approveAccessRequest(groupId, requestId);
    queryClient.invalidateQueries({ queryKey: ["group-access-requests", groupId] });
    queryClient.invalidateQueries({ queryKey: ["groups"] });
    toast.success("Access granted");
  };

  const handleConfirmSettlement = async (settlementId, confirm) => {
    await api.entities.Settlement.confirm(settlementId, confirm);
    queryClient.invalidateQueries({ queryKey: ["settlements"] });
    queryClient.invalidateQueries({ queryKey: ["expenses"] });
    queryClient.invalidateQueries({ queryKey: ["notifications"] });
    toast.success(confirm ? "Payment confirmed" : "Payment rejected");
  };

  if (loadingGroup || loadingExpenses) {
    return (
      <div className="p-6 lg:p-10 space-y-6 max-w-5xl mx-auto">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-48 rounded-2xl" />
      </div>
    );
  }

  if (!group && previewGroup) {
    const link = `${window.location.origin}/groups/${groupId}`;
    const whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(`Join my SplitMate group: ${link}`)}`;
    return (
      <div className="p-6 lg:p-10 space-y-4 max-w-5xl mx-auto">
        <h1 className="text-2xl font-bold">{previewGroup.name}</h1>
        <p className="text-muted-foreground">{previewGroup.description || "You are not a member of this group yet."}</p>
        {!previewGroup.is_member && (
          <div className="bg-card rounded-xl border border-border p-4 space-y-3">
            <p className="text-sm">Send request to admin: {previewGroup.admin_email}</p>
            <input
              value={requestName}
              onChange={(e) => setRequestName(e.target.value)}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              placeholder="Your name"
            />
            <input
              value={requestPhone}
              onChange={(e) => setRequestPhone(e.target.value)}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              placeholder="Your phone number"
            />
            <input
              value={accessMessage}
              onChange={(e) => setAccessMessage(e.target.value)}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              placeholder="Optional message"
            />
            <Button onClick={handleRequestAccess}>Send Request</Button>
          </div>
        )}
        <Button variant="outline" asChild>
          <a href={whatsappShareUrl} target="_blank" rel="noreferrer">
            <MessageCircle className="h-4 w-4 mr-2" /> Share Group Link on WhatsApp
          </a>
        </Button>
      </div>
    );
  }

  if (!group) {
    return (
      <div className="p-6 lg:p-10 text-center max-w-5xl mx-auto">
        <p className="text-muted-foreground">Group not found</p>
        <Link to="/groups"><Button variant="link">Back to Groups</Button></Link>
      </div>
    );
  }

  return (
    <div className="p-6 lg:p-10 space-y-8 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-4">
          <Link to="/groups">
            <Button variant="ghost" size="icon" className="rounded-xl">
              <ArrowLeft className="h-5 w-5" />
            </Button>
          </Link>
          <div>
            <h1 className="text-2xl lg:text-3xl font-bold text-foreground tracking-tight">{group.name}</h1>
            <p className="text-muted-foreground mt-0.5">{members.length} members • ₹{totalGroupExpenses.toFixed(2)} total</p>
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" asChild>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(`Join my SplitMate group: ${window.location.origin}/groups/${groupId}`)}`}
              target="_blank"
              rel="noreferrer"
            >
              <MessageCircle className="h-4 w-4 mr-2" /> Share
            </a>
          </Button>
          {canEditGroupData && (
            <Button variant="outline" size="icon" className="rounded-xl" onClick={() => setShowEditGroup(true)}>
              <Pencil className="h-4 w-4" />
            </Button>
          )}
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="outline" size="icon" className="rounded-xl text-destructive hover:text-destructive" disabled={!canEditGroupData}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete group?</AlertDialogTitle>
                <AlertDialogDescription>This will delete the group and all its expenses and settlements.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={handleDeleteGroup} className="bg-destructive text-destructive-foreground">Delete</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>

      {/* Actions */}
      {canEditGroupData && (
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex gap-3">
            <Button onClick={() => { setEditExpense(null); setShowAddExpense(true); }} className="gap-2 rounded-xl">
              <Plus className="h-4 w-4" /> Add Expense
            </Button>
            <Button variant="outline" onClick={() => setShowSettle(true)} className="gap-2 rounded-xl">
              <HandCoins className="h-4 w-4" /> Settle Up
            </Button>
          </div>

          {currentUser?.email === group?.created_by && pendingAccessRequests.length > 0 && (
            <div className="bg-card rounded-2xl border border-border p-4 w-full lg:max-w-md">
              <h3 className="font-semibold mb-3">Pending Access Requests</h3>
              <div className="space-y-2">
                {pendingAccessRequests.map((r) => (
                  <div key={r.id} className="flex items-center justify-between border border-border rounded-lg p-3">
                    <div>
                      <p className="text-sm font-medium">{r.requester_email}</p>
                      {r.message && <p className="text-xs text-muted-foreground">{r.message}</p>}
                    </div>
                    <Button size="sm" onClick={() => handleApproveRequest(r.id)}>Give Access</Button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Expenses List */}
        <div className="lg:col-span-2 space-y-4">
          <h2 className="font-semibold text-foreground flex items-center gap-2">
            <Receipt className="h-4 w-4" /> Expenses ({expenses.length})
          </h2>
          {expenses.length === 0 ? (
            <div className="bg-card rounded-2xl border border-border p-10 text-center">
              <Receipt className="h-10 w-10 text-muted-foreground mx-auto mb-3 opacity-40" />
              <p className="text-sm text-muted-foreground">No expenses yet</p>
            </div>
          ) : (
            <div className="space-y-2">
              {expenses.map((expense) => (
                <div key={expense.id} className="bg-card rounded-xl border border-border p-4 hover:shadow-sm transition-all">
                  <div className="flex items-start justify-between">
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-foreground">{expense.description}</p>
                      <p className="text-xs text-muted-foreground mt-1">
                        Paid by <span className="font-medium">{getName(expense.paid_by)}</span>
                        {expense.date && ` • ${format(new Date(expense.date), "MMM d, yyyy")}`}
                        {` • ${expense.split_type === "equal" ? "Equal split" : "Custom split"}`}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 ml-3">
                      <span className="text-lg font-bold text-foreground">₹{expense.amount?.toFixed(2)}</span>
                      {canEditGroupData && (
                        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => { setEditExpense(expense); setShowAddExpense(true); }}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" disabled={!canEditGroupData}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Delete expense?</AlertDialogTitle>
                            <AlertDialogDescription>This action cannot be undone.</AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction onClick={() => handleDeleteExpense(expense.id)} className="bg-destructive text-destructive-foreground">Delete</AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Settlements */}
          {settlements.length > 0 && (
            <>
              <h2 className="font-semibold text-foreground flex items-center gap-2 mt-6">
                <HandCoins className="h-4 w-4" /> Settlements ({settlements.length})
              </h2>
              <div className="space-y-2">
                {settlements.map((s) => (
                  <div key={s.id} className="bg-emerald-50 rounded-xl border border-emerald-200 p-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-medium text-foreground">
                          {getName(s.paid_by)} paid {getName(s.paid_to)}
                        </p>
                        {s.note && <p className="text-xs text-muted-foreground mt-0.5">{s.note}</p>}
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {s.created_date ? format(new Date(s.created_date), "MMM d, yyyy") : ""}
                          {` • ${s.confirmation_state || "confirmed"}`}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-lg font-bold text-emerald-600">₹{s.amount?.toFixed(2)}</span>
                        {s.confirmation_state === "payment_done" && currentUser?.email === s.paid_to && (
                          <>
                            <Button size="sm" onClick={() => handleConfirmSettlement(s.id, true)}>Confirm</Button>
                            <Button size="sm" variant="outline" onClick={() => handleConfirmSettlement(s.id, false)}>Reject</Button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Sidebar */}
        <div className="space-y-6">
          {/* Balances */}
          <div className="bg-card rounded-2xl border border-border">
            <div className="p-4 border-b border-border">
              <h3 className="font-semibold text-foreground">Balances</h3>
            </div>
            <div className="p-4 space-y-2">
              {members.map((m) => {
                const bal = balances[m] || 0;
                return (
                  <div key={m} className="flex items-center justify-between">
                    <span className="text-sm truncate mr-2">{getName(m)}</span>
                    <span className={cn(
                      "text-sm font-semibold whitespace-nowrap",
                      bal > 0.01 ? "text-emerald-600" : bal < -0.01 ? "text-destructive" : "text-muted-foreground"
                    )}>
                      {bal > 0.01 ? "+" : ""}{bal.toFixed(2)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Who Owes Whom */}
          <div className="bg-card rounded-2xl border border-border">
            <div className="p-4 border-b border-border">
              <h3 className="font-semibold text-foreground">Who Owes Whom</h3>
            </div>
            <div className="p-4">
              <BalanceSummary debts={debts} memberNames={memberNames} currency={group.currency || "₹"} />
            </div>
          </div>

          {/* Members */}
          <div className="bg-card rounded-2xl border border-border">
            <div className="p-4 border-b border-border">
              <h3 className="font-semibold text-foreground flex items-center gap-2">
                <Users className="h-4 w-4" /> Members
              </h3>
            </div>
            <div className="p-3 space-y-1">
              {members.map((m) => (
                <div key={m} className="flex items-center gap-3 px-3 py-2 rounded-lg">
                  <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center text-xs font-bold text-primary">
                    {getName(m)[0]?.toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{getName(m)}</p>
                    <p className="text-xs text-muted-foreground truncate">{m}</p>
                    {paymentScoring ? (
                      <p className="text-xs text-muted-foreground">Score: {scoreByEmail[m] ?? 0}</p>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <AddExpenseDialog open={showAddExpense} onOpenChange={setShowAddExpense} group={group} editExpense={editExpense} />
      <SettleUpDialog open={showSettle} onOpenChange={setShowSettle} group={group} debts={debts} />
      <CreateGroupDialog open={showEditGroup} onOpenChange={setShowEditGroup} editGroup={group} />
    </div>
  );
}