import { useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useCan } from "@/hooks/useMyPermissions";
import { EmptyState, Page, PageHeader, SegmentedControl, Surface } from "@/ui-new/ds";
import { ChakrasTab } from "./masterData/ChakrasTab";
import { ColorsTab } from "./masterData/ColorsTab";
import { ImportsTab } from "./masterData/ImportsTab";
import { ProtocolsTab } from "./masterData/ProtocolsTab";
import { WipeControl } from "./masterData/WipeControl";

type Tab = "colors" | "chakras" | "protocols" | "imports";

// Only the tabs the admin may open (READ, or IMPORT for the import jobs); the server refuses the rest anyway.
const TABS: { value: Tab; label: string; resource: string; verb: string }[] = [
  { value: "colors", label: "Prana Colors", resource: "MASTER_DATA_COLORS", verb: "READ" },
  { value: "chakras", label: "Chakras", resource: "MASTER_DATA_CHAKRAS", verb: "READ" },
  { value: "protocols", label: "Protocols", resource: "MASTER_DATA_PROTOCOLS", verb: "READ" },
  { value: "imports", label: "Imports", resource: "MASTER_DATA_PROTOCOLS", verb: "IMPORT" },
];

/** Revamped master data: the colours, chakras and protocols every case is built from. */
export default function MasterDataScreen() {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === "SUPADM";
  const can = useCan();
  const tabs = TABS.filter((t) => can(t.resource, t.verb));
  const [chosen, setChosen] = useState<Tab | null>(null);
  const active = chosen && tabs.some((t) => t.value === chosen) ? chosen : tabs[0]?.value;

  return (
    <Page>
      <PageHeader title="Master data" description="Colours, chakras and protocols used in every case." />
      {isSuperAdmin && <WipeControl />}
      {!active ? (
        <EmptyState title="Nothing to show" description="Your role can't open any master data." />
      ) : (
        <>
          <SegmentedControl label="Master data" value={active} onChange={setChosen} segments={tabs.map(({ value, label }) => ({ value, label }))} className="max-w-full overflow-x-auto" />
          <Surface padding="lg">
            {active === "colors" && <ColorsTab isSuperAdmin={isSuperAdmin} />}
            {active === "chakras" && <ChakrasTab isSuperAdmin={isSuperAdmin} />}
            {active === "protocols" && <ProtocolsTab isSuperAdmin={isSuperAdmin} onShowImports={() => setChosen("imports")} />}
            {active === "imports" && <ImportsTab />}
          </Surface>
        </>
      )}
    </Page>
  );
}
