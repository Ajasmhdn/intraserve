import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { RefreshCw, Search, UserPlus, X } from "lucide-react";
import { FeedbackBanner } from "../components/FeedbackBanner";
import { EmptyState, LoadingRows } from "../components/PageStates";
import { PaginationControls } from "../components/PaginationControls";
import { useAuth } from "../context/AuthContext";
import { ApiClientError, usersApi } from "../lib/api";
import { formatDate, roleLabel } from "../lib/format";
import type { PaginatedResult, SafeUser, UserRole } from "../types/api";

const PAGE_LIMIT = 15;

export function UsersPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const pageParam = Math.max(1, Number.parseInt(searchParams.get("page") || "1", 10) || 1);
  const roleParam = searchParams.get("role") as UserRole | null;
  const isActiveParam = searchParams.get("isActive") as "true" | "false" | null;
  const queryParam = searchParams.get("q") || "";

  const validRole =
    roleParam && ["employee", "support", "admin"].includes(roleParam) ? roleParam : undefined;
  const validIsActive =
    isActiveParam === "true" || isActiveParam === "false" ? isActiveParam : undefined;

  const [searchInput, setSearchInput] = useState(queryParam);
  const [data, setData] = useState<PaginatedResult<SafeUser> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<{
    kind: "success" | "error";
    message: string;
    showTicketLink?: boolean;
  } | null>(null);

  // Create user drawer state
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"employee" | "support">("employee");
  const [password, setPassword] = useState("");
  const [createErrors, setCreateErrors] = useState<{
    name?: string;
    email?: string;
    password?: string;
  }>({});
  const [creating, setCreating] = useState(false);

  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  // Deactivation confirmation & pending row state
  const [confirmDeactivateId, setConfirmDeactivateId] = useState<string | null>(null);
  const [mutatingUserId, setMutatingUserId] = useState<string | null>(null);

  useEffect(() => {
    setSearchInput(queryParam);
  }, [queryParam]);

  const loadUsers = useCallback(async () => {
    if (!user || user.role !== "admin") return;
    setLoading(true);
    setError(null);
    try {
      const res = await usersApi.list({
        page: pageParam,
        limit: PAGE_LIMIT,
        role: validRole,
        isActive: validIsActive,
        q: queryParam || undefined,
      });
      setData(res);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Unable to load users.",
      );
    } finally {
      setLoading(false);
    }
  }, [user, pageParam, validRole, validIsActive, queryParam]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  if (user && user.role !== "admin") {
    return <Navigate to="/dashboard" replace />;
  }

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

  async function handleCreateUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setActionFeedback(null);

    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();
    const nextErrors: { name?: string; email?: string; password?: string } = {};

    if (!trimmedName || trimmedName.length > 120) {
      nextErrors.name = "Enter a full name (1 to 120 characters).";
    }
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      nextErrors.email = "Enter a valid email address.";
    }
    if (password.length < 12 || password.length > 128) {
      nextErrors.password = "Password must be 12 to 128 characters.";
    }

    setCreateErrors(nextErrors);
    if (nextErrors.name) {
      nameRef.current?.focus();
      return;
    }
    if (nextErrors.email) {
      emailRef.current?.focus();
      return;
    }
    if (nextErrors.password) {
      passwordRef.current?.focus();
      return;
    }

    setCreating(true);
    try {
      const created = await usersApi.create({
        name: trimmedName,
        email: trimmedEmail,
        role,
        password,
      });
      setName("");
      setEmail("");
      setPassword("");
      setRole("employee");
      setCreateErrors({});
      setCreateOpen(false);
      setActionFeedback({
        kind: "success",
        message: `Account created for ${created.name} (${roleLabel(created.role)}).`,
      });
      await loadUsers();
    } catch (err) {
      setActionFeedback({
        kind: "error",
        message:
          err instanceof ApiClientError ? err.message : "Could not create account.",
      });
    } finally {
      setCreating(false);
    }
  }

  async function handleStatusToggle(target: SafeUser, nextActive: boolean) {
    setMutatingUserId(target.id);
    setActionFeedback(null);
    try {
      const updated = await usersApi.updateStatus(target.id, nextActive);
      setConfirmDeactivateId(null);
      setData((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((item) =>
                item.id === updated.id ? updated : item,
              ),
            }
          : prev,
      );
      setActionFeedback({
        kind: "success",
        message: nextActive
          ? `${updated.name} reactivated.`
          : `${updated.name} deactivated and active sessions invalidated.`,
      });
    } catch (err) {
      const isActiveTicketsBlock =
        err instanceof ApiClientError && err.code === "ACTIVE_TICKETS_REMAIN";
      setActionFeedback({
        kind: "error",
        message:
          err instanceof ApiClientError
            ? err.message
            : "Could not update account status.",
        showTicketLink: isActiveTicketsBlock,
      });
    } finally {
      setMutatingUserId(null);
    }
  }

  const hasFilters = Boolean(validRole || validIsActive || queryParam);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1>User directory</h1>
          <p className="text-sm" style={{ color: "var(--color-muted)" }}>
            Provision employee and support accounts or manage active access.
          </p>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          onClick={() => setCreateOpen((open) => !open)}
          aria-expanded={createOpen}
        >
          <UserPlus size={16} aria-hidden="true" />
          <span>{createOpen ? "Close creation form" : "Create account"}</span>
        </button>
      </div>

      {actionFeedback && (
        <div className="space-y-2">
          <FeedbackBanner
            kind={actionFeedback.kind}
            message={actionFeedback.message}
            onDismiss={() => setActionFeedback(null)}
          />
          {actionFeedback.showTicketLink && (
            <Link to="/tickets" className="btn btn-secondary btn-sm">
              Review unresolved tickets to reassign
            </Link>
          )}
        </div>
      )}

      {createOpen && (
        <form
          onSubmit={(e) => void handleCreateUser(e)}
          noValidate
          className="plate space-y-4"
        >
          <div className="space-y-1">
            <h2>Provision internal account</h2>
            <p className="text-sm" style={{ color: "var(--color-muted)" }}>
              Accounts are active immediately. Passwords require at least 12 characters.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="create-user-name" className="field-label">
                Full name
              </label>
              <input
                ref={nameRef}
                id="create-user-name"
                type="text"
                className="field-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={creating}
                maxLength={120}
                aria-invalid={Boolean(createErrors.name)}
              />
              <p className="field-error">{createErrors.name || ""}</p>
            </div>

            <div>
              <label htmlFor="create-user-email" className="field-label">
                Company email
              </label>
              <input
                ref={emailRef}
                id="create-user-email"
                type="email"
                className="field-input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={creating}
                maxLength={254}
                aria-invalid={Boolean(createErrors.email)}
              />
              <p className="field-error">{createErrors.email || ""}</p>
            </div>

            <div>
              <label htmlFor="create-user-role" className="field-label">
                Role
              </label>
              <select
                id="create-user-role"
                className="field-select"
                value={role}
                onChange={(e) => setRole(e.target.value as "employee" | "support")}
                disabled={creating}
              >
                <option value="employee">Employee</option>
                <option value="support">Support staff</option>
              </select>
              <p className="field-hint">Administrator accounts are seeded separately.</p>
            </div>

            <div>
              <label htmlFor="create-user-password" className="field-label">
                Initial password
              </label>
              <input
                ref={passwordRef}
                id="create-user-password"
                type="password"
                autoComplete="new-password"
                className="field-input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={creating}
                maxLength={128}
                aria-invalid={Boolean(createErrors.password)}
              />
              <p className={createErrors.password ? "field-error" : "field-hint"}>
                {createErrors.password || "Minimum 12 characters."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-3">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={creating}
              onClick={() => setCreateOpen(false)}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={creating}>
              {creating ? "Creating…" : "Create account"}
            </button>
          </div>
        </form>
      )}

      <section className="plate-flat" aria-label="User filters">
        <form
          onSubmit={handleSearchSubmit}
          className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
        >
          <div className="md:col-span-5">
            <label htmlFor="users-search" className="field-label">
              Search name or email
            </label>
            <div className="flex gap-2">
              <input
                id="users-search"
                type="search"
                className="field-input"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search users…"
                maxLength={120}
              />
              <button type="submit" className="btn btn-primary shrink-0">
                <Search size={15} aria-hidden="true" />
                <span>Search</span>
              </button>
            </div>
          </div>

          <div className="md:col-span-3">
            <label htmlFor="users-role-filter" className="field-label">
              Role
            </label>
            <select
              id="users-role-filter"
              className="field-select"
              value={validRole || ""}
              onChange={(e) =>
                updateParams({ role: e.target.value || undefined, page: "1" })
              }
            >
              <option value="">All roles</option>
              <option value="employee">Employee</option>
              <option value="support">Support staff</option>
              <option value="admin">Administrator</option>
            </select>
          </div>

          <div className="md:col-span-3">
            <label htmlFor="users-status-filter" className="field-label">
              Account status
            </label>
            <select
              id="users-status-filter"
              className="field-select"
              value={validIsActive || ""}
              onChange={(e) =>
                updateParams({ isActive: e.target.value || undefined, page: "1" })
              }
            >
              <option value="">All accounts</option>
              <option value="true">Active</option>
              <option value="false">Deactivated</option>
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
            onClick={() => void loadUsers()}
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
          title={hasFilters ? "No matching accounts" : "No accounts found"}
          description="Adjust your search or role filters to view user records."
          action={
            hasFilters ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleResetFilters}
              >
                Clear filters
              </button>
            ) : undefined
          }
        />
      ) : (
        <div>
          <div className="spec-table-wrap">
            <table className="spec-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th className="col-hide-sm">Email</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th className="col-hide-sm">Created</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((account) => {
                  const isMutating = mutatingUserId === account.id;
                  const isConfirming = confirmDeactivateId === account.id;

                  return (
                    <tr key={account.id}>
                      <td>
                        <div className="font-medium">{account.name}</div>
                        <div className="text-xs md:hidden" style={{ color: "var(--color-muted)" }}>
                          {account.email}
                        </div>
                      </td>
                      <td className="col-hide-sm">{account.email}</td>
                      <td>{roleLabel(account.role)}</td>
                      <td>
                        <span
                          className={`status-tag ${
                            account.isActive ? "status-resolved" : "status-closed"
                          }`}
                        >
                          {account.isActive ? "Active" : "Deactivated"}
                        </span>
                      </td>
                      <td className="col-hide-sm num" style={{ color: "var(--color-muted)" }}>
                        {formatDate(account.createdAt)}
                      </td>
                      <td>
                        {account.role === "admin" ? (
                          <span className="text-xs" style={{ color: "var(--color-muted)" }}>
                            Protected
                          </span>
                        ) : account.isActive ? (
                          isConfirming ? (
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                disabled={isMutating}
                                onClick={() => void handleStatusToggle(account, false)}
                              >
                                {isMutating ? "Saving…" : "Confirm"}
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                disabled={isMutating}
                                onClick={() => setConfirmDeactivateId(null)}
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              disabled={isMutating}
                              onClick={() => setConfirmDeactivateId(account.id)}
                            >
                              Deactivate
                            </button>
                          )
                        ) : (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={isMutating}
                            onClick={() => void handleStatusToggle(account, true)}
                          >
                            {isMutating ? "Saving…" : "Reactivate"}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <PaginationControls
            page={data.page}
            pages={data.pages}
            total={data.total}
            itemLabel="accounts"
            onPageChange={(nextPage) => updateParams({ page: String(nextPage) })}
          />
        </div>
      )}
    </div>
  );
}
