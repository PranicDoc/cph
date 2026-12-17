import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { Banner, Button, EmptyState, LinkButton, ResponsiveTable, SegmentedControl, SelectField, StatCard, StatusPill, TextField, type TableColumn } from ".";

type Person = { id: string; name: string; sessions: number };
const people: Person[] = [
  { id: "1", name: "Meera", sessions: 4 },
  { id: "2", name: "Arjun", sessions: 11 },
  { id: "3", name: "Divya", sessions: 2 },
];
const columns: TableColumn<Person>[] = [
  { id: "name", header: "Name", cell: (p) => p.name, sortValue: (p) => p.name, phone: "title" },
  { id: "sessions", header: "Sessions", cell: (p) => p.sessions, sortValue: (p) => p.sessions, align: "end" },
];

function mockPhone(isPhone: boolean) {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({ matches: isPhone, media: query, onchange: null, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false }) as MediaQueryList
  );
}

afterEach(() => vi.restoreAllMocks());

describe("Field wiring", () => {
  it("links the label, help text and error to the input", () => {
    const { rerender } = render(<TextField label="Full name" help="As on their ID" />);
    const input = screen.getByLabelText("Full name");
    expect(input).toHaveAccessibleDescription("As on their ID");
    expect(input).not.toHaveAttribute("aria-invalid");

    rerender(<TextField label="Full name" error="Enter a name" />);
    expect(screen.getByLabelText("Full name")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a name");
  });
});

describe("Button", () => {
  it("blocks clicks and reports busy while loading", async () => {
    const onClick = vi.fn();
    render(<Button intent="primary" loading onClick={onClick}>Save</Button>);
    const button = screen.getByRole("button", { name: "Save" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe("SegmentedControl", () => {
  function Harness() {
    const [v, setV] = useState<"all" | "open" | "closed">("all");
    return (
      <SegmentedControl
        label="Case status"
        value={v}
        onChange={setV}
        segments={[
          { value: "all", label: "All" },
          { value: "open", label: "Open" },
          { value: "closed", label: "Closed" },
        ]}
      />
    );
  }

  it("is a radio group that arrow keys move through", () => {
    render(<Harness />);
    const group = screen.getByRole("radiogroup", { name: "Case status" });
    expect(within(group).getByRole("radio", { name: "All" })).toHaveAttribute("aria-checked", "true");
    fireEvent.keyDown(group, { key: "ArrowRight" });
    expect(within(group).getByRole("radio", { name: "Open" })).toHaveAttribute("aria-checked", "true");
    fireEvent.keyDown(group, { key: "ArrowLeft" });
    fireEvent.keyDown(group, { key: "ArrowLeft" });
    expect(within(group).getByRole("radio", { name: "Closed" })).toHaveAttribute("aria-checked", "true");
  });
});

describe("ResponsiveTable", () => {
  it("sorts by a column and announces the order on desktop", async () => {
    mockPhone(false);
    render(<ResponsiveTable label="Patients" columns={columns} rows={people} rowKey={(p) => p.id} />);
    const table = screen.getByRole("table", { name: "Patients" });
    await userEvent.click(within(table).getByRole("button", { name: /Sessions/ }));
    const header = within(table).getByRole("columnheader", { name: /Sessions/ });
    expect(header).toHaveAttribute("aria-sort", "ascending");
    const firstCells = within(table).getAllByRole("row").slice(1).map((r) => within(r).getAllByRole("cell")[0].textContent);
    expect(firstCells).toEqual(["Divya", "Meera", "Arjun"]);
  });

  it("shows cards on phones and opens a row", async () => {
    mockPhone(true);
    const onSelect = vi.fn();
    render(
      <ResponsiveTable
        label="Patients"
        columns={columns}
        rows={people}
        rowKey={(p) => p.id}
        onRowSelect={onSelect}
        rowSelectLabel={(p) => `Open ${p.name}`}
      />
    );
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Patients" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Open Arjun" }));
    expect(onSelect).toHaveBeenCalledWith(people[1]);
  });

  it("uses a column's phone cell on phone cards and its normal cell on desktop", () => {
    const withCode: TableColumn<Person>[] = [
      columns[0],
      { id: "code", header: "Code", phone: "subtitle", cell: (p) => `C-${p.id}`, phoneCell: (p) => `C-${p.id} · ${p.sessions} sessions` },
    ];
    mockPhone(true);
    const { unmount } = render(<ResponsiveTable label="Patients" columns={withCode} rows={people} rowKey={(p) => p.id} />);
    expect(screen.getByText("C-1 · 4 sessions")).toBeInTheDocument();
    unmount();
    mockPhone(false);
    render(<ResponsiveTable label="Patients" columns={withCode} rows={people} rowKey={(p) => p.id} />);
    expect(screen.getByText("C-1")).toBeInTheDocument();
    expect(screen.queryByText("C-1 · 4 sessions")).not.toBeInTheDocument();
  });

  it("keeps the status and actions in the card's flow on phones, so they never cover the title", async () => {
    mockPhone(true);
    const onSelect = vi.fn();
    const onDownload = vi.fn();
    render(
      <ResponsiveTable
        label="Patients"
        columns={[...columns, { id: "state", header: "State", phone: "trailing", cell: () => <StatusPill tone="warning">Changes requested</StatusPill> }]}
        rows={people}
        rowKey={(p) => p.id}
        onRowSelect={onSelect}
        rowSelectLabel={(p) => `Open ${p.name}`}
        rowActions={(p) => <Button size="sm" onClick={() => onDownload(p)}>Resubmit for review</Button>}
      />
    );
    const card = screen.getAllByRole("listitem")[0];
    const action = within(card).getByRole("button", { name: "Resubmit for review" });
    // Nothing in the card is pinned on top of the title any more.
    expect(card.querySelector(".absolute")).toBeNull();
    expect(within(card).getByText("Changes requested")).toBeInTheDocument();
    await userEvent.click(action);
    expect(onDownload).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("shows the empty state and the error with a retry", async () => {
    mockPhone(false);
    const onRetry = vi.fn();
    const { rerender } = render(
      <ResponsiveTable label="Patients" columns={columns} rows={[]} rowKey={(p) => p.id} empty={<EmptyState title="No patients yet" />} />
    );
    expect(screen.getByRole("heading", { name: "No patients yet" })).toBeInTheDocument();
    rerender(<ResponsiveTable label="Patients" columns={columns} rows={[]} rowKey={(p) => p.id} error="Server unavailable" onRetry={onRetry} />);
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalled();
  });
});

describe("Status and stats", () => {
  it("says the status in words, not colour alone", () => {
    render(<StatusPill tone="success">Active</StatusPill>);
    expect(screen.getByText("Active")).toBeVisible();
  });

  it("shows an em dash and the reason when a figure is unavailable", () => {
    render(<StatCard label="Credits remaining" value={120} unavailable="Unavailable" valueTestId="credits" />);
    expect(screen.getByTestId("credits")).toHaveTextContent("—");
    expect(screen.getByText("Unavailable")).toBeInTheDocument();
  });

  it("announces danger banners at once", () => {
    render(<Banner tone="danger" title="Payment failed" />);
    expect(screen.getByRole("alert")).toHaveTextContent("Payment failed");
  });
});

describe("error outlines", () => {
  it("marks a dropdown with an error as invalid", async () => {
    const { SelectField } = await import("./index");
    render(<SelectField label="Gender" value="" onChange={() => {}} options={[{ value: "F", label: "Female" }]} error="Choose a gender" />);
    expect(screen.getByRole("combobox")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("combobox")).toHaveAccessibleDescription("Choose a gender");
  });

  it("frames a control that can't show the outline itself", async () => {
    const { Field } = await import("./index");
    const { container, rerender } = render(
      <Field label="Date of birth" error="Date of birth is required" framed>
        {() => <input aria-label="Day" />}
      </Field>
    );
    expect(container.querySelector('[data-invalid="true"]')).not.toBeNull();
    rerender(
      <Field label="Date of birth" framed>
        {() => <input aria-label="Day" />}
      </Field>
    );
    expect(container.querySelector('[data-invalid="true"]')).toBeNull();
  });
});

describe("Clear fields and solid main buttons", () => {
  it("draws text fields and selects with their own edge, which the shared CSS leaves alone", () => {
    render(
      <>
        <TextField label="Package name" />
        <SelectField label="Unit" value="DAYS" onChange={() => {}} options={[{ value: "DAYS", label: "Days" }]} />
      </>
    );
    const input = screen.getByLabelText("Package name");
    expect(input).toHaveClass("hl-control", "ring-1", "ring-[var(--hl-field-line)]");
    // The select keeps its label and chevron on one line.
    expect(screen.getByRole("combobox", { name: "Unit" })).toHaveClass("hl-control", "flex", "items-center");
  });

  it("makes a form's submit button primary unless the screen picks another look", () => {
    render(
      <>
        <Button type="submit">Save</Button>
        <Button type="submit" intent="secondary">Save draft</Button>
        <Button>Cancel</Button>
      </>
    );
    expect(screen.getByRole("button", { name: "Save" }).className).toContain("var(--color-primary)");
    expect(screen.getByRole("button", { name: "Save draft" }).className).not.toContain("var(--color-primary)");
    expect(screen.getByRole("button", { name: "Cancel" }).className).not.toContain("var(--color-primary)");
  });

  it("keeps the icon inside a link drawn as a button, and centres a LinkButton's label", () => {
    render(
      <MemoryRouter>
        <Button asChild intent="primary" icon={<svg data-testid="plus" />}>
          <a href="/registration">New patient</a>
        </Button>
        <LinkButton to="/reviews/1" size="sm">
          Open review
        </LinkButton>
      </MemoryRouter>
    );
    const newPatient = screen.getByRole("link", { name: "New patient" });
    expect(within(newPatient).getByTestId("plus")).toBeInTheDocument();
    expect(newPatient.className).toContain("var(--color-primary)");
    expect(screen.getByRole("link", { name: "Open review" })).toHaveClass("inline-flex", "items-center", "justify-center");
  });

  it("lets a banner's actions move under its message on a narrow screen", () => {
    render(
      <Banner tone="danger" title="Danger zone" actions={<Button>Delete master data</Button>}>
        Permanently removes the chosen master data for everyone.
      </Banner>
    );
    const message = screen.getByText("Danger zone").parentElement!;
    expect(message).toHaveClass("flex-[1_1_14rem]");
    expect(message.parentElement).toHaveClass("flex-wrap");
  });
});
