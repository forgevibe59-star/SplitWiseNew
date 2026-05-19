import { cn } from "@/lib/utils";

export default function StatCard({ title, value, icon: Icon, variant = "default" }) {
  const variants = {
    default: "bg-card border-border",
    accent: "bg-accent/10 border-accent/20",
    success: "bg-emerald-50 border-emerald-200",
    warning: "bg-amber-50 border-amber-200",
  };

  const iconVariants = {
    default: "bg-muted text-muted-foreground",
    accent: "bg-accent/20 text-accent",
    success: "bg-emerald-100 text-emerald-600",
    warning: "bg-amber-100 text-amber-600",
  };

  return (
    <div className={cn("rounded-2xl border p-5 transition-all hover:shadow-md", variants[variant])}>
      <div className="flex items-start justify-between">
        <div className="space-y-1">
          <p className="text-sm font-medium text-muted-foreground">{title}</p>
          <p className="text-2xl font-bold tracking-tight text-foreground">{value}</p>
        </div>
        <div className={cn("h-10 w-10 rounded-xl flex items-center justify-center", iconVariants[variant])}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </div>
  );
}