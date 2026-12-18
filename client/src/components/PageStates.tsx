import type { ReactNode } from "react";

export function LoadingRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="plate-flat space-y-3" role="status" aria-label="Loading records">
      {Array.from({ length: rows }, (_, idx) => (
        <div
          key={idx}
          className="grid grid-cols-12 gap-4 py-2"
          style={{ borderBottom: "var(--rule-hair) solid var(--color-rule)" }}
        >
          <div className="col-span-2 skeleton-block h-5" />
          <div className="col-span-5 skeleton-block h-5" />
          <div className="col-span-3 skeleton-block h-5" />
          <div className="col-span-2 skeleton-block h-5" />
        </div>
      ))}
    </div>
  );
}

interface EmptyStateProps {
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <div className="plate-flat py-10 px-6 flex flex-col items-start gap-3">
      <h2 className="text-lg">{title}</h2>
      <p className="text-sm" style={{ color: "var(--color-muted)" }}>
        {description}
      </p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
