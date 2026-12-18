import { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { LogOut, Menu, Plus, Ticket, Users, LayoutDashboard, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { roleLabel } from "../lib/format";

export function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  if (!user) return null;

  const ticketsLabel =
    user.role === "admin"
      ? "All tickets"
      : user.role === "support"
        ? "Assigned queue"
        : "My tickets";

  const navItems = [
    { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { to: "/tickets", label: ticketsLabel, icon: Ticket },
    ...(user.role === "employee"
      ? [{ to: "/tickets/new", label: "New ticket", icon: Plus }]
      : []),
    ...(user.role === "admin"
      ? [{ to: "/users", label: "Users", icon: Users }]
      : []),
  ];

  async function handleLogout() {
    setSigningOut(true);
    try {
      await logout();
      navigate("/login", { replace: true });
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="container topbar-inner">
          <div className="flex items-center gap-6">
            <NavLink
              to="/dashboard"
              className="brand-mark"
              aria-label="IntraServe home"
              onClick={() => setMobileMenuOpen(false)}
            >
              <span className="brand-mark-badge" aria-hidden="true">
                IS
              </span>
              <span>IntraServe</span>
            </NavLink>

            <nav aria-label="Primary navigation" className="hidden md:flex nav-links">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink key={item.to} to={item.to} className="nav-link" end={item.to === "/tickets"}>
                    <Icon size={16} aria-hidden="true" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>
          </div>

          <div className="hidden md:flex items-center gap-4">
            <div className="text-right">
              <div className="text-sm font-medium leading-tight">{user.name}</div>
              <div className="text-xs" style={{ color: "var(--color-muted)" }}>
                {roleLabel(user.role)}
              </div>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void handleLogout()}
              disabled={signingOut}
            >
              <LogOut size={15} aria-hidden="true" />
              <span>{signingOut ? "Signing out…" : "Sign out"}</span>
            </button>
          </div>

          <button
            type="button"
            className="btn btn-secondary btn-sm md:hidden"
            aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((open) => !open)}
          >
            {mobileMenuOpen ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
          </button>
        </div>

        {mobileMenuOpen && (
          <div
            className="md:hidden container py-4"
            style={{ borderTop: "var(--rule-hair) solid var(--color-rule)" }}
          >
            <nav aria-label="Mobile navigation" className="flex flex-col gap-2">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className="nav-link"
                    end={item.to === "/tickets"}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <Icon size={16} aria-hidden="true" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>
            <div
              className="mt-4 pt-4 flex items-center justify-between gap-4"
              style={{ borderTop: "var(--rule-hair) solid var(--color-rule)" }}
            >
              <div>
                <div className="text-sm font-medium">{user.name}</div>
                <div className="text-xs" style={{ color: "var(--color-muted)" }}>
                  {roleLabel(user.role)}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void handleLogout()}
                disabled={signingOut}
              >
                <LogOut size={15} aria-hidden="true" />
                <span>{signingOut ? "Signing out…" : "Sign out"}</span>
              </button>
            </div>
          </div>
        )}
      </header>

      <main className="app-main">
        <div className="container">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
