import { Outlet } from "react-router-dom";

/**
 * Pages opened without signing in. Each revamped public screen brings its own frame (the auth
 * layout, or the public page frame), so this shell adds nothing around them.
 */
export default function RevampPublicShell() {
  return <Outlet />;
}
