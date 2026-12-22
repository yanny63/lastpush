import { Navigate, Outlet } from "react-router-dom";
import useUser from "../contexts/userContext";

export function AuthGuard() {
  const { user, checkingUser } = useUser()

  if (checkingUser) return <p role="status">Sprawdzanie sesji…</p>

  if (!user) {
    return <Navigate to={"/login"} replace />
  }

  return <Outlet />
}

export function GuestGuard() {
  const { user, checkingUser } = useUser()

  if (checkingUser) return <p role="status">Sprawdzanie sesji…</p>

  if (user) {
    return <Navigate to={"/"} />
  }

  return <Outlet />
}