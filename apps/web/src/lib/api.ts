/**
 * Flows API client.
 *
 * Thin wrapper around fetch that:
 *  - Prepends the API base URL
 *  - Sends credentials (cookies) on every request
 *  - Throws structured errors on non-2xx
 *  - Optionally parses JSON
 */

const BASE_URL = '/api';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface ApiResult<T> {
  data: T;
  meta?: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
): Promise<T> {
  const url = `${BASE_URL}${path}`;
  const headers: Record<string, string> = {};

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(url, {
    method,
    headers,
    credentials: 'include',
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    let errBody: { code?: string; message?: string; details?: Record<string, unknown> } = {};
    try {
      errBody = await res.json();
    } catch {
      // non-JSON error
    }
    throw new ApiError(
      res.status,
      errBody.code ?? 'UNKNOWN_ERROR',
      errBody.message ?? `Request failed with status ${res.status}`,
      errBody.details,
    );
  }

  // 204 No Content
  if (res.status === 204) {
    return undefined as T;
  }

  return res.json() as Promise<T>;
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body),
  put: <T>(path: string, body?: unknown) => request<T>('PUT', path, body),
  patch: <T>(path: string, body?: unknown) => request<T>('PATCH', path, body),
  del: <T>(path: string) => request<T>('DELETE', path),
};

// ─── Auth API ──────────────────────────────────────────────────────

export interface MeResponse {
  id: string;
  githubId: number;
  username: string;
  email: string | null;
  avatarUrl: string | null;
  displayName: string | null;
  createdAt: string;
}

export interface AppResponse {
  id: string;
  userId: string;
  name: string;
  repoFullName: string;
  repoUrl: string;
  branch: string;
  webhookId: number | null;
  subdomain: string;
  envVars: Record<string, string>;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export interface DeploymentResponse {
  id: string;
  appId: string;
  commitSha: string;
  commitMessage: string | null;
  branch: string;
  status: string;
  buildDurationMs: number | null;
  deployDurationMs: number | null;
  errorMessage: string | null;
  createdAt: string;
  finishedAt: string | null;
}

export const authApi = {
  me: () => api.get<MeResponse>('/auth/me'),
  logout: () => api.post<{ success: boolean }>('/auth/logout'),
  loginUrl: () => `${BASE_URL}/auth/github/login`,
};

export const appsApi = {
  list: (params?: { page?: number; limit?: number; status?: string }) => {
    const searchParams = new URLSearchParams();
    if (params?.page) searchParams.set('page', String(params.page));
    if (params?.limit) searchParams.set('limit', String(params.limit));
    if (params?.status) searchParams.set('status', params.status);
    const qs = searchParams.toString();
    return api.get<ApiResult<AppResponse[]>>(`/apps${qs ? `?${qs}` : ''}`);
  },
  get: (id: string) => api.get<AppResponse & { deployments: DeploymentResponse[] }>(`/apps/${id}`),
  create: (data: {
    name: string;
    repoFullName: string;
    branch?: string;
    subdomain: string;
    envVars?: Record<string, string>;
  }) => api.post<AppResponse>('/apps', data),
  update: (id: string, data: Partial<{
    name: string;
    branch: string;
    subdomain: string;
    envVars: Record<string, string>;
    status: string;
  }>) => api.put<AppResponse>(`/apps/${id}`, data),
  delete: (id: string) => api.del<{ success: boolean }>(`/apps/${id}`),
};
