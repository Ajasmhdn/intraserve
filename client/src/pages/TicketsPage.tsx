import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Plus, RefreshCw, Search, X } from "lucide-react";
import { FeedbackBanner } from "../components/FeedbackBanner";
import { EmptyState, LoadingRows } from "../components/PageStates";
import { PaginationControls } from "../components/PaginationControls";
import { StatusBadge } from "../components/StatusBadge";
import { useAuth } from "../context/AuthContext";
import { ApiClientError, ticketsApi, usersApi } from "../lib/api";
import { formatDateTime, shortId } from "../lib/format";
import {
  TICKET_CATEGORIES,
  TICKET_STATUSES,
  type PaginatedResult,
  type SafeUser,
  type Ticket,
  type TicketCategory,
  type TicketStatus,
} from "../types/api";

const PAGE_LIMIT = 15;

export function TicketsPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const pageParam = Math.max(1, Number.parseInt(searchParams.get("page") || "1", 10) || 1);
  const statusParam = searchParams.get("status") as TicketStatus | null;
  const categoryParam = searchParams.get("category") as TicketCategory | null;
  const queryParam = searchParams.get("q") || "";

  const validStatus =
    statusParam && TICKET_STATUSES.includes(statusParam) ? statusParam : undefined;
  const validCategory =
    categoryParam && TICKET_CATEGORIES.includes(categoryParam) ? categoryParam : undefined;

  const [searchInput, setSearchInput] = useState(queryParam);
  const [data, setData] = useState<PaginatedResult<Ticket> | null>(null);
  const [userMap, setUserMap] = useState<Record<string, SafeUser>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSearchInput(queryParam);
  }, [queryParam]);

  const loadTickets = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const ticketsPromise = ticketsApi.list({
        page: pageParam,
        limit: PAGE_LIMIT,
        status: validStatus,
        category: validCategory,
        q: queryParam || undefined,
      });
      const usersPromise =
        user.role === "admin"
          ? usersApi.list({ page: 1, limit: 100 }).catch(() => null)
          : Promise.resolve(null);

      const [ticketsRes, usersRes] = await Promise.all([ticketsPromise, usersPromise]);
      setData(ticketsRes);
      if (usersRes) {
        const nextMap: Record<string, SafeUser> = {};
        for (const item of usersRes.items) {
          nextMap[item.id] = item;
        }
        setUserMap(nextMap);
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError("Unable to load tickets.");
      }
    } finally {
      setLoading(false);
    }
  }, [user, pageParam, validStatus, validCategory, queryParam]);

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  if (!user) return null;

  function updateParams(updates: Record<string, string | undefined>) {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(updates)) {
      if (!value) next.delete(key);
      else next.set(key, value);
    }
    setSearchParams(next);
  }

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = searchInput.trim();
    updateParams({ q: trimmed || undefined, page: "1" });
  }

  function handleResetFilters() {
    setSearchInput("");
    setSearchParams(new URLSearchParams());
  }

  function formatPerson(personId: string | null): string {
    if (!personId) return "Unassigned";
    if (personId === user?.id) return "You";
    if (userMap[personId]) return userMap[personId].name;
    return shortId(personId, "USR");
  }

  const hasFilters = Boolean(validStatus || validCategory || queryParam);

  const heading =
    user.role === "admin"
      ? "All organisation tickets"
      : user.role === "support"
        ? "Assigned support queue"
        : "My service tickets";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1>{heading}</h1>
          <p className="text-sm" style={{ color: "var(--color-muted)" }}>
            Filter by workflow status, category, or keyword search.
          </p>
        </div>

        {user.role === "employee" && (
          <Link to="/tickets/new" className="btn btn-primary">
            <Plus size={16} aria-hidden="true" />
            <span>New ticket</span>
          </Link>
        )}
      </div>

      <section className="plate-flat space-y-4" aria-label="Ticket filters">
        <form
          onSubmit={handleSearchSubmit}
          className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
        >
          <div className="md:col-span-5">
            <label htmlFor="tickets-search" className="field-label">
              Search title or description
            </label>
            <div className="flex gap-2">
              <input
                id="tickets-search"
                name="q"
                type="search"
                className="field-input"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search keywords…"
                maxLength={160}
              />
              <button type="submit" className="btn btn-primary shrink-0">
                <Search size={15} aria-hidden="true" />
                <span>Search</span>
              </button>
            </div>
          </div>

          <div className="md:col-span-3">
            <label htmlFor="tickets-status-filter" className="field-label">
              Status
            </label>
            <select
              id="tickets-status-filter"
              className="field-select"
              value={validStatus || ""}
              onChange={(e) =>
                updateParams({ status: e.target.value || undefined, page: "1" })
              }
            >
              <option value="">All statuses</option>
              {TICKET_STATUSES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <label htmlFor="tickets-category-filter" className="field-label">
              Category
            </label>
            <select
              id="tickets-category-filter"
              className="field-select"
              value={validCategory || ""}
              onChange={(e) =>
                updateParams({ category: e.target.value || undefined, page: "1" })
              }
            >
              <option value="">All categories</option>
              {TICKET_CATEGORIES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-1 flex justify-end">
            {hasFilters && (
              <button
                type="button"
                className="btn btn-secondary w-full md:w-auto"
                onClick={handleResetFilters}
                aria-label="Clear filters"
              >
                <X size={15} aria-hidden="true" />
                <span className="md:hidden">Reset</span>
              </button>
            )}
          </div>
        </form>
      </section>

      {error && (
        <div className="space-y-3">
          <FeedbackBanner kind="error" message={error} />
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void loadTickets()}
          >
            <RefreshCw size={15} aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {loading ? (
        <LoadingRows rows={6} />
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          title={hasFilters ? "No matching tickets found" : "No tickets to display"}
          description={
            hasFilters
              ? "Try broadening your search terms or clearing active filters."
              : user.role === "employee"
                ? "You have not submitted any tickets yet."
                : user.role === "support"
                  ? "No tickets are currently assigned to you."
                  : "No tickets exist in the system yet."
          }
          action={
            hasFilters ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleResetFilters}
              >
                Clear filters
              </button>
            ) : user.role === "employee" ? (
              <Link to="/tickets/new" className="btn btn-primary btn-sm">
                <Plus size={15} aria-hidden="true" />
                <span>New ticket</span>
              </Link>
            ) : undefined
          }
        />
      ) : (
        <div>
          <div className="spec-table-wrap">
            <table className="spec-table">
              <thead>
                <tr>
                  <th>Ticket</th>
                  <th>Subject</th>
                  <th className="col-hide-sm">Category</th>
                  <th>Status</th>
                  {user.role === "admin" && <th className="col-hide-sm">Assignee</th>}
                  <th className="col-hide-sm">Updated</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((ticket) => (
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
                    {user.role === "admin" && (
                      <td className="col-hide-sm">
                        <span
                          style={{
                            color: ticket.assignee
                              ? "var(--color-ink)"
                              : "var(--color-muted)",
                          }}
                        >
                          {formatPerson(ticket.assignee)}
                        </span>
                      </td>
                    )}
                    <td className="col-hide-sm num" style={{ color: "var(--color-muted)" }}>
                      {formatDateTime(ticket.updatedAt)}
                    </td>
                    <td>
                      <Link to={`/tickets/${ticket._id}`} className="btn btn-secondary btn-sm">
                        Open
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <PaginationControls
            page={data.page}
            pages={data.pages}
            total={data.total}
            itemLabel="tickets"
            onPageChange={(nextPage) => updateParams({ page: String(nextPage) })}
          />
        </div>
      )}
    </div>
  );
}
