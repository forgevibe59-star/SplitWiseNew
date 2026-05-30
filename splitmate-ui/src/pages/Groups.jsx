import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/api/splitmateApi";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Plus, Users, ChevronRight } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import CreateGroupDialog from "@/components/groups/CreateGroupDialog";
import { useFeatureFlags } from "@/lib/useFeatureFlags";
import { format } from "date-fns";

const categoryEmoji = {
  trip: "🧳", friends: "👫", roommates: "🏠", family: "👨‍👩‍👧", work: "💼", other: "📁",
};

export default function Groups() {
  const [showCreate, setShowCreate] = useState(false);
  const { groupDiscovery } = useFeatureFlags();

  const [currentUser, setCurrentUser] = useState(null);

  useEffect(() => {
    api.auth.me().then(setCurrentUser);
  }, []);

  const { data: groups = [], isLoading } = useQuery({
    queryKey: ["groups", currentUser?.email, groupDiscovery],
    queryFn: () => {
      if (!currentUser) return [];
      if (groupDiscovery) return api.entities.Group.discover();
      return api.entities.Group.filter({ members: currentUser.email });
    },
    enabled: !!currentUser,
  });

  if (isLoading) {
    return (
      <div className="p-6 lg:p-10 space-y-6 max-w-5xl mx-auto">
        <Skeleton className="h-8 w-48" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-32 rounded-2xl" />)}
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 lg:p-10 space-y-8 max-w-5xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl lg:text-3xl font-bold text-foreground tracking-tight">Groups</h1>
          <p className="text-muted-foreground mt-1">Manage your expense groups</p>
        </div>
        <Button onClick={() => setShowCreate(true)} className="gap-2 rounded-xl">
          <Plus className="h-4 w-4" /> Create Group
        </Button>
      </div>

      {groups.length === 0 ? (
        <div className="text-center py-20">
          <div className="h-16 w-16 rounded-2xl bg-muted flex items-center justify-center mx-auto mb-4">
            <Users className="h-8 w-8 text-muted-foreground" />
          </div>
          <h3 className="font-semibold text-foreground mb-1">No groups yet</h3>
          <p className="text-sm text-muted-foreground mb-4">Create your first group to start splitting expenses</p>
          <Button onClick={() => setShowCreate(true)} className="gap-2 rounded-xl">
            <Plus className="h-4 w-4" /> Create Group
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {groups.map((group) => (
            <Link
              key={group.id}
              to={`/groups/${group.id}`}
              className="group bg-card rounded-2xl border border-border p-5 hover:shadow-lg hover:border-primary/20 transition-all duration-300"
            >
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className="h-12 w-12 rounded-xl bg-primary/10 flex items-center justify-center text-xl">
                    {categoryEmoji[group.category] || "📁"}
                  </div>
                  <div>
                    <h3 className="font-semibold text-foreground group-hover:text-primary transition-colors">{group.name}</h3>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {group.members?.length || 0} members • {group.created_date ? format(new Date(group.created_date), "MMM d, yyyy") : ""}
                    </p>
                  </div>
                </div>
                <ChevronRight className="h-5 w-5 text-muted-foreground group-hover:text-primary transition-colors" />
              </div>
              {group.description && (
                <p className="text-sm text-muted-foreground mt-3 line-clamp-1">{group.description}</p>
              )}
            </Link>
          ))}
        </div>
      )}

      <CreateGroupDialog open={showCreate} onOpenChange={setShowCreate} />
    </div>
  );
}