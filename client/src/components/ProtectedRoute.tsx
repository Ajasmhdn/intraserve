import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import type { UserRole } from "../types/api";

interface ProtectedRouteProps {
  allowedRoles?: UserRole[];
}

export function ProtectedRoute({ allowedRoles }: ProtectedRouteProps) {
  const { user, status, justLoggedOut } = useAuth();
  const location = useLocation();

  if (status === "loading") {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="plate w-full max-w-md" role="status" aria-live="polite">
          <p className="text-sm font-medium">Verifying active session…</p>
          <div className="mt-3 skeleton-block h-4 w-3/4" />
          <div className="mt-2 skeleton-block h-4 w-1/2" />
        </div>
      </div>
    );
  }

  if (status === "unauthenticated" || !user) {
    return (
      <Navigate
        to="/login"
        state={justLoggedOut ? undefined : { from: location }}
        replace
      />
    );
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to="/dashboard" replace />;
  }

  return <Outlet />;
}
