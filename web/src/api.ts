const TOKEN_KEY = 'sapawa_token';

type Listener = (activeCount: number) => void;
let activeRequests = 0;
const listeners = new Set<Listener>();

function notify() {
  for (const fn of listeners) fn(activeRequests);
}

export function subscribeLoading(fn: Listener): () => void {
  listeners.add(fn);
  fn(activeRequests);
  return () => listeners.delete(fn);
}

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string) {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

export async function api<T = any>(path: string, init: RequestInit & { silent?: boolean } = {}): Promise<T> {
  const { silent, ...fetchInit } = init;
  const token = getToken();
  const headers = new Headers(fetchInit.headers || {});
  if (!headers.has('Content-Type') && fetchInit.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!silent) {
    activeRequests++;
    notify();
  }
  try {
    const res = await fetch(path, { ...fetchInit, headers });
    if (res.status === 401 && !path.includes('/auth/login')) {
      clearToken();
      window.location.reload();
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    return data as T;
  } finally {
    if (!silent) {
      activeRequests = Math.max(0, activeRequests - 1);
      notify();
    }
  }
}
