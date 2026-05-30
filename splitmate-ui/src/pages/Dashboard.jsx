import { useQuery } from "@tanstack/react-query";
import { api } from "@/api/splitmateApi";
import { Link } from "react-router-dom";
import { Wallet, TrendingUp, TrendingDown, Users, Plus, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import StatCard from "@/components/dashboard/StatCard";
import RecentActivity from "@/components/dashboard/RecentActivity";
import { calculateGroupBalances } from "@/lib/balanceCalculator";
import { Skeleton } from "@/components/ui/skeleton";
import SystemAnnouncementBanner from "@/components/SystemAnnouncementBanner";
import { useEffect, useState } from "react";

export default function Dashboard() {
  const [currentUser, setCurrentUser] = useState(null);

  useEffect(() => {
    api.auth.me().then(setCurrentUser);
  }, []);

  const { data: groups = [], isLoading: loadingGroups } = useQuery({
    queryKey: ["groups", currentUser?.email],
    queryFn: () => currentUser
      ? api.entities.Group.filter({ members: currentUser.email }, "-created_date")
      : [],
    enabled: !!currentUser,
  });

  const { data: expenses = [], isLoading: loadingExpenses } = useQuery({
    queryKey: ["expenses"],
    queryFn: () => api.entities.Expense.list("-created_date", 100),
  });

  const { data: settlements = [] } = useQuery({
    queryKey: ["settlements"],
    queryFn: () => api.entities.Settlement.list("-created_date", 100),
  });

  const isLoading = loadingGroups || loadingExpenses;

  // Calculate totals
  const totalExpenses = expenses.reduce((sum, e) => sum + (e.amount || 0), 0);

  let totalOwed = 0;
  let totalToReceive = 0;

  if (currentUser && groups.length > 0) {
    groups.forEach((group) => {
      const groupExpenses = expenses.filter((e) => e.group_id === group.id);
      const groupSettlements = settlements.filter((s) => s.group_id === group.id);
      const { balances } = calculateGroupBalances(groupExpenses, groupSettlements, group.members || []);
      const myBalance = balances[currentUser.email] || 0;
      if (myBalance > 0) totalToReceive += myBalance;
      if (myBalance < 0) totalOwed += Math.abs(myBalance);
    });
  }

  // Build member names map
  const allMemberNames = {};
  groups.forEach((g) => {
    if (g.member_names) Object.assign(allMemberNames, g.member_names);
  });

  return (
    <div className="p-6 lg:p-10 space-y-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl lg:text-3xl font-bold text-foreground tracking-tight">
            Welcome back{currentUser?.full_name ? `, ${currentUser.full_name.split(" ")[0]}` : ""}
          </h1>
          <p className="text-muted-foreground mt-1">Here's your expense overview</p>
        </div>
        <Link to="/groups">
          <Button className="gap-2 rounded-xl">
            <Plus className="h-4 w-4" /> New Group
          </Button>
        </Link>
      </div>

      <SystemAnnouncementBanner />

      {isLoading ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-28 rounded-2xl" />
            ))}
          </div>
          <Skeleton className="h-64 rounded-2xl" />
        </>
      ) : (
        <>
      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="Total Expenses" value={`₹${totalExpenses.toFixed(2)}`} icon={Wallet} variant="default" />
        <StatCard title="You Owe" value={`₹${totalOwed.toFixed(2)}`} icon={TrendingDown} variant="warning" />
        <StatCard title="You're Owed" value={`₹${totalToReceive.toFixed(2)}`} icon={TrendingUp} variant="success" />
        <StatCard title="Active Groups" value={groups.length} icon={Users} variant="accent" />
      </div>

      {/* Recent Activity & Groups */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-card rounded-2xl border border-border">
          <div className="flex items-center justify-between p-5 border-b border-border">
            <h2 className="font-semibold text-foreground">Recent Activity</h2>
            <Link to="/expenses" className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1">
              View all <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
          <div className="p-2">
            <RecentActivity expenses={expenses.slice(0, 6)} settlements={settlements.slice(0, 4)} memberNames={allMemberNames} />
          </div>
        </div>

        <div className="bg-card rounded-2xl border border-border">
          <div className="flex items-center justify-between p-5 border-b border-border">
            <h2 className="font-semibold text-foreground">Your Groups</h2>
            <Link to="/groups" className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1">
              All <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
          <div className="p-3 space-y-1">
            {groups.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-8">No groups yet</p>
            ) : (
              groups.slice(0, 5).map((group) => (
                <Link
                  key={group.id}
                  to={`/groups/${group.id}`}
                  className="flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-muted/50 transition-colors"
                >
                  <div className="h-9 w-9 rounded-lg bg-primary/10 flex items-center justify-center text-sm font-bold text-primary">
                    {group.name?.[0]?.toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">{group.name}</p>
                    <p className="text-xs text-muted-foreground">{group.members?.length || 0} members</p>
                  </div>
                </Link>
              ))
            )}
          </div>
        </div>
      </div>
        </>
      )}
    </div>
  );
}