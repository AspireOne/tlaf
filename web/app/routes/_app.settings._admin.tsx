import { createFileRoute, Navigate, Outlet } from "@tanstack/react-router";

import { $api } from "@/shared/api/client";

/** Settings that apply to everybody. The server refuses them to others too. */
export const Route = createFileRoute("/_app/settings/_admin")({ component: AdminLayout });

function AdminLayout() {
  const { data: user } = $api.useQuery("get", "/api/me");
  if (user == null) return null;
  return user.isAdmin ? <Outlet /> : <Navigate to="/settings/account" replace />;
}
