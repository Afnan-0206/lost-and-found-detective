const API_BASE = import.meta.env.VITE_API_URL || '/api/v1';

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { caseToken?: string | null } = {}
): Promise<T> {
  const { caseToken, ...fetchOptions } = options;
  const headers = new Headers(fetchOptions.headers);

  if (caseToken) {
    headers.set('Authorization', `Bearer ${caseToken}`);
  }

  if (!(fetchOptions.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...fetchOptions,
    headers
  });

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    const errObj = data?.error || {};
    throw new ApiError(
      res.status,
      errObj.code || 'REQUEST_FAILED',
      errObj.message || `Request failed with status ${res.status}`,
      errObj.details
    );
  }

  return data as T;
}

export function resolveImageUrl(urlPath: string): string {
  if (urlPath.startsWith('http')) return urlPath;
  if (urlPath.startsWith('/api/v1')) return urlPath;
  return `${API_BASE}${urlPath}`;
}
