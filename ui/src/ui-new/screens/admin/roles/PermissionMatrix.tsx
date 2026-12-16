import { useMemo, useState } from "react";
import type { GrantMap } from "@/components/admin/roles/PermissionToggleGrid";
import type { RbacCatalogResource } from "@/hooks/admin/useRbacCatalog";
import { setAllVerbs, toggleVerb } from "@/ui-new/admin/PermissionsPicker";
import { Button, Card, Grid, Inline, SearchField, Stack, StatusPill, Text, Toggle, Toolbar } from "@/ui-new/ds";

/**
 * Every resource as a card of on/off permissions, with a search over names and descriptions.
 * A resource with nothing granted is dropped from the role; locked permissions come along with the first one.
 */
export function PermissionMatrix({
  catalog,
  value,
  onChange,
  disabled,
}: {
  catalog: RbacCatalogResource[];
  value: GrantMap;
  onChange: (next: GrantMap) => void;
  disabled?: boolean;
}) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const matches = (entry: RbacCatalogResource, v: { label: string; description: string }) =>
    !q || entry.label.toLowerCase().includes(q) || `${v.label} ${v.description}`.toLowerCase().includes(q);
  const groups = useMemo(() => catalog.filter((e) => e.verbs.some((v) => matches(e, v))), [catalog, q]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = catalog.reduce((n, e) => n + e.verbs.length, 0);
  const selected = Object.values(value).reduce((n, v) => n + v.length, 0);

  return (
    <Stack gap="md">
      <Toolbar label="Find permissions">
        <SearchField label="Search permissions" placeholder="Search permissions" value={query} onChange={setQuery} className="w-full max-w-sm" />
        <Inline gap="sm">
          <Text as="span" size="sm" tone="muted" numeric>
            {selected} of {total} selected
          </Text>
          <Button size="sm" intent="ghost" disabled={disabled} onClick={() => onChange(Object.fromEntries(catalog.map((e) => [e.resource, e.verbs.map((v) => v.value)])))}>
            Select all
          </Button>
          <Button size="sm" intent="ghost" disabled={disabled} onClick={() => onChange({})}>
            Clear
          </Button>
        </Inline>
      </Toolbar>

      {groups.length === 0 ? (
        <Text tone="muted">No permissions match "{query}".</Text>
      ) : (
        <Grid columns={2} gap="sm">
          {groups.map((entry) => {
            const granted = new Set(value[entry.resource] ?? []);
            const full = granted.size === entry.verbs.length;
            return (
              <Card
                key={entry.resource}
                padding="md"
                title={entry.label}
                titleLevel={3}
                actions={
                  <Inline gap="xs" wrap={false}>
                    <StatusPill tone={granted.size ? "brand" : "neutral"} dot={false}>
                      {granted.size}/{entry.verbs.length}
                    </StatusPill>
                    <Button size="sm" intent="ghost" disabled={disabled} onClick={() => onChange(setAllVerbs(value, entry, !full))} aria-label={`${full ? "Clear" : "Select all in"} ${entry.label}`}>
                      {full ? "Clear" : "All"}
                    </Button>
                  </Inline>
                }
              >
                <Stack as="ul" gap="2xs">
                  {entry.verbs
                    .filter((v) => matches(entry, v))
                    .map((v) => {
                      const on = granted.has(v.value);
                      return (
                        <Inline as="li" key={v.value} justify="between" align="start" gap="md" wrap={false} className="py-1.5">
                          <Stack gap="none" className="min-w-0">
                            <Text as="span" size="sm" weight="medium">
                              {v.label}
                              {v.locked && (
                                <Text as="span" size="xs" tone="muted">
                                  {" "}
                                  · always on
                                </Text>
                              )}
                            </Text>
                            {v.description && (
                              <Text as="span" size="xs" tone="muted">
                                {v.description}
                              </Text>
                            )}
                          </Stack>
                          <Toggle
                            label={`${v.label} on ${entry.label}`}
                            checked={on}
                            disabled={disabled || (v.locked && on)}
                            onCheckedChange={(next) => onChange(toggleVerb(value, entry, v.value, next))}
                          />
                        </Inline>
                      );
                    })}
                </Stack>
              </Card>
            );
          })}
        </Grid>
      )}
    </Stack>
  );
}
