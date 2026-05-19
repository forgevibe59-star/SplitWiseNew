import { apiFetch, clearToken, setToken, getToken } from "@/api/client";

/** Drop-in style replacement for the old Base44 client used by pages and dialogs. */
export const api = {
  auth: {
    getToken,
    async me() {
      return apiFetch("/auth/me");
    },
    logout() {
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
      setToken(data.access_token);
      return data;
    },
    async register(email, password, full_name) {
      const data = await apiFetch("/auth/register", {
        method: "POST",
        body: JSON.stringify({ email, password, full_name }),
      });
      setToken(data.access_token);
      return data;
    },
  },
  entities: {
    Group: {
      /** @param {{ members: string }} _query @param {string} [_sort] */
      async filter(_query, _sort) {
        return apiFetch("/groups");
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
            currency: data.currency ?? "₹",
            note: data.note ?? "",
          }),
        });
      },
      async delete(id) {
        return apiFetch(`/settlements/${id}`, { method: "DELETE" });
      },
    },
  },
};
