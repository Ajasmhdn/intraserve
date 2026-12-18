import { useRef, useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { FeedbackBanner } from "../components/FeedbackBanner";
import { useAuth } from "../context/AuthContext";
import { ApiClientError } from "../lib/api";

export function LoginPage() {
  const { status, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});

  if (status === "authenticated") {
    const redirectTo =
      (location.state as { from?: { pathname?: string } } | null)?.from?.pathname ||
      "/dashboard";
    return <Navigate to={redirectTo} replace />;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);

    const nextErrors: { email?: string; password?: string } = {};
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      nextErrors.email = "Enter a valid company email address.";
    }
    if (!password) {
      nextErrors.password = "Enter your password.";
    }

    setFieldErrors(nextErrors);
    if (nextErrors.email) {
      emailRef.current?.focus();
      return;
    }
    if (nextErrors.password) {
      passwordRef.current?.focus();
      return;
    }

    setSubmitting(true);
    try {
      await login(trimmedEmail, password);
      const redirectTo =
        (location.state as { from?: { pathname?: string } } | null)?.from?.pathname ||
        "/dashboard";
      navigate(redirectTo, { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage("Sign-in failed. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="container topbar-inner">
          <div className="brand-mark">
            <span className="brand-mark-badge" aria-hidden="true">
              IS
            </span>
            <span>IntraServe</span>
          </div>
          <span className="text-sm" style={{ color: "var(--color-muted)" }}>
            Internal Service Platform
          </span>
        </div>
      </header>

      <main className="app-main flex items-center">
        <div className="container">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <section className="lg:col-span-6 space-y-6">
              <h1>Internal service requests, tracked end to end.</h1>
              <p className="lead" style={{ color: "var(--color-ink-2)" }}>
                Submit internal issues, coordinate support assignments, and audit every status
                transition from one workspace.
              </p>

              <div
                className="pt-6 space-y-4"
                style={{ borderTop: "var(--rule-bar) solid var(--color-ink)" }}
              >
                <h2 className="text-base">Role workspaces</h2>
                <dl className="space-y-3 text-sm">
                  <div
                    className="pb-3"
                    style={{ borderBottom: "var(--rule-hair) solid var(--color-rule)" }}
                  >
                    <dt className="font-medium">Employees</dt>
                    <dd style={{ color: "var(--color-muted)" }}>
                      Create service tickets, follow progress, collaborate in comments, and close or
                      reopen resolved requests.
                    </dd>
                  </div>
                  <div
                    className="pb-3"
                    style={{ borderBottom: "var(--rule-hair) solid var(--color-rule)" }}
                  >
                    <dt className="font-medium">Support staff</dt>
                    <dd style={{ color: "var(--color-muted)" }}>
                      Work through assigned queues, transition active tickets to resolution, and
                      record updates.
                    </dd>
                  </div>
                  <div>
                    <dt className="font-medium">Administrators</dt>
                    <dd style={{ color: "var(--color-muted)" }}>
                      Triage incoming tickets to support staff and provision or deactivate internal
                      accounts.
                    </dd>
                  </div>
                </dl>
              </div>
            </section>

            <section className="lg:col-span-5 lg:col-start-8">
              <div className="plate space-y-6">
                <div className="space-y-1">
                  <h2>Sign in to IntraServe</h2>
                  <p className="text-sm" style={{ color: "var(--color-muted)" }}>
                    Access is restricted to active company accounts provisioned by an administrator.
                  </p>
                </div>

                {errorMessage && (
                  <FeedbackBanner
                    kind="error"
                    message={errorMessage}
                    onDismiss={() => setErrorMessage(null)}
                  />
                )}

                <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
                  <div>
                    <label htmlFor="login-email" className="field-label">
                      Work email
                    </label>
                    <input
                      ref={emailRef}
                      id="login-email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      className="field-input"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      disabled={submitting}
                      aria-invalid={Boolean(fieldErrors.email)}
                      aria-describedby={fieldErrors.email ? "login-email-error" : undefined}
                      placeholder="name@company.internal"
                    />
                    <p id="login-email-error" className="field-error">
                      {fieldErrors.email || ""}
                    </p>
                  </div>

                  <div>
                    <label htmlFor="login-password" className="field-label">
                      Password
                    </label>
                    <input
                      ref={passwordRef}
                      id="login-password"
                      name="password"
                      type="password"
                      autoComplete="current-password"
                      className="field-input"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      disabled={submitting}
                      aria-invalid={Boolean(fieldErrors.password)}
                      aria-describedby={fieldErrors.password ? "login-password-error" : undefined}
                    />
                    <p id="login-password-error" className="field-error">
                      {fieldErrors.password || ""}
                    </p>
                  </div>

                  <button
                    type="submit"
                    className="btn btn-primary w-full justify-between"
                    disabled={submitting}
                  >
                    <span>{submitting ? "Signing in…" : "Sign in"}</span>
                    <ArrowRight size={16} aria-hidden="true" />
                  </button>
                </form>

                <div
                  className="pt-4 flex items-start gap-2.5 text-xs"
                  style={{
                    borderTop: "var(--rule-hair) solid var(--color-rule)",
                    color: "var(--color-muted)",
                  }}
                >
                  <ShieldCheck size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
                  <p>
                    Sessions use HTTP-only cookies and CSRF protection. Need an account? Contact your
                    system administrator.
                  </p>
                </div>
              </div>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
