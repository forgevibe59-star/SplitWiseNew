import { ArrowRight } from "lucide-react";

export default function BalanceSummary({ debts, memberNames, currency = "₹" }) {
  const getName = (email) => memberNames[email] || email?.split("@")[0] || email;

  if (debts.length === 0) {
    return (
      <div className="text-center py-6 text-muted-foreground">
        <p className="text-sm">All settled up! 🎉</p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {debts.map((debt, idx) => (
        <div key={idx} className="flex items-center gap-3 px-4 py-3 rounded-xl bg-muted/50">
          <span className="text-sm font-medium text-foreground truncate">{getName(debt.from)}</span>
          <div className="flex items-center gap-2 shrink-0">
            <ArrowRight className="h-4 w-4 text-accent" />
            <span className="text-sm font-bold text-accent">{currency}{debt.amount.toFixed(2)}</span>
            <ArrowRight className="h-4 w-4 text-accent" />
          </div>
          <span className="text-sm font-medium text-foreground truncate">{getName(debt.to)}</span>
        </div>
      ))}
    </div>
  );
}