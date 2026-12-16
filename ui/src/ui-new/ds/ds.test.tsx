import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Banner, Button, EmptyState, ResponsiveTable, SegmentedControl, StatCard, StatusPill, TextField, type TableColumn } from ".";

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
