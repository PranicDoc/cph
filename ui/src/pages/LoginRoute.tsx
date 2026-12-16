import { versioned } from "../ui-version";
import Login from "./Login";

/** The sign-in route: the classic page, or the redesigned one in the new view. */
const LoginRoute = versioned(Login, () => import("../ui-new/screens/auth/SignInScreen"));
export default LoginRoute;
