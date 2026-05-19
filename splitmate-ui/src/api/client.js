const TOKEN_KEY = "splitmate_access_token";

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

/**
 * @param {string} path - e.g. "/auth/me" (prefix /api added by Vite proxy)
 * @param {RequestInit} options
 */
export async function apiFetch(path, options = {}) {
  const token = getToken();
  const headers = { ...options.headers };
  if (!headers["Content-Type"] && options.body && typeof options.body === "string") {
    headers["Content-Type"] = "application/json";
  }
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`/api${path}`, { ...options, headers });
  if (res.status === 204) return null;

  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    let detail = data?.detail;
    if (Array.isArray(detail) && detail[0]?.msg) detail = detail.map((d) => d.msg).join(", ");
    else if (typeof detail !== "string") detail = detail?.[0] || res.statusText;
    const err = new Error(detail || "Request failed");
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}
