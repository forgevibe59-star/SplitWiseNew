import { Outlet, Link, useLocation } from "react-router-dom";
import { LayoutDashboard, Users, Receipt, HandCoins, Menu, X, LogOut, Bell, CreditCard } from "lucide-react";
import { useState } from "react";
import { useAuth } from "@/lib/AuthContext";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api/splitmateApi";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

const navItems = [
  { path: "/", label: "Dashboard", icon: LayoutDashboard },
  { path: "/groups", label: "Groups", icon: Users },
  { path: "/expenses", label: "Expenses", icon: Receipt },
  { path: "/settlements", label: "Settlements", icon: HandCoins },
  { path: "/payments", label: "Payments", icon: CreditCard },
];

export default function AppLayout() {
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const { logout } = useAuth();
  const queryClient = useQueryClient();
  const { data: notifications = [] } = useQuery({
    queryKey: ["notifications"],
    queryFn: () => api.entities.Notification.list(20),
  });
  const unreadNotifications = notifications.filter((n) => !n.read_at);
  const unreadCount = unreadNotifications.length;

  const markReadMutation = useMutation({
    mutationFn: (id) => api.entities.Notification.markRead(id),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: ["notifications"] });
      const previous = queryClient.getQueryData(["notifications"]);
      const readAt = new Date().toISOString();
      queryClient.setQueryData(["notifications"], (old = []) =>
        old.map((n) => (n.id === id ? { ...n, read_at: readAt } : n))
      );
      return { previous };
    },
    onError: (_err, _id, context) => {
      if (context?.previous) {
        queryClient.setQueryData(["notifications"], context.previous);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });

  const handleLogout = () => {
    logout();
  };

  const handleMarkRead = (id) => {
    markReadMutation.mutate(id);
  };

  const handleAcceptInvite = async (groupId, notificationId) => {
    await api.entities.Group.acceptInvite(groupId);
    if (notificationId) {
      await api.entities.Notification.markRead(notificationId);
    }
    queryClient.invalidateQueries({ queryKey: ["groups"] });
    queryClient.invalidateQueries({ queryKey: ["notifications"] });
  };

  const formatNotificationTime = (value) => {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  };

  return (
    <div className="min-h-screen bg-background flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex flex-col w-64 border-r border-border bg-card fixed h-full z-30">
        <div className="p-6 border-b border-border">
          <Link to="/" className="flex items-center gap-3">
            <img src="https://media.base44.com/images/public/69fae8285d7b354e78a859ab/5dc84bbf0_ChatGPTImageMay6202611_57_11AM.png" alt="SplitMate" className="h-10 w-10 rounded-xl object-cover" />
            <div>
              <h1 className="text-lg font-bold text-foreground tracking-tight">SplitMate</h1>
              <p className="text-xs text-muted-foreground">Expense Splitter</p>
            </div>
          </Link>
        </div>
        <nav className="flex-1 p-4 space-y-1">
          {navItems.map((item) => {
            const isActive = location.pathname === item.path || 
              (item.path !== "/" && location.pathname.startsWith(item.path));
            return (
              <Link
                key={item.path}
                to={item.path}
                className={cn(
                  "flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-all duration-200",
                  isActive
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                <item.icon className="h-4.5 w-4.5" />
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="p-4 border-t border-border">
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="ghost" className="w-full justify-start gap-3 text-muted-foreground hover:text-foreground">
                <Bell className="h-4 w-4 shrink-0" />
                <span className="truncate">
                  Notifications{unreadCount > 0 ? ` (${unreadCount})` : ""}
                </span>
              </Button>
            </PopoverTrigger>
            <PopoverContent
              side="right"
              align="end"
              sideOffset={12}
              className="w-[min(22rem,calc(100vw-2rem))] p-0"
            >
              <div className="border-b border-border px-4 py-3">
                <p className="text-sm font-semibold text-foreground">Notifications</p>
                <p className="text-xs text-muted-foreground">
                  {unreadCount > 0
                    ? `${unreadCount} unread — tap to dismiss`
                    : "You're all caught up"}
                </p>
              </div>
              <div className="max-h-[min(24rem,60vh)] overflow-y-auto">
                {unreadNotifications.length === 0 ? (
                  <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                    No new notifications
                  </p>
                ) : (
                  <ul className="divide-y divide-border">
                    {unreadNotifications.map((item) => (
                      <li key={item.id}>
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => handleMarkRead(item.id)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              handleMarkRead(item.id);
                            }
                          }}
                          className="w-full cursor-pointer px-4 py-3 text-left transition-colors hover:bg-muted/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                        >
                          <div className="flex gap-3">
                            <span
                              className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary"
                              aria-hidden
                            />
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-start justify-between gap-2">
                                <p className="text-sm font-medium leading-snug text-foreground">
                                  {item.title}
                                </p>
                                {item.created_date && (
                                  <span className="shrink-0 text-[10px] text-muted-foreground">
                                    {formatNotificationTime(item.created_date)}
                                  </span>
                                )}
                              </div>
                              {item.body && (
                                <p className="text-xs leading-relaxed text-muted-foreground">
                                  {item.body}
                                </p>
                              )}
                              {item.type === "group_invite" && item.group_id && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="mt-2 h-8"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleAcceptInvite(item.group_id, item.id);
                                  }}
                                >
                                  Accept invite
                                </Button>
                              )}
                            </div>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </PopoverContent>
          </Popover>
          <Button
            variant="ghost"
            onClick={handleLogout}
            className="w-full justify-start gap-3 text-muted-foreground hover:text-foreground"
          >
            <LogOut className="h-4 w-4" />
            Logout
          </Button>
        </div>
      </aside>

      {/* Mobile Header */}
      <div className="lg:hidden fixed top-0 left-0 right-0 z-40 bg-card/95 backdrop-blur-md border-b border-border">
        <div className="flex items-center justify-between px-4 py-3">
          <Link to="/" className="flex items-center gap-2">
            <img src="https://media.base44.com/images/public/69fae8285d7b354e78a859ab/5dc84bbf0_ChatGPTImageMay6202611_57_11AM.png" alt="SplitMate" className="h-8 w-8 rounded-lg object-cover" />
            <span className="font-bold text-foreground">SplitMate</span>
          </Link>
          <Button variant="ghost" size="icon" onClick={() => setMobileOpen(!mobileOpen)}>
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </Button>
        </div>
        {mobileOpen && (
          <nav className="px-4 pb-4 space-y-1 bg-card border-b border-border">
            {navItems.map((item) => {
              const isActive = location.pathname === item.path || 
                (item.path !== "/" && location.pathname.startsWith(item.path));
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    "flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-all",
                    isActive
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-muted"
                  )}
                >
                  <item.icon className="h-4 w-4" />
                  {item.label}
                </Link>
              );
            })}
            <Button
              variant="ghost"
              onClick={handleLogout}
              className="w-full justify-start gap-3 text-muted-foreground mt-2"
            >
              <LogOut className="h-4 w-4" />
              Logout
            </Button>
          </nav>
        )}
      </div>

      {/* Main Content */}
      <main className="flex-1 lg:ml-64">
        <div className="pt-16 lg:pt-0 min-h-screen">
          <Outlet />
        </div>
      </main>
    </div>
  );
}