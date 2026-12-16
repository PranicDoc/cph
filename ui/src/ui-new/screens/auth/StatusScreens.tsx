import { useLocation } from "react-router-dom";
import { StatusScreen } from "../shared/StatusScreen";

export function NotFoundScreen() {
  return <StatusScreen variant="notFound" />;
}

export function ForbiddenScreen() {
  return <StatusScreen variant="forbidden" />;
}

/** Where an expired or used feedback link lands, with the server's reason when it gave one. */
export function UnauthorizedScreen() {
  const location = useLocation();
  const error = (location.state as { error?: unknown } | null)?.error;
  return <StatusScreen variant="expired" error={error} />;
}
