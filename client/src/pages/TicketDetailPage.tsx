import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import {
  ArrowLeft,
  CheckCircle2,
  MessageSquarePlus,
  Play,
  RefreshCw,
  RotateCcw,
  UserCheck,
} from "lucide-react";
import { FeedbackBanner } from "../components/FeedbackBanner";
import { LoadingRows } from "../components/PageStates";
import { StatusBadge } from "../components/StatusBadge";
import { useAuth } from "../context/AuthContext";
import { ApiClientError, ticketsApi, usersApi } from "../lib/api";
import { formatDateTime, shortId } from "../lib/format";
import type { SafeUser, Ticket, TicketComment } from "../types/api";

export function TicketDetailPage() {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const { user } = useAuth();

  const reopenInputRef = useRef<HTMLTextAreaElement>(null);
  const commentInputRef = useRef<HTMLTextAreaElement>(null);

  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [comments, setComments] = useState<TicketComment[]>([]);
  const [supportUsers, setSupportUsers] = useState<SafeUser[]>([]);
  const [userLookup, setUserLookup] = useState<Record<string, SafeUser>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [actionFeedback, setActionFeedback] = useState<{
    kind: "success" | "error";
    message: string;
  } | null>(
    (location.state as { created?: boolean } | null)?.created
      ? { kind: "success", message: "Ticket created and recorded in the queue." }
      : null,
  );

  // Admin assignment state
  const [selectedAssigneeId, setSelectedAssigneeId] = useState("");
  const [assigning, setAssigning] = useState(false);

  // Transition state (support + employee)
  const [transitioning, setTransitioning] = useState(false);
  const [reopenOpen, setReopenOpen] = useState(false);
  const [reopenReason, setReopenReason] = useState("");
  const [reopenError, setReopenError] = useState<string | null>(null);

  // Comment state
  const [commentBody, setCommentBody] = useState("");
  const [commentError, setCommentError] = useState<string | null>(null);
  const [postingComment, setPostingComment] = useState(false);

  const loadTicketData = useCallback(async () => {
    if (!id || !user) return;
    setLoading(true);
    setLoadError(null);
    try {
      const [ticketRes, commentsRes] = await Promise.all([
        ticketsApi.getById(id),
        ticketsApi.listComments(id),
      ]);
      setTicket(ticketRes);
      setComments(commentsRes);
      setSelectedAssigneeId(ticketRes.assignee || "");

      if (user.role === "admin") {
        const [allUsersRes, activeSupportRes] = await Promise.all([
          usersApi.list({ page: 1, limit: 100 }).catch(() => null),
          usersApi
            .list({ page: 1, limit: 100, role: "support", isActive: "true" })
            .catch(() => null),
        ]);
        const lookup: Record<string, SafeUser> = {};
        if (allUsersRes) {
          for (const item of allUsersRes.items) lookup[item.id] = item;
        }
        if (activeSupportRes) {
          for (const item of activeSupportRes.items) lookup[item.id] = item;
          setSupportUsers(activeSupportRes.items);
        }
        setUserLookup(lookup);
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        setLoadError(err.message);
      } else {
        setLoadError("Unable to load ticket details.");
      }
    } finally {
      setLoading(false);
    }
  }, [id, user]);

  useEffect(() => {
    void loadTicketData();
  }, [loadTicketData]);

  const sortedStatusHistory = useMemo(() => {
    if (!ticket) return [];
    return [...ticket.statusHistory].reverse();
  }, [ticket]);

  const sortedAssignmentHistory = useMemo(() => {
    if (!ticket) return [];
    return [...ticket.assignmentHistory].reverse();
  }, [ticket]);

  if (!user) return null;

  function resolveActorLabel(actorId: string | null | undefined): string {
    if (!actorId) return "Unassigned";
    if (actorId === user?.id) return `${user.name} (You)`;
    const found = userLookup[actorId];
    if (found) return `${found.name} (${found.email})`;
    return shortId(actorId, "USR");
  }

  async function handleAssign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ticket || !selectedAssigneeId) return;
    setAssigning(true);
    setActionFeedback(null);
    try {
      const updated = await ticketsApi.assign(ticket._id, selectedAssigneeId);
      setTicket(updated);
      setActionFeedback({
        kind: "success",
        message: `Ticket assigned to ${resolveActorLabel(selectedAssigneeId)}.`,
      });
    } catch (err) {
      setActionFeedback({
        kind: "error",
        message:
          err instanceof ApiClientError
            ? err.message
            : "Could not update ticket assignment.",
      });
    } finally {
      setAssigning(false);
    }
  }

  async function handleStatusTransition(
    nextStatus: "In Progress" | "Resolved" | "Closed",
    reason?: string,
  ) {
    if (!ticket) return;
    setTransitioning(true);
    setActionFeedback(null);
    try {
      const updated = await ticketsApi.transitionStatus(ticket._id, {
        status: nextStatus,
        ...(reason ? { reason } : {}),
      });
      setTicket(updated);
      setReopenOpen(false);
      setReopenReason("");
      setReopenError(null);
      setActionFeedback({
        kind: "success",
        message: `Ticket status updated to ${updated.status}.`,
      });
    } catch (err) {
      setActionFeedback({
        kind: "error",
        message:
          err instanceof ApiClientError
            ? err.message
            : "Could not update ticket status.",
      });
    } finally {
      setTransitioning(false);
    }
  }

  async function handleReopenSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = reopenReason.trim();
    if (trimmed.length < 3 || trimmed.length > 1000) {
      setReopenError("Please provide a reopen reason (3 to 1000 characters).");
      reopenInputRef.current?.focus();
      return;
    }
    setReopenError(null);
    await handleStatusTransition("In Progress", trimmed);
  }

  async function handleCommentSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ticket) return;
    const trimmed = commentBody.trim();
    if (trimmed.length < 1 || trimmed.length > 2000) {
      setCommentError("Comment must be between 1 and 2000 characters.");
      commentInputRef.current?.focus();
      return;
    }
    setCommentError(null);
    setPostingComment(true);
    setActionFeedback(null);
    try {
      const created = await ticketsApi.addComment(ticket._id, trimmed);
      setComments((prev) => [...prev, created]);
      setCommentBody("");
      setActionFeedback({ kind: "success", message: "Comment added." });
    } catch (err) {
      setActionFeedback({
        kind: "error",
        message:
          err instanceof ApiClientError ? err.message : "Could not add comment.",
      });
    } finally {
      setPostingComment(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <Link to="/tickets" className="inline-flex items-center gap-1.5 text-sm font-medium hover:underline">
          <ArrowLeft size={15} aria-hidden="true" />
          <span>Back to tickets</span>
        </Link>
        <LoadingRows rows={5} />
      </div>
    );
  }

  if (loadError || !ticket) {
    return (
      <div className="space-y-4">
        <Link to="/tickets" className="inline-flex items-center gap-1.5 text-sm font-medium hover:underline">
          <ArrowLeft size={15} aria-hidden="true" />
          <span>Back to tickets</span>
        </Link>
        <FeedbackBanner
          kind="error"
          message={loadError || "Ticket could not be found."}
        />
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => void loadTicketData()}
        >
          <RefreshCw size={15} aria-hidden="true" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  const isAdminAssignable =
    user.role === "admin" &&
    ticket.status !== "Resolved" &&
    ticket.status !== "Closed";

  const canSupportStart =
    user.role === "support" &&
    ticket.assignee === user.id &&
    ticket.status === "Assigned";

  const canSupportResolve =
    user.role === "support" &&
    ticket.assignee === user.id &&
    ticket.status === "In Progress";

  const canEmployeeResolveActions =
    user.role === "employee" &&
    ticket.owner === user.id &&
    ticket.status === "Resolved";

  const canComment = user.role === "employee" || user.role === "support";

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Link to="/tickets" className="inline-flex items-center gap-1.5 text-sm font-medium hover:underline">
          <ArrowLeft size={15} aria-hidden="true" />
          <span>Back to tickets</span>
        </Link>

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-3">
              <span className="spec-code">{shortId(ticket._id, "TKT")}</span>
              <StatusBadge status={ticket.status} />
              <span className="text-sm" style={{ color: "var(--color-muted)" }}>
                {ticket.category}
              </span>
            </div>
            <h1>{ticket.title}</h1>
          </div>
        </div>
      </div>

      {actionFeedback && (
        <FeedbackBanner
          kind={actionFeedback.kind}
          message={actionFeedback.message}
          onDismiss={() => setActionFeedback(null)}
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-8 space-y-8">
          <section className="plate space-y-4">
            <h2>Request specification</h2>
            <p className="whitespace-pre-wrap text-base leading-relaxed">
              {ticket.description}
            </p>
          </section>

          <section className="plate-flat space-y-5" aria-label="Ticket comments">
            <div className="flex items-center justify-between gap-4">
              <h2>Discussion thread</h2>
              <span className="spec-code num">
                {comments.length === 1 ? "1 entry" : `${comments.length} entries`}
              </span>
            </div>

            {comments.length === 0 ? (
              <div className="well text-sm" style={{ color: "var(--color-muted)" }}>
                No comments have been added to this ticket yet.
              </div>
            ) : (
              <ol className="space-y-3">
                {comments.map((comment) => {
                  const isOwnComment = comment.author === user.id;
                  return (
                    <li
                      key={comment._id}
                      className="p-4"
                      style={{
                        backgroundColor: isOwnComment
                          ? "var(--color-paper)"
                          : "var(--color-plate)",
                        border: "var(--rule-hair) solid var(--color-rule)",
                      }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                        <span className="text-sm font-medium">
                          {resolveActorLabel(comment.author)}
                        </span>
                        <time
                          dateTime={comment.createdAt}
                          className="text-xs num"
                          style={{ color: "var(--color-muted)" }}
                        >
                          {formatDateTime(comment.createdAt)}
                        </time>
                      </div>
                      <p className="text-sm whitespace-pre-wrap">{comment.body}</p>
                    </li>
                  );
                })}
              </ol>
            )}

            {canComment ? (
              <form
                onSubmit={(e) => void handleCommentSubmit(e)}
                noValidate
                className="pt-4 space-y-3"
                style={{ borderTop: "var(--rule-hair) solid var(--color-rule)" }}
              >
                <div>
                  <label htmlFor="comment-body" className="field-label">
                    Add a comment
                  </label>
                  <textarea
                    ref={commentInputRef}
                    id="comment-body"
                    name="body"
                    className="field-textarea"
                    rows={3}
                    maxLength={2000}
                    value={commentBody}
                    onChange={(e) => setCommentBody(e.target.value)}
                    disabled={postingComment}
                    placeholder="Share diagnostic notes, clarifications, or resolution updates…"
                    aria-invalid={Boolean(commentError)}
                    aria-describedby="comment-body-help"
                  />
                  <div id="comment-body-help" className="flex items-center justify-between gap-2">
                    <p className={commentError ? "field-error" : "field-hint"}>
                      {commentError || "1 to 2000 characters."}
                    </p>
                    <span className="field-hint num">{commentBody.trim().length}/2000</span>
                  </div>
                </div>
                <div className="flex justify-end">
                  <button type="submit" className="btn btn-primary" disabled={postingComment}>
                    <MessageSquarePlus size={15} aria-hidden="true" />
                    <span>{postingComment ? "Posting…" : "Post comment"}</span>
                  </button>
                </div>
              </form>
            ) : (
              <p
                className="pt-4 text-xs"
                style={{
                  borderTop: "var(--rule-hair) solid var(--color-rule)",
                  color: "var(--color-muted)",
                }}
              >
                Administrators have read-only visibility into ticket comments.
              </p>
            )}
          </section>

          <section className="grid grid-cols-1 md:grid-cols-2 gap-6" aria-label="Audit trail">
            <div className="plate-flat space-y-3">
              <h2>Status history</h2>
              {sortedStatusHistory.length === 0 ? (
                <p className="text-sm" style={{ color: "var(--color-muted)" }}>
                  No status transitions recorded.
                </p>
              ) : (
                <ol className="space-y-3">
                  {sortedStatusHistory.map((entry, idx) => (
                    <li
                      key={`${entry.at}-${idx}`}
                      className="pb-3 text-sm"
                      style={{
                        borderBottom:
                          idx < sortedStatusHistory.length - 1
                            ? "var(--rule-hair) solid var(--color-rule)"
                            : "none",
                      }}
                    >
                      <div className="font-medium">
                        {entry.from ? `${entry.from} -> ${entry.to}` : `Created as ${entry.to}`}
                      </div>
                      <div className="text-xs mt-1" style={{ color: "var(--color-muted)" }}>
                        By {resolveActorLabel(entry.actor)} on{" "}
                        <span className="num">{formatDateTime(entry.at)}</span>
                      </div>
                      {entry.reason && (
                        <div className="well mt-2 text-xs">
                          <span className="font-medium">Reopen reason: </span>
                          {entry.reason}
                        </div>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </div>

            <div className="plate-flat space-y-3">
              <h2>Assignment history</h2>
              {sortedAssignmentHistory.length === 0 ? (
                <p className="text-sm" style={{ color: "var(--color-muted)" }}>
                  Ticket has not been assigned yet.
                </p>
              ) : (
                <ol className="space-y-3">
                  {sortedAssignmentHistory.map((entry, idx) => (
                    <li
                      key={`${entry.at}-${idx}`}
                      className="pb-3 text-sm"
                      style={{
                        borderBottom:
                          idx < sortedAssignmentHistory.length - 1
                            ? "var(--rule-hair) solid var(--color-rule)"
                            : "none",
                      }}
                    >
                      <div className="font-medium">
                        {entry.from
                          ? `${resolveActorLabel(entry.from)} -> ${resolveActorLabel(entry.to)}`
                          : `Assigned to ${resolveActorLabel(entry.to)}`}
                      </div>
                      <div className="text-xs mt-1" style={{ color: "var(--color-muted)" }}>
                        By {resolveActorLabel(entry.actor)} on{" "}
                        <span className="num">{formatDateTime(entry.at)}</span>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </section>
        </div>

        <aside className="lg:col-span-4 space-y-6">
          <div className="plate space-y-4">
            <h2>Ticket record</h2>
            <dl className="space-y-3 text-sm">
              <div
                className="pb-2.5"
                style={{ borderBottom: "var(--rule-hair) solid var(--color-rule)" }}
              >
                <dt className="text-xs font-medium" style={{ color: "var(--color-muted)" }}>
                  Status
                </dt>
                <dd className="mt-1">
                  <StatusBadge status={ticket.status} />
                </dd>
              </div>

              <div
                className="pb-2.5"
                style={{ borderBottom: "var(--rule-hair) solid var(--color-rule)" }}
              >
                <dt className="text-xs font-medium" style={{ color: "var(--color-muted)" }}>
                  Submitted by
                </dt>
                <dd className="mt-0.5 font-medium">{resolveActorLabel(ticket.owner)}</dd>
              </div>

              <div
                className="pb-2.5"
                style={{ borderBottom: "var(--rule-hair) solid var(--color-rule)" }}
              >
                <dt className="text-xs font-medium" style={{ color: "var(--color-muted)" }}>
                  Current assignee
                </dt>
                <dd className="mt-0.5 font-medium">
                  {ticket.assignee ? resolveActorLabel(ticket.assignee) : "Unassigned"}
                </dd>
              </div>

              <div
                className="pb-2.5"
                style={{ borderBottom: "var(--rule-hair) solid var(--color-rule)" }}
              >
                <dt className="text-xs font-medium" style={{ color: "var(--color-muted)" }}>
                  Created
                </dt>
                <dd className="mt-0.5 num">{formatDateTime(ticket.createdAt)}</dd>
              </div>

              <div>
                <dt className="text-xs font-medium" style={{ color: "var(--color-muted)" }}>
                  Last updated
                </dt>
                <dd className="mt-0.5 num">{formatDateTime(ticket.updatedAt)}</dd>
              </div>
            </dl>
          </div>

          <div className="plate-flat space-y-4">
            <h2>Workflow actions</h2>

            {user.role === "admin" && (
              <>
                {isAdminAssignable ? (
                  supportUsers.length === 0 ? (
                    <div className="space-y-3 text-sm">
                      <p style={{ color: "var(--color-muted)" }}>
                        No active support staff accounts are available for assignment.
                      </p>
                      <Link to="/users" className="btn btn-secondary btn-sm">
                        Provision support staff
                      </Link>
                    </div>
                  ) : (
                    <form onSubmit={(e) => void handleAssign(e)} className="space-y-3">
                      <div>
                        <label htmlFor="assign-support-select" className="field-label">
                          {ticket.assignee ? "Reassign support specialist" : "Assign support specialist"}
                        </label>
                        <select
                          id="assign-support-select"
                          className="field-select"
                          value={selectedAssigneeId}
                          onChange={(e) => setSelectedAssigneeId(e.target.value)}
                          disabled={assigning}
                        >
                          <option value="">Select active support staff…</option>
                          {supportUsers.map((member) => (
                            <option key={member.id} value={member.id}>
                              {member.name} ({member.email})
                            </option>
                          ))}
                        </select>
                      </div>
                      <button
                        type="submit"
                        className="btn btn-primary w-full"
                        disabled={assigning || !selectedAssigneeId}
                      >
                        <UserCheck size={15} aria-hidden="true" />
                        <span>
                          {assigning
                            ? "Saving assignment…"
                            : ticket.assignee
                              ? "Reassign ticket"
                              : "Assign ticket"}
                        </span>
                      </button>
                    </form>
                  )
                ) : (
                  <p className="text-sm" style={{ color: "var(--color-muted)" }}>
                    Tickets in {ticket.status} status cannot be reassigned.
                  </p>
                )}
                <p
                  className="pt-3 text-xs"
                  style={{
                    borderTop: "var(--rule-hair) solid var(--color-rule)",
                    color: "var(--color-muted)",
                  }}
                >
                  Administrators assign tickets only; support staff and ticket owners manage status
                  transitions.
                </p>
              </>
            )}

            {user.role === "support" && (
              <>
                {canSupportStart && (
                  <button
                    type="button"
                    className="btn btn-primary w-full"
                    disabled={transitioning}
                    onClick={() => void handleStatusTransition("In Progress")}
                  >
                    <Play size={15} aria-hidden="true" />
                    <span>{transitioning ? "Updating…" : "Start progress"}</span>
                  </button>
                )}
                {canSupportResolve && (
                  <button
                    type="button"
                    className="btn btn-primary w-full"
                    disabled={transitioning}
                    onClick={() => void handleStatusTransition("Resolved")}
                  >
                    <CheckCircle2 size={15} aria-hidden="true" />
                    <span>{transitioning ? "Updating…" : "Mark resolved"}</span>
                  </button>
                )}
                {!canSupportStart && !canSupportResolve && (
                  <p className="text-sm" style={{ color: "var(--color-muted)" }}>
                    No support status transitions are available while the ticket is {ticket.status}.
                  </p>
                )}
              </>
            )}

            {user.role === "employee" && (
              <>
                {canEmployeeResolveActions ? (
                  <div className="space-y-3">
                    <button
                      type="button"
                      className="btn btn-primary w-full"
                      disabled={transitioning}
                      onClick={() => void handleStatusTransition("Closed")}
                    >
                      <CheckCircle2 size={15} aria-hidden="true" />
                      <span>{transitioning ? "Closing…" : "Confirm and close ticket"}</span>
                    </button>

                    {!reopenOpen ? (
                      <button
                        type="button"
                        className="btn btn-secondary w-full"
                        disabled={transitioning}
                        onClick={() => setReopenOpen(true)}
                      >
                        <RotateCcw size={15} aria-hidden="true" />
                        <span>Reopen ticket</span>
                      </button>
                    ) : (
                      <form
                        onSubmit={(e) => void handleReopenSubmit(e)}
                        noValidate
                        className="well space-y-3"
                      >
                        <div>
                          <label htmlFor="reopen-reason" className="field-label">
                            Reason for reopening
                          </label>
                          <textarea
                            ref={reopenInputRef}
                            id="reopen-reason"
                            className="field-textarea"
                            rows={3}
                            maxLength={1000}
                            value={reopenReason}
                            onChange={(e) => setReopenReason(e.target.value)}
                            disabled={transitioning}
                            placeholder="Explain what remains unresolved…"
                            aria-invalid={Boolean(reopenError)}
                          />
                          <p className={reopenError ? "field-error" : "field-hint"}>
                            {reopenError || "Mandatory (3 to 1000 characters)."}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="submit"
                            className="btn btn-primary btn-sm"
                            disabled={transitioning}
                          >
                            {transitioning ? "Reopening…" : "Confirm reopen"}
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={transitioning}
                            onClick={() => {
                              setReopenOpen(false);
                              setReopenError(null);
                            }}
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                ) : (
                  <p className="text-sm" style={{ color: "var(--color-muted)" }}>
                    {ticket.status === "Closed"
                      ? "This ticket has been closed."
                      : "You can close or reopen this ticket once support marks it Resolved."}
                  </p>
                )}
              </>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
