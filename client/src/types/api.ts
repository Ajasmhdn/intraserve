export type UserRole = "employee" | "support" | "admin";

export const TICKET_CATEGORIES = [
  "IT Support",
  "Human Resources",
  "Administration",
  "Infrastructure and Maintenance",
  "Finance",
  "General Requests",
] as const;

export type TicketCategory = (typeof TICKET_CATEGORIES)[number];

export const TICKET_STATUSES = [
  "Open",
  "Assigned",
  "In Progress",
  "Resolved",
  "Closed",
] as const;

export type TicketStatus = (typeof TICKET_STATUSES)[number];

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

export interface SafeUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  deactivatedAt: string | null;
}

export interface StatusHistoryEntry {
  from: TicketStatus | null;
  to: TicketStatus;
  actor: string;
  at: string;
  reason?: string | null;
}

export interface AssignmentHistoryEntry {
  from: string | null;
  to: string;
  actor: string;
  at: string;
}

export interface Ticket {
  _id: string;
  title: string;
  description: string;
  category: TicketCategory;
  status: TicketStatus;
  owner: string;
  assignee: string | null;
  statusHistory: StatusHistoryEntry[];
  assignmentHistory: AssignmentHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface TicketComment {
  _id: string;
  ticket: string;
  author: string;
  body: string;
  createdAt: string;
  updatedAt: string;
}

export interface DashboardStats {
  total: number;
  byStatus: Record<TicketStatus, number>;
}

export interface PaginatedResult<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
  pages: number;
}

export interface ApiErrorBody {
  error?: {
    code?: string;
    message?: string;
  };
}
