import { useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect, useEffectEvent } from "react";

/**
 * Leads people to the sign-in page, and back here afterwards. Not a `Navigate`: that would run
 * again as soon as the address changes, with the sign-in page itself as the way back.
 */
export function SignInRedirect() {
  const { href } = useLocation();
  const navigate = useNavigate();
  const redirect = useEffectEvent(
    () => void navigate({ to: "/sign-in", search: { next: href }, replace: true }),
  );
  useEffect(() => redirect(), []);
  return null;
}
