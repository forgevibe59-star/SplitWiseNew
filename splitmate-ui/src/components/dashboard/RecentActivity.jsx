import { format } from "date-fns";
import { Receipt, HandCoins } from "lucide-react";
import { cn } from "@/lib/utils";

export default function RecentActivity({ expenses, settlements, memberNames }) {
  const getName = (email) => memberNames[email] || email?.split("@")[0] || "Unknown";

  const items = [
    ...expenses.map((e) => ({
      id: e.id,
      type: "expense",
      description: e.description,
      amount: e.amount,
      currency: e.currency || "₹",
      by: getName(e.paid_by),
      date: e.created_date,
    })),
    ...settlements.map((s) => ({
      id: s.id,
      type: "settlement",
      description: `${getName(s.paid_by)} paid ${getName(s.paid_to)}`,
      amount: s.amount,
      currency: s.currency || "₹",
      by: getName(s.paid_by),
      date: s.created_date,
    })),
  ]
    .sort((a, b) => new Date(b.date) - new Date(a.date))
    .slice(0, 8);

  if (items.length === 0) {
    return (
      <div className="text-center py-12 text-muted-foreground">
        <Receipt className="h-10 w-10 mx-auto mb-3 opacity-40" />
        <p className="text-sm">No recent activity</p>
      </div>
    );
  }

  return (
    <div className="space-y-1">
      {items.map((item) => (
        <div key={item.id} className="flex items-center gap-4 px-4 py-3 rounded-xl hover:bg-muted/50 transition-colors">
          <div className={cn(
            "h-9 w-9 rounded-lg flex items-center justify-center shrink-0",
            item.type === "expense" ? "bg-accent/10 text-accent" : "bg-emerald-100 text-emerald-600"
          )}>
            {item.type === "expense" ? <Receipt className="h-4 w-4" /> : <HandCoins className="h-4 w-4" />}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-foreground truncate">{item.description}</p>
            <p className="text-xs text-muted-foreground">{item.by} • {item.date ? format(new Date(item.date), "MMM d") : ""}</p>
          </div>
          <span className={cn(
            "text-sm font-semibold whitespace-nowrap",
            item.type === "expense" ? "text-foreground" : "text-emerald-600"
          )}>
            {item.currency}{item.amount?.toFixed(2)}
          </span>
        </div>
      ))}
    </div>
  );
}