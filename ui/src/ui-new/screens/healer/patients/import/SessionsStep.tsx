import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { around, numbersOf, type FieldInfo } from "@/lib/caseImport";
import { Button, Card, EmptyState, Grid, PageCrop, Stack } from "@/ui-new/ds";
import { ValueField, type SheetValues } from "./ValueField";

const levels = (names: string[]) => names.map((name) => ({ value: name, label: name }));
const ENERGY = levels(["Normal", "Congested", "Depleted"]);
const ACTIVATION = levels(["Normal", "Overactivated", "Underactivated"]);
const SCAN_CELLS: Record<string, FieldInfo> = {
  energyBefore: { label: "energy before", kind: "choice", options: ENERGY },
  energyAfter: { label: "energy after", kind: "choice", options: ENERGY },
  activationBefore: { label: "activation before", kind: "choice", options: ACTIVATION },
  activationAfter: { label: "activation after", kind: "choice", options: ACTIVATION },
};

/** Empties every value that starts with `prefix`: the server leaves out a row with nothing in it. */
function clear(sheet: SheetValues, prefix: string) {
  for (const field of sheet.values.keys()) if (field.startsWith(prefix)) sheet.set(field, "");
}

function HealingCard({ sheet, row, symptoms }: { sheet: SheetValues; row: number; symptoms: number[] }) {
  const prefix = `session.${row}.`;
  const number = sheet.values.get(`${prefix}number`)?.value;
  const box = around([...sheet.values.values()].filter((v) => v.field.startsWith(prefix)).map((v) => v.box));
  return (
    <Card
      title={number ? `Healing ${number}` : "Healing without a number"}
      actions={
        <Button size="sm" intent="ghost" icon={<Trash2 />} onClick={() => clear(sheet, prefix)}>
          Remove
        </Button>
      }
    >
      {box && <PageCrop src={sheet.pageImages[box.page - 1]} box={box} label={`Healing ${number ?? ""} on the sheet`} />}
      <Grid minColumn="xs">
        <ValueField sheet={sheet} field={`${prefix}number`} info={{ label: "Healing number", kind: "number", required: true }} hideCrop />
        <ValueField sheet={sheet} field={`${prefix}date`} info={{ label: "Date", kind: "date", required: true }} hideCrop />
        {symptoms.map((s) => (
          <ValueField
            key={s}
            sheet={sheet}
            field={`${prefix}score.${s}`}
            info={{ label: `${sheet.values.get(`symptom.${s}`)?.value || `Symptom ${s}`} (0 to 10)`, kind: "number" }}
            hideCrop
          />
        ))}
      </Grid>
    </Card>
  );
}

function ScanCard({ sheet, scan, healing }: { sheet: SheetValues; scan: number; healing: FieldInfo }) {
  const [showAll, setShowAll] = useState(false);
  const cells = [...sheet.values.values()].flatMap((v) => {
    const [kind, number, , row, cell] = v.field.split(".");
    if (kind !== "scan" || Number(number) !== scan || !SCAN_CELLS[cell]) return [];
    const chakra = sheet.values.get(`scan.${scan}.row.${row}.name`)?.value ?? "Chakra without a name";
    return [{ field: v.field, unsure: v.sure === "UNSURE", info: { ...SCAN_CELLS[cell], label: `${chakra}, ${SCAN_CELLS[cell].label}` } }];
  });
  const names = [...sheet.values.values()].filter((v) => v.field.startsWith(`scan.${scan}.row.`) && v.field.endsWith(".name") && v.sure === "UNSURE");
  const shown = showAll ? cells : cells.filter((c) => c.unsure);
  return (
    <Card
      title={`Chakra scan ${scan}`}
      description={`${cells.length} readings on this page of the sheet.`}
      actions={
        <Button size="sm" intent="ghost" onClick={() => setShowAll(!showAll)}>
          {showAll ? "Show fewer" : "Show all readings"}
        </Button>
      }
    >
      <ValueField sheet={sheet} field={`scan.${scan}.session`} info={{ ...healing, label: "Which healing is this scan from?" }} hideCrop />
      <Grid minColumn="sm">
        {names.map((v) => (
          <ValueField key={v.field} sheet={sheet} field={v.field} info={{ label: "Chakra", kind: "text", required: true }} />
        ))}
        {shown.map((c) => (
          <ValueField key={c.field} sheet={sheet} field={c.field} info={c.info} />
        ))}
      </Grid>
    </Card>
  );
}

/** The healings with their scores, the chakra scans and the patient's feedback. */
export function SessionsStep({ sheet }: { sheet: SheetValues }) {
  const rows = numbersOf(sheet.values, "session");
  const symptoms = numbersOf(sheet.values, "symptom");
  const numbers = rows.flatMap((row) => sheet.values.get(`session.${row}.number`)?.value ?? []);
  const healing: FieldInfo = { label: "From healing", kind: "choice", required: true, options: numbers.map((n) => ({ value: n, label: `Healing ${n}` })) };
  const add = () => {
    const row = (rows[rows.length - 1] ?? 0) + 1;
    sheet.set(`session.${row}.number`, String(Math.max(0, ...numbers.map(Number).filter(Number.isFinite)) + 1));
  };
  return (
    <Stack gap="md">
      {rows.length === 0 && <EmptyState compact title="No healings on the sheet" description="Without one the case is saved as active." />}
      {rows.map((row) => (
        <HealingCard key={row} sheet={sheet} row={row} symptoms={symptoms} />
      ))}
      <Button icon={<Plus />} onClick={add}>
        Add a healing
      </Button>
      {numbersOf(sheet.values, "scan").map((scan) => (
        <ScanCard key={scan} sheet={sheet} scan={scan} healing={healing} />
      ))}
      {numbersOf(sheet.values, "feedback").map((n) => (
        <Card key={n} title={`Interim feedback ${n}`}>
          <ValueField sheet={sheet} field={`feedback.${n}.text`} info={{ label: "What the patient said", kind: "area" }} />
          <Grid minColumn="sm">
            <ValueField sheet={sheet} field={`feedback.${n}.session`} info={healing} />
            <ValueField sheet={sheet} field={`feedback.${n}.date`} info={{ label: "Date", kind: "date" }} />
          </Grid>
        </Card>
      ))}
      {sheet.values.has("final.text") && (
        <Card title="Final feedback" description="Kept on the last healing.">
          <ValueField sheet={sheet} field="final.text" info={{ label: "What the patient said", kind: "area" }} />
          <ValueField sheet={sheet} field="final.date" info={{ label: "Date", kind: "date" }} />
        </Card>
      )}
    </Stack>
  );
}
