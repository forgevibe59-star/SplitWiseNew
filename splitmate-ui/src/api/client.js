const TOKEN_KEY = "splitmate_access_token";
const REFRESH_TOKEN_KEY = "splitmate_refresh_token";
const CONSUMER_CLIENT_HEADER = "X-SplitMate-Client";
const CONSUMER_CLIENT_VALUE = "consumer";
const DEFAULT_API_TIMEOUT_MS = 15_000;

/** When set (e.g. http://192.168.x.x:8000), the browser calls the API directly — required for reliable mobile dev. */
const API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

function apiUrl(path) {
  return API_BASE ? `${API_BASE}/api${path}` : `/api${path}`;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = DEFAULT_API_TIMEOUT_MS) {
  const controller = new AbortController();
  const { signal: externalSignal, ...rest } = options;

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener("abort", () => controller.abort(), { once: true });
    }
  }

  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...rest, signal: controller.signal });
  } catch (err) {
    if (err?.name === "AbortError") {
      const timeoutErr = new Error(
        "Request timed out. Ensure splitmate-api is running (port 8000) and reachable from this device.",
      );
      timeoutErr.code = "TIMEOUT";
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function getRefreshToken() {
  return localStorage.getItem(REFRESH_TOKEN_KEY);
}

export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export function setRefreshToken(token) {
  if (token) localStorage.setItem(REFRESH_TOKEN_KEY, token);
  else localStorage.removeItem(REFRESH_TOKEN_KEY);
}

export function setAuthTokens({ access_token, refresh_token }) {
  setToken(access_token);
  if (refresh_token) setRefreshToken(refresh_token);
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(REFRESH_TOKEN_KEY);
}

let refreshPromise = null;

async function refreshAccessToken() {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return null;
  const res = await fetchWithTimeout(apiUrl("/auth/refresh"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      [CONSUMER_CLIENT_HEADER]: CONSUMER_CLIENT_VALUE,
    },
    body: JSON.stringify({ refresh_token: refreshToken }),
  });
  if (!res.ok) {
    clearToken();
    return null;
  }
  const data = await res.json();
  setAuthTokens(data);
  return data.access_token;
}

/**
 * @param {string} path - e.g. "/auth/me" (prefix /api added by Vite proxy)
 * @param {RequestInit} options
 */
function withConsumerClientHeader(path, headers) {
  if (path.startsWith("/auth/")) {
    headers[CONSUMER_CLIENT_HEADER] = CONSUMER_CLIENT_VALUE;
  }
  return headers;
}

export async function apiFetch(path, options = {}) {
  const token = getToken();
  const headers = withConsumerClientHeader(path, { ...options.headers });
  if (!headers["Content-Type"] && options.body && typeof options.body === "string") {
    headers["Content-Type"] = "application/json";
  }
  if (token) headers.Authorization = `Bearer ${token}`;

  let res = await fetchWithTimeout(apiUrl(path), { ...options, headers });

  if (res.status === 401 && getRefreshToken() && !path.startsWith("/auth/refresh")) {
    if (!refreshPromise) {
      refreshPromise = refreshAccessToken().finally(() => {
        refreshPromise = null;
      });
    }
    const newToken = await refreshPromise;
    if (newToken) {
      headers.Authorization = `Bearer ${newToken}`;
      res = await fetchWithTimeout(apiUrl(path), { ...options, headers });
    }
  }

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
