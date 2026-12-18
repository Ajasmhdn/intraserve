import { statusClassName } from "../lib/format";
import type { TicketStatus } from "../types/api";

export function StatusBadge({ status }: { status: TicketStatus }) {
  return <span className={statusClassName(status)}>{status}</span>;
}
