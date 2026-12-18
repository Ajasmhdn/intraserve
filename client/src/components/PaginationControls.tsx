import { ChevronLeft, ChevronRight } from "lucide-react";

interface PaginationControlsProps {
  page: number;
  pages: number;
  total: number;
  onPageChange: (nextPage: number) => void;
  itemLabel?: string;
}

export function PaginationControls({
  page,
  pages,
  total,
  onPageChange,
  itemLabel = "items",
}: PaginationControlsProps) {
  const safePages = Math.max(1, pages);

  return (
    <div
      className="flex flex-wrap items-center justify-between gap-4 py-4"
      style={{ borderTop: "var(--rule-hair) solid var(--color-rule)" }}
    >
      <p className="text-sm" style={{ color: "var(--color-muted)" }}>
        Page <span className="num font-medium" style={{ color: "var(--color-ink)" }}>{page}</span> of{" "}
        <span className="num font-medium" style={{ color: "var(--color-ink)" }}>{safePages}</span>{" "}
        (<span className="num">{total}</span> {itemLabel})
      </p>

      <div className="flex items-center gap-2">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft size={16} aria-hidden="true" />
          <span>Previous</span>
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={page >= safePages}
          onClick={() => onPageChange(page + 1)}
        >
          <span>Next</span>
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
