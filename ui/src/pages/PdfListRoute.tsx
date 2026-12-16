import { versioned } from "../ui-version";
import { PdfList } from "./PdfList";

/** The PDF reports route: the classic list, or the redesigned one in the new view. */
const PdfListRoute = versioned(PdfList, () => import("../ui-new/screens/healer/reports/PdfReportsScreen"));
export default PdfListRoute;
