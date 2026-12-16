import { versioned } from "../ui-version";
import { PdfList } from "./PdfList";

/** The PDF reports route: the classic list, or the redesigned one in the new view. */
export default versioned(PdfList, () => import("../ui-new/screens/healer/reports/PdfReportsScreen"));
