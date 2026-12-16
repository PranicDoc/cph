import { versioned } from "../ui-version";
import Patients from "./Patients";

/** The patients route: the classic directory, or the redesigned one in the new view. */
export default versioned(Patients, () => import("../ui-new/screens/healer/patients/PatientsScreen"));
