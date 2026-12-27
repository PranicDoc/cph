import { Navigate } from "react-router-dom";

/** Stands in for a page only the new look has: the current look goes home instead. */
export default function ToHome() {
  return <Navigate to="/" replace />;
}
