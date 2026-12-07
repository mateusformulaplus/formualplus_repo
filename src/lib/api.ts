const API_BASE_URL = (
  import.meta.env.VITE_API_URL ?? 'https://formualplus-repo-wxzk.onrender.com'
).replace(/\/+$/, '');

let memoryToken: string | null = null;
let onUnauthorizedCallback: (() => void) | null = null;
let refreshPromise: Promise<boolean> | null = null;

export function setAuthToken(token: string | null): void {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export function setOnUnauthorized(cb: (() => void) | null): void {
  onUnauthorizedCallback = cb;
}

export async function refreshSession(): Promise<string | null> {
  if (refreshPromise) return refreshPromise.then((ok) => (ok ? memoryToken : null));

  const rotate = async (): Promise<boolean> => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
      });
      if (!res.ok) return false;
      const data = await res.json() as { accessToken?: string };
      if (!data.accessToken) return false;
      memoryToken = data.accessToken;
      return true;
    } catch {
      return false;
    }
  };

  // O refresh token é de uso único e o cookie é compartilhado entre abas: renova uma aba por vez.
  // navigator.locks só existe em contexto seguro (HTTPS ou localhost).
  refreshPromise = (
    globalThis.navigator?.locks ? navigator.locks.request('fp-refresh', rotate) : rotate()
  ).finally(() => {
    refreshPromise = null;
  });

  const ok = await refreshPromise;
  return ok ? memoryToken : null;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  async function request(retryAfterRefresh: boolean): Promise<Response> {
    const headers = new Headers(options.headers || {});
    if (options.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    if (memoryToken) {
      headers.set('Authorization', `Bearer ${memoryToken}`);
    }

    const res = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
      credentials: options.credentials ?? 'include',
    });

    if (
      res.status === 401 &&
      retryAfterRefresh &&
      !['/api/auth/login', '/api/auth/refresh', '/api/auth/logout', '/api/auth/status'].includes(path)
    ) {
      const refreshed = await refreshSession();
      if (refreshed) return request(false);
    }

    return res;
  }

  const res = await request(true);
  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = {};
    }
  }

  if (!res.ok) {
    if (res.status === 401 && memoryToken && onUnauthorizedCallback) {
      memoryToken = null;
      onUnauthorizedCallback();
    }
    const msg = typeof data.error === 'string' ? data.error : `Erro na requisição (${res.status})`;
    throw new ApiError(msg, res.status);
  }

  return data as T;
}

export function formatBRL(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(value);
}

export function formatDateTime(iso: string | null): string {
  if (!iso) return 'Nunca acessou';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function formatMonthLong(monthKey: string): string {
  if (monthKey === 'ALL') return 'Todos os meses';
  const [yearStr, monthStr] = monthKey.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const months = [
    'Janeiro',
    'Fevereiro',
    'Março',
    'Abril',
    'Maio',
    'Junho',
    'Julho',
    'Agosto',
    'Setembro',
    'Outubro',
    'Novembro',
    'Dezembro',
  ];
  const label = months[(month - 1) % 12] || monthStr;
  return `${label} de ${year}`;
}

export function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escape = (cell: string | number) => {
    const str = String(cell ?? '');
    if (str.includes(';') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvLines = [headers.map(escape).join(';'), ...rows.map((r) => r.map(escape).join(';'))];
  const bom = '\uFEFF';
  const blob = new Blob([bom + csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
