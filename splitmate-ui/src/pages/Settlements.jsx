import { useQuery } from "@tanstack/react-query";
import { api } from "@/api/splitmateApi";
import { useEffect, useState } from "react";
import { HandCoins, ArrowRight } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { format } from "date-fns";
import { calculateGroupBalances } from "@/lib/balanceCalculator";
import BalanceSummary from "@/components/groups/BalanceSummary";
import { cn } from "@/lib/utils";

export default function Settlements() {
  const [currentUser, setCurrentUser] = useState(null);

  useEffect(() => {
    api.auth.me().then(setCurrentUser);
  }, []);

  const { data: groups = [] } = useQuery({
    queryKey: ["groups", currentUser?.email],
    queryFn: () => currentUser
      ? api.entities.Group.filter({ members: currentUser.email }, "-created_date")
      : [],
    enabled: !!currentUser,
  });

  const { data: expenses = [] } = useQuery({
    queryKey: ["expenses"],
    queryFn: () => api.entities.Expense.list("-created_date", 500),
  });

  const { data: settlements = [], isLoading } = useQuery({
    queryKey: ["settlements"],
    queryFn: () => api.entities.Settlement.list("-created_date", 200),
  });

  const allMemberNames = {};
  groups.forEach((g) => {
    if (g.member_names) Object.assign(allMemberNames, g.member_names);
  });
  const getName = (email) => allMemberNames[email] || email?.split("@")[0] || email;

  // Calculate overall debts per group
  const allDebts = [];
  groups.forEach((group) => {
    const groupExpenses = expenses.filter((e) => e.group_id === group.id);
    const groupSettlements = settlements.filter((s) => s.group_id === group.id);
    const { debts } = calculateGroupBalances(groupExpenses, groupSettlements, group.members || []);
    debts.forEach((d) => allDebts.push({ ...d, groupName: group.name, groupId: group.id }));
  });

  if (isLoading) {
    return (
      <div className="p-6 lg:p-10 space-y-6 max-w-5xl mx-auto">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-48 rounded-2xl" />
      </div>
    );
  }

  return (
    <div className="p-6 lg:p-10 space-y-8 max-w-5xl mx-auto">
      <div>
        <h1 className="text-2xl lg:text-3xl font-bold text-foreground tracking-tight">Settlements</h1>
        <p className="text-muted-foreground mt-1">Track who owes whom and settlement history</p>
      </div>

      {/* Outstanding Balances */}
      <div className="bg-card rounded-2xl border border-border">
        <div className="p-5 border-b border-border">
          <h2 className="font-semibold text-foreground">Outstanding Balances</h2>
        </div>
        <div className="p-5">
          {allDebts.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <HandCoins className="h-10 w-10 mx-auto mb-3 opacity-40" />
              <p className="text-sm">All settled up! 🎉</p>
            </div>
          ) : (
            <div className="space-y-3">
              {allDebts.map((debt, idx) => (
                <div key={idx} className="flex items-center gap-3 px-4 py-3 rounded-xl bg-muted/50">
                  <div className="flex-1 flex items-center gap-2 min-w-0">
                    <span className="text-sm font-medium text-foreground truncate">{getName(debt.from)}</span>
                    <ArrowRight className="h-4 w-4 text-accent shrink-0" />
                    <span className="text-sm font-medium text-foreground truncate">{getName(debt.to)}</span>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-sm font-bold text-accent">₹{debt.amount.toFixed(2)}</span>
                    <p className="text-xs text-muted-foreground">{debt.groupName}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Settlement History */}
      <div className="bg-card rounded-2xl border border-border">
        <div className="p-5 border-b border-border">
          <h2 className="font-semibold text-foreground">Settlement History</h2>
        </div>
        <div className="p-3">
          {settlements.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">No settlements recorded yet</p>
          ) : (
            <div className="space-y-1">
              {settlements.map((s) => {
                const group = groups.find((g) => g.id === s.group_id);
                return (
                  <div key={s.id} className="flex items-center gap-4 px-4 py-3 rounded-xl hover:bg-muted/50 transition-colors">
                    <div className="h-9 w-9 rounded-lg bg-emerald-100 flex items-center justify-center shrink-0">
                      <HandCoins className="h-4 w-4 text-emerald-600" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-foreground">
                        {getName(s.paid_by)} paid {getName(s.paid_to)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {group?.name || "Unknown"} • {s.created_date ? format(new Date(s.created_date), "MMM d, yyyy") : ""}
                      </p>
                    </div>
                    <span className="text-sm font-bold text-emerald-600">₹{s.amount?.toFixed(2)}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}