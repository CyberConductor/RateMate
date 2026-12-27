// Shared API helpers: base address, auth token storage, and typed calls.
// App and the analyzer both go through here so the token key and error
// messages stay identical everywhere.

export function apiBase(): string {
  return (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '')
    || (import.meta.env.DEV ? 'http://127.0.0.1:8000' : '');
}

export function authToken(): string | null {
  try { return localStorage.getItem('rateurmate-token'); } catch { return null; }
}

export async function apiCall<T>(path: string, token: string | null, init: RequestInit = {}): Promise<T> {
  const base = apiBase();
  if (!base) throw new Error('Accounts are not connected yet. The MBI engine address is not configured for this site.');
  let response: Response;
  try {
    response = await fetch(`${base}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init.headers ?? {}),
      },
    });
  } catch {
    throw new Error('Could not reach the RateUrMate server. It may be waking up, try again in a moment.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(data?.detail || `Request failed (${response.status}).`);
  }
  return data as T;
}

// The backend reports MBI components as a dict keyed by dimension name.
// Accept the known key spellings and fall back to the total score so a
// breakdown bar never renders empty.
export function componentsToRatings(
  components: Record<string, number> | number[] | null | undefined,
  fallback: number,
): number[] {
  if (Array.isArray(components) && components.length >= 5) {
    return components.slice(0, 5).map((value) => Number(value) || fallback);
  }
  const dict = (components ?? {}) as Record<string, number>;
  const pick = (...keys: string[]) => {
    for (const key of keys) {
      if (typeof dict[key] === 'number') return dict[key];
    }
    return fallback;
  };
  return [
    pick('mating_elegance', 'elegance'),
    pick('tactical_beauty', 'tactical', 'tactics'),
    pick('positional_beauty', 'positional', 'position'),
    pick('piece_coordination', 'coordination'),
    pick('visual_aesthetics', 'visual', 'aesthetics'),
  ];
}

export function formatPlayedAt(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.slice(0, 10);
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}
