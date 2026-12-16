import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import type { GrantMap } from "@/components/admin/roles/PermissionToggleGrid";
import { useUnsavedChangesPrompt } from "@/hooks/useUnsavedChangesPrompt";
import { useRbacCatalog } from "@/hooks/admin/useRbacCatalog";
import { useRoleDetail, useCreateRole, useUpdateRole } from "@/hooks/admin/useRbacRoles";
import { useCan } from "@/hooks/useMyPermissions";
import { extractDetail } from "@/lib/utils";

function isSelfLockout(error: unknown): boolean {
  const data = (
    error as { response?: { data?: { type?: string; detail?: string } } }
  )?.response?.data;
  const type = data?.type ?? "";
  const detail = data?.detail ?? "";
  return (
    type.includes("self-lockout") || /nobody able to manage roles/i.test(detail)
  );
}

function normalizeSnapshot(
  name: string,
  description: string,
  grants: GrantMap,
): string {
  const normalizedGrants: Record<string, string[]> = {};
  Object.keys(grants)
    .sort()
    .forEach((resource) => {
      normalizedGrants[resource] = [...(grants[resource] ?? [])].sort();
    });
  return JSON.stringify({
    name: name.trim(),
    description: description.trim(),
    grants: normalizedGrants,
  });
}

/**
 * Everything the role form does, for both of its looks: create (`/admin/roles/new`) and edit
 * (`/admin/roles/:id/edit`), the Permissions / Users tabs, the change list against the saved role,
 * the name-and-one-resource check, the review step before saving and the unsaved-changes prompt.
 */
export function useRoleForm() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  // Without the verb to save, the page still shows the role but offers nothing to change.
  const canSave = useCan()("ROLES", isEdit ? "UPDATE" : "CREATE");
  const [sp, setSp] = useSearchParams();

  const tab = isEdit && sp.get("tab") === "users" ? "users" : "permissions";
  const setTab = (next: "permissions" | "users") => {
    setSp(
      (prev) => {
        const p = new URLSearchParams(prev);
        if (next === "users") p.set("tab", "users");
        else p.delete("tab");
        return p;
      },
      { replace: true },
    );
  };

  const catalogQuery = useRbacCatalog();
  const roleQuery = useRoleDetail(id);
  const catalog = catalogQuery.data;

  const createRole = useCreateRole();
  const updateRole = useUpdateRole();
  const activeMutation = isEdit ? updateRole : createRole;

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [grants, setGrants] = useState<GrantMap>({});
  const [seeded, setSeeded] = useState(!isEdit);
  const baselineRef = useRef<string>(normalizeSnapshot("", "", {}));
  const [baselineGrants, setBaselineGrants] = useState<GrantMap>({});

  const [nameError, setNameError] = useState<string | null>(null);
  const [resourceError, setResourceError] = useState<string | null>(null);
  const [lockoutError, setLockoutError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [saved, setSaved] = useState(false);

  const isDirty =
    !saved &&
    seeded &&
    normalizeSnapshot(name, description, grants) !== baselineRef.current;
  const blocker = useUnsavedChangesPrompt(isDirty);

  useEffect(() => {
    if (saved) navigate("/admin/roles");
  }, [saved, navigate]);

  useEffect(() => {
    if (!isEdit || seeded || !roleQuery.data) return;
    const detail = roleQuery.data;
    const seededGrants: GrantMap = {};
    detail.grants.forEach((grant) => {
      seededGrants[grant.resource] = [...grant.operations];
    });
    setName(detail.name);
    setDescription(detail.description ?? "");
    setGrants(seededGrants);
    setBaselineGrants(seededGrants);
    baselineRef.current = normalizeSnapshot(
      detail.name,
      detail.description ?? "",
      seededGrants,
    );
    setSeeded(true);
  }, [isEdit, seeded, roleQuery.data]);

  const labelForResource = (resource: string) =>
    catalog?.find((entry) => entry.resource === resource)?.label ?? resource;
  const labelForVerb = (resource: string, verb: string) =>
    catalog
      ?.find((entry) => entry.resource === resource)
      ?.verbs.find((v) => v.value === verb)?.label ?? verb;

  const applyGrants = (next: GrantMap) => {
    setGrants(next);
    setResourceError(null);
  };

  const handlePickerConfirm = (resources: string[]) => {
    setGrants((prev) => {
      const next = { ...prev };
      resources.forEach((resource) => {
        if (!(resource in next)) next[resource] = [];
      });
      return next;
    });
    setResourceError(null);
  };

  const handleRemoveResource = (resource: string) => {
    setGrants((prev) => {
      const next = { ...prev };
      delete next[resource];
      return next;
    });
    setResourceError(null);
  };

  // -- Change diff (edit mode) --------------------------------------------
  const diff = useMemo(() => {
    if (!isEdit || !seeded) return { added: [], removed: [] } as const;
    const added: string[] = [];
    const removed: string[] = [];
    const resources = new Set([
      ...Object.keys(baselineGrants),
      ...Object.keys(grants),
    ]);
    resources.forEach((resource) => {
      const before = new Set(baselineGrants[resource] ?? []);
      const after = new Set(grants[resource] ?? []);
      after.forEach((v) => {
        if (!before.has(v))
          added.push(`${labelForResource(resource)}: ${labelForVerb(resource, v)}`);
      });
      before.forEach((v) => {
        if (!after.has(v))
          removed.push(
            `${labelForResource(resource)}: ${labelForVerb(resource, v)}`,
          );
      });
    });
    return { added, removed };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEdit, seeded, grants, baselineGrants, catalog]);

  const changeCount = diff.added.length + diff.removed.length;
  const detailsEdited =
    isEdit &&
    seeded &&
    (name.trim() !== (roleQuery.data?.name ?? "").trim() ||
      description.trim() !== (roleQuery.data?.description ?? "").trim());

  // -- Validation ------------------------------------------------------------
  const validationErrors = () => {
    const errs: string[] = [];
    if (!name.trim()) errs.push("enter a role name");
    const grantingCount = Object.values(grants).filter(
      (verbs) => verbs.length > 0,
    ).length;
    if (grantingCount < 1) errs.push("add at least one resource before saving");
    return errs;
  };
  const [bannerErrors, setBannerErrors] = useState<string[]>([]);

  const buildPayload = () => ({
    name: name.trim(),
    description: description.trim() ? description.trim() : null,
    grants: Object.entries(grants)
      .filter(([, verbs]) => verbs.length > 0)
      .map(([resource, operations]) => ({ resource, operations })),
  });

  const handleReviewClick = (event?: FormEvent) => {
    event?.preventDefault();
    setLockoutError(null);
    const errs = validationErrors();
    setBannerErrors(errs);
    setNameError(!name.trim() ? "Role name is required" : null);
    setResourceError(
      Object.values(grants).filter((v) => v.length > 0).length < 1
        ? "A role with no resources can't grant any access."
        : null,
    );
    if (errs.length > 0) return;
    setReviewOpen(true);
  };

  const handleSuccess = (savedName: string) => {
    toast.success(
      isEdit
        ? `Role "${savedName}" saved.`
        : `"${savedName}" is ready to assign to users.`,
    );
    setReviewOpen(false);
    setSaved(true);
  };

  const handleError = (error: unknown) => {
    setReviewOpen(false);
    const status = (error as { response?: { status?: number } })?.response
      ?.status;
    if (status === 400) {
      setBannerErrors(["fix the role name"]);
      setNameError(
        extractDetail(error) ?? "A role with that name already exists.",
      );
      return;
    }
    if (status === 409) {
      if (isEdit && isSelfLockout(error)) {
        setLockoutError(
          extractDetail(error) ??
            "This change would leave nobody able to manage roles, so it was blocked.",
        );
        return;
      }
      setBannerErrors(["fix the role name"]);
      setNameError(
        extractDetail(error) ?? "A role with that name already exists.",
      );
      return;
    }
    toast.error(extractDetail(error) || "Failed to save role");
  };

  const doSubmit = () => {
    const payload = buildPayload();
    if (isEdit && id) {
      updateRole.mutate(
        { id, body: payload },
        { onSuccess: () => handleSuccess(payload.name), onError: handleError },
      );
    } else {
      createRole.mutate(payload, {
        onSuccess: () => handleSuccess(payload.name),
        onError: handleError,
      });
    }
  };

  const addedCount = Object.keys(grants).length;

  return {
    id,
    isEdit,
    canSave,
    tab,
    setTab,
    catalogQuery,
    roleQuery,
    catalog,
    activeMutation,
    name,
    setName,
    description,
    setDescription,
    grants,
    seeded,
    baselineGrants,
    nameError,
    setNameError,
    resourceError,
    lockoutError,
    pickerOpen,
    setPickerOpen,
    reviewOpen,
    setReviewOpen,
    blocker,
    labelForResource,
    labelForVerb,
    applyGrants,
    handlePickerConfirm,
    handleRemoveResource,
    diff,
    changeCount,
    detailsEdited,
    bannerErrors,
    handleReviewClick,
    doSubmit,
    addedCount,
  };
}
