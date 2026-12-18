import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AppRoutes } from "../App";
import { AuthProvider } from "../context/AuthContext";
import { clearCsrfCache } from "../lib/api";

function jsonResponse(status: number, payload: unknown, headers: Record<string, string> = {}) {
  return new Response(status === 204 ? null : JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
  });
}

function renderApp(initialPath = "/login") {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe("IntraServe frontend workflows", () => {
  beforeEach(() => {
    clearCsrfCache();
    document.cookie = "intraserve_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("authenticates via CSRF + login and lands on employee dashboard", async () => {
    let authed = false;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/api/auth/me")) {
        if (!authed) {
          return jsonResponse(401, { error: { code: "UNAUTHENTICATED", message: "Auth required" } });
        }
        return jsonResponse(200, {
          data: {
            user: {
              id: "emp1",
              name: "Amina Patel",
              email: "amina@company.test",
              role: "employee",
            },
          },
        });
      }
      if (url.endsWith("/api/auth/csrf")) {
        return jsonResponse(200, { data: { csrfToken: "csrf-token-123" } });
      }
      if (url.endsWith("/api/auth/login")) {
        const headers = init?.headers as Record<string, string>;
        expect(headers["X-CSRF-Token"]).toBe("csrf-token-123");
        authed = true;
        return jsonResponse(200, {
          data: {
            user: {
              id: "emp1",
              name: "Amina Patel",
              email: "amina@company.test",
              role: "employee",
            },
          },
        });
      }
      if (url.endsWith("/api/dashboard/stats")) {
        return jsonResponse(200, {
          data: {
            stats: {
              total: 2,
              byStatus: { Open: 1, Assigned: 0, "In Progress": 1, Resolved: 0, Closed: 0 },
            },
          },
        });
      }
      if (url.includes("/api/tickets")) {
        return jsonResponse(200, {
          data: {
            items: [
              {
                _id: "507f1f77bcf86cd799439011",
                title: "VPN client disconnects",
                description: "Drops every 5 minutes",
                category: "IT Support",
                status: "Open",
                owner: "emp1",
                assignee: null,
                statusHistory: [],
                assignmentHistory: [],
                createdAt: "2026-12-18T10:00:00.000Z",
                updatedAt: "2026-12-18T10:00:00.000Z",
              },
            ],
            page: 1,
            limit: 6,
            total: 1,
            pages: 1,
          },
        });
      }
      return jsonResponse(404, { error: { code: "NOT_FOUND", message: "Not found" } });
    });

    renderApp("/login");

    await screen.findByRole("heading", { name: /sign in to intraserve/i });
    fireEvent.change(screen.getByLabelText(/work email/i), {
      target: { value: "amina@company.test" },
    });
    fireEvent.change(screen.getByLabelText(/password/i), {
      target: { value: "super-secure-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: /sign in/i }));

    await screen.findByRole("heading", { name: /your service overview/i });
    await screen.findByText("VPN client disconnects");
    expect(screen.getAllByRole("link", { name: /new ticket/i }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("link", { name: /users/i })).not.toBeInTheDocument();
  });

  it("redirects employee away from admin-only /users route", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/api/auth/me")) {
        return jsonResponse(200, {
          data: {
            user: { id: "emp1", name: "Amina Patel", email: "amina@company.test", role: "employee" },
          },
        });
      }
      if (url.endsWith("/api/dashboard/stats")) {
        return jsonResponse(200, {
          data: {
            stats: {
              total: 0,
              byStatus: { Open: 0, Assigned: 0, "In Progress": 0, Resolved: 0, Closed: 0 },
            },
          },
        });
      }
      if (url.includes("/api/tickets")) {
        return jsonResponse(200, {
          data: { items: [], page: 1, limit: 6, total: 0, pages: 0 },
        });
      }
      return jsonResponse(404, { error: { code: "NOT_FOUND", message: "Not found" } });
    });

    renderApp("/users");

    await screen.findByRole("heading", { name: /your service overview/i });
    expect(screen.queryByRole("heading", { name: /user directory/i })).not.toBeInTheDocument();
  });

  it("allows employee to submit a new ticket and redirects to detail view", async () => {
    const createdTicket = {
      _id: "507f1f77bcf86cd799439099",
      title: "Monitor flicker on dock",
      description: "External display blinks when connected to USB-C dock.",
      category: "IT Support",
      status: "Open",
      owner: "emp1",
      assignee: null,
      statusHistory: [{ from: null, to: "Open", actor: "emp1", at: "2026-12-18T11:00:00.000Z" }],
      assignmentHistory: [],
      createdAt: "2026-12-18T11:00:00.000Z",
      updatedAt: "2026-12-18T11:00:00.000Z",
    };

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/api/auth/me")) {
        return jsonResponse(200, {
          data: {
            user: { id: "emp1", name: "Amina Patel", email: "amina@company.test", role: "employee" },
          },
        });
      }
      if (url.endsWith("/api/auth/csrf")) {
        return jsonResponse(200, { data: { csrfToken: "csrf-emp" } });
      }
      if (url.endsWith("/api/tickets") && init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as {
          title: string;
          category: string;
          description: string;
        };
        expect(body).toEqual({
          title: "Monitor flicker on dock",
          category: "IT Support",
          description: "External display blinks when connected to USB-C dock.",
        });
        return jsonResponse(201, { data: { ticket: createdTicket } });
      }
      if (url.endsWith(`/api/tickets/${createdTicket._id}`)) {
        return jsonResponse(200, { data: { ticket: createdTicket } });
      }
      if (url.endsWith(`/api/tickets/${createdTicket._id}/comments`)) {
        return jsonResponse(200, { data: { items: [] } });
      }
      return jsonResponse(404, { error: { code: "NOT_FOUND", message: "Not found" } });
    });

    renderApp("/tickets/new");

    await screen.findByRole("heading", { name: /submit a service request/i });
    fireEvent.change(screen.getByLabelText(/subject/i), {
      target: { value: "Monitor flicker on dock" },
    });
    fireEvent.change(screen.getByLabelText(/department category/i), {
      target: { value: "IT Support" },
    });
    fireEvent.change(screen.getByLabelText(/description/i), {
      target: { value: "External display blinks when connected to USB-C dock." },
    });
    fireEvent.click(screen.getByRole("button", { name: /submit ticket/i }));

    await screen.findByRole("heading", { name: /monitor flicker on dock/i });
    expect(screen.getByText(/ticket created and recorded in the queue/i)).toBeInTheDocument();
  });

  it("supports support staff transition from Assigned to In Progress and commenting", async () => {
    let currentTicket = {
      _id: "507f1f77bcf86cd799439044",
      title: "Printer jam on floor 2",
      description: "Tray 2 stops feeding paper.",
      category: "Infrastructure and Maintenance",
      status: "Assigned",
      owner: "emp1",
      assignee: "sup1",
      statusHistory: [
        { from: null, to: "Open", actor: "emp1", at: "2026-12-18T08:00:00.000Z" },
        { from: "Open", to: "Assigned", actor: "adm1", at: "2026-12-18T08:10:00.000Z" },
      ],
      assignmentHistory: [{ from: null, to: "sup1", actor: "adm1", at: "2026-12-18T08:10:00.000Z" }],
      createdAt: "2026-12-18T08:00:00.000Z",
      updatedAt: "2026-12-18T08:10:00.000Z",
    };

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/api/auth/me")) {
        return jsonResponse(200, {
          data: {
            user: { id: "sup1", name: "Dev Support", email: "support@company.test", role: "support" },
          },
        });
      }
      if (url.endsWith("/api/auth/csrf")) {
        return jsonResponse(200, { data: { csrfToken: "csrf-sup" } });
      }
      if (url.endsWith(`/api/tickets/${currentTicket._id}`)) {
        return jsonResponse(200, { data: { ticket: currentTicket } });
      }
      if (url.endsWith(`/api/tickets/${currentTicket._id}/comments`) && init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as { body: string };
        return jsonResponse(201, {
          data: {
            comment: {
              _id: "cmt1",
              ticket: currentTicket._id,
              author: "sup1",
              body: body.body,
              createdAt: "2026-12-18T09:05:00.000Z",
              updatedAt: "2026-12-18T09:05:00.000Z",
            },
          },
        });
      }
      if (url.endsWith(`/api/tickets/${currentTicket._id}/comments`)) {
        return jsonResponse(200, { data: { items: [] } });
      }
      if (url.endsWith(`/api/tickets/${currentTicket._id}/status`)) {
        const body = JSON.parse(String(init?.body)) as { status: string };
        expect(body.status).toBe("In Progress");
        currentTicket = { ...currentTicket, status: "In Progress" };
        return jsonResponse(200, { data: { ticket: currentTicket } });
      }
      return jsonResponse(404, { error: { code: "NOT_FOUND", message: "Not found" } });
    });

    renderApp(`/tickets/${currentTicket._id}`);

    await screen.findByRole("heading", { name: /printer jam on floor 2/i });
    fireEvent.click(screen.getByRole("button", { name: /start progress/i }));

    await waitFor(() => {
      expect(screen.getByText(/ticket status updated to in progress/i)).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: /mark resolved/i })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/add a comment/i), {
      target: { value: "Replaced pickup roller, testing print job." },
    });
    fireEvent.click(screen.getByRole("button", { name: /post comment/i }));

    await screen.findByText("Replaced pickup roller, testing print job.");
  });

  it("enforces mandatory reopen reason for employee and allows valid reopen", async () => {
    let currentTicket = {
      _id: "507f1f77bcf86cd799439022",
      title: "Badge access issue",
      description: "Door reader rejects badge",
      category: "Administration",
      status: "Resolved",
      owner: "emp1",
      assignee: "sup1",
      statusHistory: [
        { from: null, to: "Open", actor: "emp1", at: "2026-12-18T08:00:00.000Z" },
        { from: "In Progress", to: "Resolved", actor: "sup1", at: "2026-12-18T09:00:00.000Z" },
      ] as Array<{ from: string | null; to: string; actor: string; at: string; reason?: string }>,
      assignmentHistory: [
        { from: null, to: "sup1", actor: "adm1", at: "2026-12-18T08:15:00.000Z" },
      ],
      createdAt: "2026-12-18T08:00:00.000Z",
      updatedAt: "2026-12-18T09:00:00.000Z",
    };

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/api/auth/me")) {
        return jsonResponse(200, {
          data: {
            user: { id: "emp1", name: "Amina Patel", email: "amina@company.test", role: "employee" },
          },
        });
      }
      if (url.endsWith("/api/auth/csrf")) {
        return jsonResponse(200, { data: { csrfToken: "csrf-emp" } });
      }
      if (url.endsWith("/api/tickets/507f1f77bcf86cd799439022")) {
        return jsonResponse(200, { data: { ticket: currentTicket } });
      }
      if (url.endsWith("/api/tickets/507f1f77bcf86cd799439022/comments")) {
        return jsonResponse(200, { data: { items: [] } });
      }
      if (url.endsWith("/api/tickets/507f1f77bcf86cd799439022/status")) {
        const body = JSON.parse(String(init?.body)) as { status: string; reason?: string };
        expect(body.status).toBe("In Progress");
        expect(body.reason).toBe("Door reader still fails on floor 3");
        currentTicket = {
          ...currentTicket,
          status: "In Progress",
          statusHistory: [
            ...currentTicket.statusHistory,
            {
              from: "Resolved",
              to: "In Progress",
              actor: "emp1",
              at: "2026-12-18T10:00:00.000Z",
              reason: body.reason,
            },
          ],
        };
        return jsonResponse(200, { data: { ticket: currentTicket } });
      }
      return jsonResponse(404, { error: { code: "NOT_FOUND", message: "Not found" } });
    });

    renderApp("/tickets/507f1f77bcf86cd799439022");

    await screen.findByRole("heading", { name: /badge access issue/i });
    fireEvent.click(screen.getByRole("button", { name: /reopen ticket/i }));
    fireEvent.click(screen.getByRole("button", { name: /confirm reopen/i }));

    expect(screen.getByText(/please provide a reopen reason/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/reason for reopening/i), {
      target: { value: "Door reader still fails on floor 3" },
    });
    fireEvent.click(screen.getByRole("button", { name: /confirm reopen/i }));

    await waitFor(() => {
      expect(screen.getByText(/ticket status updated to in progress/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Door reader still fails on floor 3/)).toBeInTheDocument();
  });

  it("blocks admin status transitions and comments while allowing assignment", async () => {
    let currentTicket = {
      _id: "507f1f77bcf86cd799439033",
      title: "Payroll sync delay",
      description: "Timesheet export failed",
      category: "Finance",
      status: "Open",
      owner: "emp1",
      assignee: null as string | null,
      statusHistory: [{ from: null, to: "Open", actor: "emp1", at: "2026-12-18T08:00:00.000Z" }],
      assignmentHistory: [] as Array<{ from: string | null; to: string; actor: string; at: string }>,
      createdAt: "2026-12-18T08:00:00.000Z",
      updatedAt: "2026-12-18T08:00:00.000Z",
    };

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/api/auth/me")) {
        return jsonResponse(200, {
          data: {
            user: { id: "adm1", name: "Admin User", email: "admin@company.test", role: "admin" },
          },
        });
      }
      if (url.endsWith("/api/auth/csrf")) {
        return jsonResponse(200, { data: { csrfToken: "csrf-adm" } });
      }
      if (url.endsWith("/api/tickets/507f1f77bcf86cd799439033")) {
        return jsonResponse(200, { data: { ticket: currentTicket } });
      }
      if (url.endsWith("/api/tickets/507f1f77bcf86cd799439033/comments")) {
        return jsonResponse(200, { data: { items: [] } });
      }
      if (url.includes("/api/users")) {
        return jsonResponse(200, {
          data: {
            items: [
              {
                id: "sup1",
                name: "Dev Support",
                email: "dev.support@company.test",
                role: "support",
                isActive: true,
                createdAt: "2026-12-18T07:00:00.000Z",
                deactivatedAt: null,
              },
            ],
            page: 1,
            limit: 100,
            total: 1,
            pages: 1,
          },
        });
      }
      if (url.endsWith("/api/tickets/507f1f77bcf86cd799439033/assignment")) {
        const body = JSON.parse(String(init?.body)) as { assigneeId: string };
        expect(body.assigneeId).toBe("sup1");
        currentTicket = {
          ...currentTicket,
          status: "Assigned",
          assignee: "sup1",
          assignmentHistory: [
            { from: null, to: "sup1", actor: "adm1", at: "2026-12-18T10:30:00.000Z" },
          ],
        };
        return jsonResponse(200, { data: { ticket: currentTicket } });
      }
      return jsonResponse(404, { error: { code: "NOT_FOUND", message: "Not found" } });
    });

    renderApp("/tickets/507f1f77bcf86cd799439033");

    await screen.findByRole("heading", { name: /payroll sync delay/i });
    expect(screen.queryByRole("button", { name: /post comment/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /start progress/i })).not.toBeInTheDocument();
    expect(screen.getByText(/administrators assign tickets only/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/assign support specialist/i), {
      target: { value: "sup1" },
    });
    fireEvent.click(screen.getByRole("button", { name: /assign ticket/i }));

    await waitFor(() => {
      expect(screen.getByText(/ticket assigned to dev support/i)).toBeInTheDocument();
    });
  });

  it("displays conflict guidance when admin attempts to deactivate support user with active tickets", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/api/auth/me")) {
        return jsonResponse(200, {
          data: {
            user: { id: "adm1", name: "Admin User", email: "admin@company.test", role: "admin" },
          },
        });
      }
      if (url.endsWith("/api/auth/csrf")) {
        return jsonResponse(200, { data: { csrfToken: "csrf-adm" } });
      }
      if (url.includes("/api/users/sup1/status")) {
        return jsonResponse(409, {
          error: {
            code: "ACTIVE_TICKETS_REMAIN",
            message: "Reassign the support user's unresolved tickets before deactivation.",
          },
        });
      }
      if (url.includes("/api/users")) {
        return jsonResponse(200, {
          data: {
            items: [
              {
                id: "sup1",
                name: "Dev Support",
                email: "dev.support@company.test",
                role: "support",
                isActive: true,
                createdAt: "2026-12-18T07:00:00.000Z",
                deactivatedAt: null,
              },
            ],
            page: 1,
            limit: 15,
            total: 1,
            pages: 1,
          },
        });
      }
      return jsonResponse(404, { error: { code: "NOT_FOUND", message: "Not found" } });
    });

    renderApp("/users");

    await screen.findByText("Dev Support");
    fireEvent.click(screen.getByRole("button", { name: /deactivate/i }));
    fireEvent.click(screen.getByRole("button", { name: /^confirm$/i }));

    await screen.findByText(/reassign the support user's unresolved tickets/i);
    expect(screen.getByRole("link", { name: /review unresolved tickets/i })).toBeInTheDocument();
  });
});
