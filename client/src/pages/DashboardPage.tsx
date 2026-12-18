import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Plus, RefreshCw, Users } from "lucide-react";
import { FeedbackBanner } from "../components/FeedbackBanner";
import { EmptyState, LoadingRows } from "../components/PageStates";
import { StatusBadge } from "../components/StatusBadge";
import { useAuth } from "../context/AuthContext";
import { ApiClientError, dashboardApi, ticketsApi } from "../lib/api";
import { formatDateTime, shortId } from "../lib/format";
import { TICKET_STATUSES, type DashboardStats, type Ticket } from "../types/api";

export function DashboardPage() {
  const { user } = useAuth();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [recentTickets, setRecentTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [statsRes, ticketsRes] = await Promise.all([
        dashboardApi.getStats(),
        ticketsApi.list({ page: 1, limit: 6 }),
      ]);
      setStats(statsRes);
      setRecentTickets(ticketsRes.items);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError("Unable to load dashboard overview.");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  if (!user) return null;

  const titleByRole = {
    employee: "Your service overview",
    support: "Assigned support queue",
    admin: "Operations overview",
  }[user.role];

  const subtitleByRole = {
    employee: "Track the tickets you have submitted and respond to support updates.",
    support: "Monitor tickets currently assigned to you and advance resolution progress.",
    admin: "Review organisation-wide ticket volume, assign support staff, and manage accounts.",
  }[user.role];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1>{titleByRole}</h1>
          <p className="text-sm" style={{ color: "var(--color-muted)" }}>
            {subtitleByRole}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {user.role === "employee" && (
            <Link to="/tickets/new" className="btn btn-primary">
              <Plus size={16} aria-hidden="true" />
              <span>New ticket</span>
            </Link>
          )}
          {user.role === "admin" && (
            <Link to="/users" className="btn btn-secondary">
              <Users size={16} aria-hidden="true" />
              <span>Manage users</span>
            </Link>
          )}
          <Link to="/tickets" className={user.role === "employee" ? "btn btn-secondary" : "btn btn-primary"}>
            <span>{user.role === "support" ? "Open assigned queue" : "Browse tickets"}</span>
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>
      </div>

      {error && (
        <div className="space-y-3">
          <FeedbackBanner kind="error" message={error} />
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void loadDashboard()}
          >
            <RefreshCw size={15} aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      )}

      <section aria-label="Ticket summary counts">
        {loading ? (
          <div className="stat-strip" role="status" aria-label="Loading ticket counts">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="stat-cell">
                <div className="skeleton-block h-8 w-14" />
                <div className="skeleton-block h-4 w-20 mt-2" />
              </div>
            ))}
          </div>
        ) : stats ? (
          <div className="stat-strip">
            <div className="stat-cell">
              <div className="stat-value">{stats.total}</div>
              <div className="stat-label">Total visible</div>
            </div>
            {TICKET_STATUSES.map((status) => (
              <div key={status} className="stat-cell">
                <div className="stat-value">{stats.byStatus[status] ?? 0}</div>
                <div className="stat-label">{status}</div>
              </div>
            ))}
          </div>
        ) : null}
      </section>

      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <h2>Recent tickets</h2>
          <Link to="/tickets" className="text-sm font-medium underline">
            View all tickets
          </Link>
        </div>

        {loading ? (
          <LoadingRows rows={4} />
        ) : recentTickets.length === 0 ? (
          <EmptyState
            title="No tickets in your scope yet"
            description={
              user.role === "employee"
                ? "Submit your first service request to get help from an internal support team."
                : user.role === "support"
                  ? "No tickets are currently assigned to your account. Check back after triage."
                  : "No tickets have been submitted across the organisation yet."
            }
            action={
              user.role === "employee" ? (
                <Link to="/tickets/new" className="btn btn-primary btn-sm">
                  <Plus size={15} aria-hidden="true" />
                  <span>Create ticket</span>
                </Link>
              ) : undefined
            }
          />
        ) : (
          <div className="spec-table-wrap">
            <table className="spec-table">
              <thead>
                <tr>
                  <th>Ticket</th>
                  <th>Subject</th>
                  <th className="col-hide-sm">Category</th>
                  <th>Status</th>
                  <th className="col-hide-sm">Updated</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {recentTickets.map((ticket) => (
                  <tr key={ticket._id}>
                    <td>
                      <span className="spec-code">{shortId(ticket._id, "TKT")}</span>
                    </td>
                    <td>
                      <Link
                        to={`/tickets/${ticket._id}`}
                        className="font-medium hover:underline block"
                      >
                        {ticket.title}
                      </Link>
                      <span className="text-xs md:hidden" style={{ color: "var(--color-muted)" }}>
                        {ticket.category}
                      </span>
                    </td>
                    <td className="col-hide-sm">{ticket.category}</td>
                    <td>
                      <StatusBadge status={ticket.status} />
                    </td>
                    <td className="col-hide-sm num" style={{ color: "var(--color-muted)" }}>
                      {formatDateTime(ticket.updatedAt)}
                    </td>
                    <td>
                      <Link to={`/tickets/${ticket._id}`} className="btn btn-secondary btn-sm">
                        Inspect
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
