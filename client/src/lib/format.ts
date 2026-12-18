import type { TicketStatus, UserRole } from "../types/api";

export function shortId(id: string | null | undefined, prefix = "IS"): string {
  if (!id) return "Unassigned";
  return `${prefix}-${id.slice(-6).toUpperCase()}`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
  }).format(date);
}

export function roleLabel(role: UserRole): string {
  switch (role) {
    case "admin":
      return "Administrator";
    case "support":
      return "Support staff";
    case "employee":
      return "Employee";
  }
}

export function statusClassName(status: TicketStatus): string {
  switch (status) {
    case "Open":
      return "status-tag status-open";
    case "Assigned":
      return "status-tag status-assigned";
    case "In Progress":
      return "status-tag status-in-progress";
    case "Resolved":
      return "status-tag status-resolved";
    case "Closed":
      return "status-tag status-closed";
  }
}
