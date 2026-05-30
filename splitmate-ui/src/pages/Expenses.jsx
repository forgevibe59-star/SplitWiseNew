import { useQuery } from "@tanstack/react-query";
import { api } from "@/api/splitmateApi";
import { Link } from "react-router-dom";
import { Receipt, ArrowRight } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { format } from "date-fns";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useState, useEffect } from "react";

export default function Expenses() {
  const [filterGroupId, setFilterGroupId] = useState("all");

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

  const { data: expenses = [], isLoading } = useQuery({
    queryKey: ["expenses"],
    queryFn: () => api.entities.Expense.list("-created_date", 200),
  });

  const groupMap = {};
  const memberNamesMap = {};
  groups.forEach((g) => {
    groupMap[g.id] = g;
    if (g.member_names) Object.assign(memberNamesMap, g.member_names);
  });

  const getName = (email) => memberNamesMap[email] || email?.split("@")[0] || email;

  const filteredExpenses = filterGroupId === "all"
    ? expenses
    : expenses.filter((e) => e.group_id === filterGroupId);

  if (isLoading) {
    return (
      <div className="p-6 lg:p-10 space-y-6 max-w-5xl mx-auto">
        <Skeleton className="h-8 w-48" />
        <div className="space-y-3">
          {[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-20 rounded-2xl" />)}
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 lg:p-10 space-y-8 max-w-5xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl lg:text-3xl font-bold text-foreground tracking-tight">All Expenses</h1>
          <p className="text-muted-foreground mt-1">Track all your expenses across groups</p>
        </div>
        <Select value={filterGroupId} onValueChange={setFilterGroupId}>
          <SelectTrigger className="w-48">
            <SelectValue placeholder="All Groups" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Groups</SelectItem>
            {groups.map((g) => (
              <SelectItem key={g.id} value={g.id}>{g.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {filteredExpenses.length === 0 ? (
        <div className="text-center py-20">
          <div className="h-16 w-16 rounded-2xl bg-muted flex items-center justify-center mx-auto mb-4">
            <Receipt className="h-8 w-8 text-muted-foreground" />
          </div>
          <h3 className="font-semibold text-foreground mb-1">No expenses found</h3>
          <p className="text-sm text-muted-foreground">Add expenses through your groups</p>
        </div>
      ) : (
        <div className="space-y-2">
          {filteredExpenses.map((expense) => {
            const group = groupMap[expense.group_id];
            return (
              <Link
                key={expense.id}
                to={`/groups/${expense.group_id}`}
                className="flex items-center gap-4 bg-card rounded-xl border border-border p-4 hover:shadow-sm transition-all group"
              >
                <div className="h-10 w-10 rounded-xl bg-accent/10 flex items-center justify-center shrink-0">
                  <Receipt className="h-5 w-5 text-accent" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-foreground">{expense.description}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {group?.name || "Unknown group"} • Paid by {getName(expense.paid_by)}
                    {expense.date && ` • ${format(new Date(expense.date), "MMM d")}`}
                    {expense.due_at && ` • Due ${format(new Date(expense.due_at), "MMM d, HH:mm")}`}
                    {expense.status && ` • ${expense.status}`}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-lg font-bold text-foreground">₹{expense.amount?.toFixed(2)}</span>
                  <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors" />
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}