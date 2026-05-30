import { apiFetch, clearToken, setAuthTokens, getToken, getRefreshToken } from "@/api/client";

/** Drop-in style replacement for the old Base44 client used by pages and dialogs. */
export const api = {
  auth: {
    getToken,
    async me() {
      return apiFetch("/auth/me");
    },
    async updateMe(data) {
      return apiFetch("/auth/me", {
        method: "PATCH",
        body: JSON.stringify(data),
      });
    },
    logout() {
      const refresh = getRefreshToken();
      if (refresh) {
        apiFetch("/auth/logout", {
          method: "POST",
          body: JSON.stringify({ refresh_token: refresh }),
        }).catch(() => {});
      }
      clearToken();
    },
    logoutRedirect() {
      clearToken();
      window.location.href = "/login";
    },
    redirectToLogin() {
      window.location.href = "/login";
    },
    async login(email, password) {
      const data = await apiFetch("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      setAuthTokens(data);
      return data;
    },
    async register(email, password, full_name) {
      const data = await apiFetch("/auth/register", {
        method: "POST",
        body: JSON.stringify({ email, password, full_name }),
      });
      setAuthTokens(data);
      return data;
    },
    async google(id_token) {
      const data = await apiFetch("/auth/google", {
        method: "POST",
        body: JSON.stringify({ id_token }),
      });
      setAuthTokens(data);
      return data;
    },
  },
  public: {
    async getAppConfig({ platform = "web", app_version_code = 1 } = {}) {
      const params = new URLSearchParams({
        platform,
        app_version_code: String(app_version_code),
      });
      return apiFetch(`/public/app-config?${params}`);
    },
    async getMobileBootstrap({ platform = "android", app_version_code = 1 } = {}) {
      const params = new URLSearchParams({
        platform,
        app_version_code: String(app_version_code),
      });
      return apiFetch(`/public/mobile-bootstrap?${params}`);
    },
  },
  entities: {
    Group: {
      /** @param {{ members: string }} _query @param {string} [_sort] */
      async filter(_query, _sort) {
        return apiFetch("/groups");
      },
      async discover() {
        return apiFetch("/groups/discover");
      },
      async create(data) {
        return apiFetch("/groups", {
          method: "POST",
          body: JSON.stringify({
            name: data.name,
            description: data.description ?? "",
            category: data.category,
            members: data.members ?? [],
            member_names: data.member_names ?? {},
            currency: data.currency ?? "₹",
          }),
        });
      },
      async update(id, data) {
        return apiFetch(`/groups/${id}`, {
          method: "PATCH",
          body: JSON.stringify({
            name: data.name,
            description: data.description,
            category: data.category,
            members: data.members,
            member_names: data.member_names,
            currency: data.currency,
          }),
        });
      },
      async delete(id) {
        return apiFetch(`/groups/${id}`, { method: "DELETE" });
      },
      async preview(id) {
        return apiFetch(`/groups/${id}/preview`);
      },
      async requestAccess(id, message = "") {
        return apiFetch(`/groups/${id}/access-requests`, {
          method: "POST",
          body: JSON.stringify({ message }),
        });
      },
      async listAccessRequests(id) {
        return apiFetch(`/groups/${id}/access-requests`);
      },
      async approveAccessRequest(groupId, requestId) {
        return apiFetch(`/groups/${groupId}/access-requests/${requestId}/approve`, {
          method: "POST",
        });
      },
      async acceptInvite(groupId) {
        return apiFetch(`/groups/${groupId}/accept-invite`, {
          method: "POST",
        });
      },
    },
    Expense: {
      async list(_sort, limit = 500) {
        return apiFetch(`/expenses?limit=${encodeURIComponent(limit)}`);
      },
      async create(data) {
        return apiFetch("/expenses", {
          method: "POST",
          body: JSON.stringify({
            group_id: data.group_id,
            description: data.description,
            amount: data.amount,
            paid_by: data.paid_by,
            split_type: data.split_type,
            splits: data.splits ?? {},
            date: data.date,
            due_at: data.due_at ?? null,
            reminder_days: data.reminder_days ?? [3, 1, 0],
            is_recurring: data.is_recurring ?? false,
            currency: data.currency ?? "₹",
          }),
        });
      },
      async update(id, data) {
        return apiFetch(`/expenses/${id}`, {
          method: "PATCH",
          body: JSON.stringify({
            description: data.description,
            amount: data.amount,
            paid_by: data.paid_by,
            split_type: data.split_type,
            splits: data.splits,
            date: data.date,
            due_at: data.due_at,
            reminder_days: data.reminder_days,
            status: data.status,
            is_recurring: data.is_recurring,
            currency: data.currency,
          }),
        });
      },
      async delete(id) {
        return apiFetch(`/expenses/${id}`, { method: "DELETE" });
      },
    },
    Settlement: {
      async list(_sort, limit = 500) {
        return apiFetch(`/settlements?limit=${encodeURIComponent(limit)}`);
      },
      async create(data) {
        return apiFetch("/settlements", {
          method: "POST",
          body: JSON.stringify({
            group_id: data.group_id,
            paid_by: data.paid_by,
            paid_to: data.paid_to,
            amount: data.amount,
            payee_upi_id: data.payee_upi_id ?? null,
            currency: data.currency ?? "₹",
            note: data.note ?? "",
            paid_at: data.paid_at ?? null,
            due_at: data.due_at ?? null,
          }),
        });
      },
      async confirm(id, confirm = true) {
        return apiFetch(`/settlements/${id}/confirm`, {
          method: "POST",
          body: JSON.stringify({ confirm }),
        });
      },
      async markDone(id, amount) {
        return apiFetch(`/settlements/${id}/mark-done`, {
          method: "POST",
          body: JSON.stringify({ amount }),
        });
      },
      async scores() {
        return apiFetch("/settlements/scores");
      },
      async delete(id) {
        return apiFetch(`/settlements/${id}`, { method: "DELETE" });
      },
    },
    RecurringTemplate: {
      async list() {
        return apiFetch("/recurring-templates");
      },
      async create(data) {
        return apiFetch("/recurring-templates", {
          method: "POST",
          body: JSON.stringify(data),
        });
      },
      async update(id, data) {
        return apiFetch(`/recurring-templates/${id}`, {
          method: "PATCH",
          body: JSON.stringify(data),
        });
      },
      async delete(id) {
        return apiFetch(`/recurring-templates/${id}`, { method: "DELETE" });
      },
    },
    Notification: {
      async list(limit = 100) {
        return apiFetch(`/notifications?limit=${encodeURIComponent(limit)}`);
      },
      async markRead(id) {
        return apiFetch(`/notifications/${id}/read`, { method: "PATCH" });
      },
    },
  },
};
