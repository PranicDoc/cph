import { useElevation, type ElevatableResource } from "@/hooks/useElevation";
import { useCan } from "@/hooks/useMyPermissions";

/**
 * Who may do what on one master-data list. A system row can be edited by the super admin or while
 * shared entries are unlocked, and deleted by the super admin only; custom rows by their owner.
 */
export function useRowRules(resource: ElevatableResource, isSuperAdmin: boolean) {
  const elevation = useElevation(resource);
  const can = useCan();
  return {
    elevation,
    canCreate: can(resource, "CREATE"),
    canUpdate: can(resource, "UPDATE"),
    canDelete: can(resource, "DELETE"),
    canImport: can(resource, "IMPORT"),
    editable: (healerId?: string | null) => isSuperAdmin || Boolean(healerId) || elevation.unlocked,
    deletable: (healerId?: string | null) => isSuperAdmin || Boolean(healerId),
  };
}
export type RowRules = ReturnType<typeof useRowRules>;

/** Text for an empty-or-missing value in a table cell. */
export const orDash = (value?: string | number | null) => (value === null || value === undefined || value === "" ? "—" : String(value));
