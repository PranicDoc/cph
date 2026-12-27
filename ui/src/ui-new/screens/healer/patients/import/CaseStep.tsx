import { X } from "lucide-react";
import { useProtocols } from "@/hooks/admin/useMasterData";
import { numbersOf, SECTIONS } from "@/lib/caseImport";
import { Button, Card, Grid, Inline, SelectField, Stack, Text } from "@/ui-new/ds";
import { ValueField, type SheetValues } from "./ValueField";

const MAX_MEDICATIONS = 6;

/** The rows in use and one empty one after them, so another can be typed in. */
const withNext = (numbers: number[], max = Infinity) => {
  const next = (numbers[numbers.length - 1] ?? 0) + 1;
  return next > max ? numbers : [...numbers, next];
};

/** The protocols of the case, picked from the catalog. Without one the case can't be closed. */
function ProtocolPicks({ sheet }: { sheet: SheetValues }) {
  const { data: catalog = [] } = useProtocols("PROTOCOL");
  const picked = (sheet.values.get("case.protocols")?.value ?? "").split(",").filter(Boolean);
  const save = (ids: string[]) => sheet.set("case.protocols", ids.join(","));
  return (
    <Stack gap="xs">
      <SelectField
        label="Protocols"
        value=""
        placeholder="Search for a protocol"
        searchable
        help="Pick what the healing details say. A case without a protocol stays active."
        options={catalog
          .filter((p) => !picked.includes(p.id))
          .map((p) => ({ value: p.id, label: p.sourceBook ? `${p.name} (${p.sourceBook})` : p.name }))}
        onChange={(id) => id && save([...picked, id])}
      />
      {picked.map((id) => {
        const name = catalog.find((p) => p.id === id)?.name ?? "Protocol";
        return (
          <Inline key={id} justify="between" gap="xs">
            <Text size="sm">{name}</Text>
            <Button size="sm" intent="ghost" icon={<X />} aria-label={`Remove ${name}`} onClick={() => save(picked.filter((p) => p !== id))}>
              Remove
            </Button>
          </Inline>
        );
      })}
    </Stack>
  );
}

export function CaseStep({ sheet }: { sheet: SheetValues }) {
  const { "case.condition": condition, "case.details": details, ...rest } = SECTIONS.case;
  return (
    <Stack gap="md">
      <Card title="Condition and healing">
        <ValueField sheet={sheet} field="case.condition" info={condition} />
        <ValueField sheet={sheet} field="case.details" info={details} />
        <ProtocolPicks sheet={sheet} />
      </Card>
      <Card title="Symptoms" description="Each one has a score in every healing.">
        <Grid minColumn="md">
          {withNext(numbersOf(sheet.values, "symptom")).map((n) => (
            <ValueField key={n} sheet={sheet} field={`symptom.${n}`} info={{ label: `Symptom ${n}`, kind: "text" }} />
          ))}
        </Grid>
      </Card>
      <Card title="Medication" description="Name | dose | when. Notes go on the next line.">
        <Grid minColumn="md">
          {withNext(numbersOf(sheet.values, "medication"), MAX_MEDICATIONS).map((n) => (
            <ValueField key={n} sheet={sheet} field={`medication.${n}`} info={{ label: `Medication ${n}`, kind: "area" }} />
          ))}
        </Grid>
      </Card>
      <Card title="Other details">
        <Grid minColumn="md">
          {Object.entries(rest).map(([field, info]) => (
            <ValueField key={field} sheet={sheet} field={field} info={info} />
          ))}
        </Grid>
      </Card>
    </Stack>
  );
}
