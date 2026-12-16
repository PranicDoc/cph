import { versioned } from "../ui-version";
import Patients from "./Patients";

/** The patients route: the classic directory, or the redesigned one in the new view. */
const PatientsRoute = versioned(Patients, () => import("../ui-new/screens/healer/patients/PatientsScreen"));
export default PatientsRoute;
