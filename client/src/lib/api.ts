import type {
  ApiErrorBody,
  AuthUser,
  DashboardStats,
  PaginatedResult,
  SafeUser,
  Ticket,
  TicketCategory,
  TicketComment,
  TicketStatus,
  UserRole,
} from "../types/api";

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "http://localhost:4000"
).replace(/\/+$/, "");

const CSRF_COOKIE_NAME = "intraserve_csrf";

export class ApiClientError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
  }
}

let inMemoryCsrfToken: string | null = null;

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const prefix = `${name}=`;
  const parts = document.cookie.split(";");
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length));
    }
  }
  return null;
}

export function clearCsrfCache(): void {
  inMemoryCsrfToken = null;
}

async function fetchCsrfToken(forceRefresh = false): Promise<string> {
  if (!forceRefresh) {
    const fromCookie = readCookie(CSRF_COOKIE_NAME);
    if (fromCookie) {
      inMemoryCsrfToken = fromCookie;
      return fromCookie;
    }
    if (inMemoryCsrfToken) {
      return inMemoryCsrfToken;
    }
  }

  const response = await fetch(`${API_BASE_URL}/api/auth/csrf`, {
    method: "GET",
    credentials: "include",
  });

  if (!response.ok) {
    throw new ApiClientError(
      response.status,
      "CSRF_INIT_FAILED",
      "Unable to initialize security verification.",
    );
  }

  const payload = (await response.json()) as { data?: { csrfToken?: string } };
  const token = payload.data?.csrfToken || readCookie(CSRF_COOKIE_NAME);
  if (!token) {
    throw new ApiClientError(
      500,
      "CSRF_MISSING",
      "Security token was not returned by the server.",
    );
  }
  inMemoryCsrfToken = token;
  return token;
}

function buildQuery(params: Record<string, string | number | boolean | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === "") continue;
    search.set(key, String(value));
  }
  const encoded = search.toString();
  return encoded ? `?${encoded}` : "";
}

async function parseErrorResponse(response: Response): Promise<ApiClientError> {
  let code = "REQUEST_FAILED";
  let message = "The request could not be completed.";
  try {
    const body = (await response.json()) as ApiErrorBody;
    if (body.error?.code) code = body.error.code;
    if (body.error?.message) message = body.error.message;
  } catch {
    // Non-JSON error body
  }
  return new ApiClientError(response.status, code, message);
}

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH";
  body?: unknown;
  retriedCsrf?: boolean;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = options.method ?? "GET";
  const headers: Record<string, string> = {};
  const isMutation = method === "POST" || method === "PATCH";

  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  if (isMutation) {
    headers["X-CSRF-Token"] = await fetchCsrfToken(false);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      credentials: "include",
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiClientError(
      0,
      "NETWORK_ERROR",
      "Unable to reach the IntraServe API server. Verify the backend is running.",
    );
  }

  if (!response.ok) {
    const error = await parseErrorResponse(response);
    if (
      isMutation &&
      response.status === 403 &&
      error.code === "CSRF_REJECTED" &&
      !options.retriedCsrf
    ) {
      await fetchCsrfToken(true);
      return request<T>(path, { ...options, retriedCsrf: true });
    }
    throw error;
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const payload = (await response.json()) as { data: T };
  return payload.data;
}

export const authApi = {
  async me(): Promise<AuthUser> {
    const data = await request<{ user: AuthUser }>("/api/auth/me");
    return data.user;
  },
  async login(email: string, password: string): Promise<AuthUser> {
    const data = await request<{ user: AuthUser }>("/api/auth/login", {
      method: "POST",
      body: { email, password },
    });
    return data.user;
  },
  async logout(): Promise<void> {
    await request<void>("/api/auth/logout", { method: "POST" });
    clearCsrfCache();
  },
};

export const dashboardApi = {
  async getStats(): Promise<DashboardStats> {
    const data = await request<{ stats: DashboardStats }>("/api/dashboard/stats");
    return data.stats;
  },
};

export interface ListTicketsParams {
  page?: number;
  limit?: number;
  status?: TicketStatus;
  category?: TicketCategory;
  q?: string;
}

export const ticketsApi = {
  async list(params: ListTicketsParams = {}): Promise<PaginatedResult<Ticket>> {
    const query = buildQuery({
      page: params.page,
      limit: params.limit,
      status: params.status,
      category: params.category,
      q: params.q?.trim() || undefined,
    });
    return request<PaginatedResult<Ticket>>(`/api/tickets${query}`);
  },
  async getById(id: string): Promise<Ticket> {
    const data = await request<{ ticket: Ticket }>(`/api/tickets/${id}`);
    return data.ticket;
  },
  async create(input: {
    title: string;
    description: string;
    category: TicketCategory;
  }): Promise<Ticket> {
    const data = await request<{ ticket: Ticket }>("/api/tickets", {
      method: "POST",
      body: input,
    });
    return data.ticket;
  },
  async assign(ticketId: string, assigneeId: string): Promise<Ticket> {
    const data = await request<{ ticket: Ticket }>(
      `/api/tickets/${ticketId}/assignment`,
      {
        method: "PATCH",
        body: { assigneeId },
      },
    );
    return data.ticket;
  },
  async transitionStatus(
    ticketId: string,
    input: { status: "In Progress" | "Resolved" | "Closed"; reason?: string },
  ): Promise<Ticket> {
    const payload =
      input.reason !== undefined
        ? { status: input.status, reason: input.reason }
        : { status: input.status };
    const data = await request<{ ticket: Ticket }>(
      `/api/tickets/${ticketId}/status`,
      {
        method: "PATCH",
        body: payload,
      },
    );
    return data.ticket;
  },
  async listComments(ticketId: string): Promise<TicketComment[]> {
    const data = await request<{ items: TicketComment[] }>(
      `/api/tickets/${ticketId}/comments`,
    );
    return data.items;
  },
  async addComment(ticketId: string, body: string): Promise<TicketComment> {
    const data = await request<{ comment: TicketComment }>(
      `/api/tickets/${ticketId}/comments`,
      {
        method: "POST",
        body: { body },
      },
    );
    return data.comment;
  },
};

export interface ListUsersParams {
  page?: number;
  limit?: number;
  role?: UserRole;
  isActive?: "true" | "false";
  q?: string;
}

export const usersApi = {
  async list(params: ListUsersParams = {}): Promise<PaginatedResult<SafeUser>> {
    const query = buildQuery({
      page: params.page,
      limit: params.limit,
      role: params.role,
      isActive: params.isActive,
      q: params.q?.trim() || undefined,
    });
    return request<PaginatedResult<SafeUser>>(`/api/users${query}`);
  },
  async create(input: {
    name: string;
    email: string;
    password: string;
    role: "employee" | "support";
  }): Promise<SafeUser> {
    const data = await request<{ user: SafeUser }>("/api/users", {
      method: "POST",
      body: input,
    });
    return data.user;
  },
  async updateStatus(userId: string, isActive: boolean): Promise<SafeUser> {
    const data = await request<{ user: SafeUser }>(
      `/api/users/${userId}/status`,
      {
        method: "PATCH",
        body: { isActive },
      },
    );
    return data.user;
  },
};
