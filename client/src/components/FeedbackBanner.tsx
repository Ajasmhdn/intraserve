import { AlertCircle, CheckCircle2, X } from "lucide-react";

interface FeedbackBannerProps {
  kind: "error" | "success";
  message: string;
  onDismiss?: () => void;
}

export function FeedbackBanner({ kind, message, onDismiss }: FeedbackBannerProps) {
  const isError = kind === "error";

  return (
    <div
      className={`${isError ? "banner-error" : "banner-success"} flex items-start justify-between gap-3`}
      role={isError ? "alert" : "status"}
    >
      <div className="flex items-start gap-2.5">
        {isError ? (
          <AlertCircle size={18} className="shrink-0 mt-0.5" style={{ color: "var(--color-error)" }} aria-hidden="true" />
        ) : (
          <CheckCircle2 size={18} className="shrink-0 mt-0.5" style={{ color: "var(--color-success)" }} aria-hidden="true" />
        )}
        <p>{message}</p>
      </div>
      {onDismiss && (
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          aria-label="Dismiss message"
          onClick={onDismiss}
        >
          <X size={15} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
