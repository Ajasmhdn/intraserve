import { useRef, useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { ArrowLeft, Send } from "lucide-react";
import { FeedbackBanner } from "../components/FeedbackBanner";
import { useAuth } from "../context/AuthContext";
import { ApiClientError, ticketsApi } from "../lib/api";
import { TICKET_CATEGORIES, type TicketCategory } from "../types/api";

export function NewTicketPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const titleRef = useRef<HTMLInputElement>(null);
  const descriptionRef = useRef<HTMLTextAreaElement>(null);

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<TicketCategory>(TICKET_CATEGORIES[0]);
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ title?: string; description?: string }>({});

  if (user && user.role !== "employee") {
    return <Navigate to="/tickets" replace />;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);

    const trimmedTitle = title.trim();
    const trimmedDescription = description.trim();
    const nextErrors: { title?: string; description?: string } = {};

    if (trimmedTitle.length < 3 || trimmedTitle.length > 160) {
      nextErrors.title = "Title must be between 3 and 160 characters.";
    }
    if (trimmedDescription.length < 3 || trimmedDescription.length > 5000) {
      nextErrors.description = "Description must be between 3 and 5000 characters.";
    }

    setFieldErrors(nextErrors);
    if (nextErrors.title) {
      titleRef.current?.focus();
      return;
    }
    if (nextErrors.description) {
      descriptionRef.current?.focus();
      return;
    }

    setSubmitting(true);
    try {
      const created = await ticketsApi.create({
        title: trimmedTitle,
        category,
        description: trimmedDescription,
      });
      navigate(`/tickets/${created._id}`, {
        replace: true,
        state: { created: true },
      });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage("Could not create ticket. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-2">
        <Link to="/tickets" className="inline-flex items-center gap-1.5 text-sm font-medium hover:underline">
          <ArrowLeft size={15} aria-hidden="true" />
          <span>Back to my tickets</span>
        </Link>
        <h1>Submit a service request</h1>
        <p className="text-sm" style={{ color: "var(--color-muted)" }}>
          Provide clear details so an administrator can assign your request to the right support
          specialist.
        </p>
      </div>

      {errorMessage && (
        <FeedbackBanner
          kind="error"
          message={errorMessage}
          onDismiss={() => setErrorMessage(null)}
        />
      )}

      <form onSubmit={(e) => void handleSubmit(e)} noValidate className="plate space-y-5">
        <div>
          <label htmlFor="ticket-title" className="field-label">
            Subject
          </label>
          <input
            ref={titleRef}
            id="ticket-title"
            name="title"
            type="text"
            className="field-input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={160}
            disabled={submitting}
            aria-invalid={Boolean(fieldErrors.title)}
            aria-describedby="ticket-title-help"
            placeholder="Example: VPN access failure on engineering laptop"
          />
          <div id="ticket-title-help" className="flex items-center justify-between gap-2">
            <p className={fieldErrors.title ? "field-error" : "field-hint"}>
              {fieldErrors.title || "3 to 160 characters."}
            </p>
            <span className="field-hint num">{title.trim().length}/160</span>
          </div>
        </div>

        <div>
          <label htmlFor="ticket-category" className="field-label">
            Department category
          </label>
          <select
            id="ticket-category"
            name="category"
            className="field-select"
            value={category}
            onChange={(e) => setCategory(e.target.value as TicketCategory)}
            disabled={submitting}
          >
            {TICKET_CATEGORIES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
          <p className="field-hint">Select the team best suited to resolve this request.</p>
        </div>

        <div>
          <label htmlFor="ticket-description" className="field-label">
            Description
          </label>
          <textarea
            ref={descriptionRef}
            id="ticket-description"
            name="description"
            className="field-textarea"
            rows={6}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={5000}
            disabled={submitting}
            aria-invalid={Boolean(fieldErrors.description)}
            aria-describedby="ticket-description-help"
            placeholder="Describe what happened, affected systems, and any urgency or error messages."
          />
          <div id="ticket-description-help" className="flex items-center justify-between gap-2">
            <p className={fieldErrors.description ? "field-error" : "field-hint"}>
              {fieldErrors.description || "3 to 5000 characters."}
            </p>
            <span className="field-hint num">{description.trim().length}/5000</span>
          </div>
        </div>

        <div className="pt-2 flex flex-wrap items-center justify-end gap-3">
          <Link to="/tickets" className="btn btn-secondary">
            Cancel
          </Link>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            <Send size={15} aria-hidden="true" />
            <span>{submitting ? "Submitting…" : "Submit ticket"}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
