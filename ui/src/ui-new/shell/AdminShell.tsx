import { useMyPermissions } from "../../hooks/useMyPermissions";
import { visibleNavItems } from "../../lib/adminAccess";
import { adminNavItems } from "../../config/adminNavItems";
import { useTranslation } from "react-i18next";
import { NewShell } from "./NewShell";

const GROUP_ORDER = ["", "Access", "Content"];

/** New-view chrome for the admin app (the routes under "/admin"). Same permission filtering as classic. */
export default function AdminShell() {
  const { t } = useTranslation("nav");
  const { data: permissions } = useMyPermissions();
  const items = visibleNavItems(permissions, adminNavItems);
  return (
    <NewShell items={items} groupOrder={GROUP_ORDER} sectionLabel={t("admin_section")} />
  );
}
