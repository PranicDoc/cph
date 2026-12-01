import { useState } from "react";
import { describe, it, expect } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import PriorityOrder from "./PriorityOrder";
import type { PriorityState } from "@/lib/chakraPriority";

const start = ["Crown", "Forehead", "Ajna", "Back Head", "Throat"];

let latest: PriorityState;
function Harness() {
  const [state, setState] = useState<PriorityState>({ order: start, overrides: {} });
  latest = state;
  return <PriorityOrder {...state} onChange={setState} />;
}

const box = (name: string) => screen.getByRole("textbox", { name: `Priority number for ${name}` });
const handle = (name: string) => screen.getByRole("button", { name: `Drag to move ${name}` });

async function type(name: string, value: string) {
  const user = userEvent.setup();
  await user.clear(box(name));
  await user.type(box(name), `${value}{Enter}`);
  return user;
}

describe("PriorityOrder", () => {
  it("lists the chakras in order with their numbers", () => {
    render(<Harness />);

    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(start);
    expect(box("Ajna")).toHaveValue("3");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows the error on both boxes without moving rows, and Swap fixes it", async () => {
    render(<Harness />);
    const user = await type("Throat", "3");

    expect(box("Throat")).toHaveAttribute("aria-invalid", "true");
    expect(box("Ajna")).toHaveAttribute("aria-invalid", "true");
    expect(box("Throat")).toHaveAccessibleDescription("Number 3 is also on Ajna.");
    expect(latest.order).toEqual(start);
    expect(screen.getByText("2 numbers need fixing before you can continue.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show Ajna" })).toBeInTheDocument();
    expect(handle("Crown")).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Swap with Ajna" }));

    expect(latest).toEqual({ order: ["Crown", "Forehead", "Throat", "Back Head", "Ajna"], overrides: {} });
    expect(box("Throat")).toHaveValue("3");
    expect(handle("Crown")).toBeEnabled();
  });

  it("can move there and shift the others, or undo", async () => {
    render(<Harness />);
    let user = await type("Throat", "3");
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(latest).toEqual({ order: start, overrides: {} });

    user = await type("Throat", "3");
    await user.click(screen.getByRole("button", { name: "Move to 3, shift others" }));
    expect(latest.order).toEqual(["Crown", "Forehead", "Throat", "Ajna", "Back Head"]);
  });

  it("offers only Undo for a number out of range, or with several unresolved changes", async () => {
    render(<Harness />);
    const user = await type("Ajna", "0");
    expect(box("Ajna")).toHaveAccessibleDescription("Enter a number from 1 to 5.");
    expect(screen.queryByRole("button", { name: /Swap|shift/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Undo" })).toBeInTheDocument();

    await user.clear(box("Crown"));
    await user.type(box("Crown"), "2{Enter}");
    expect(screen.queryByRole("button", { name: /Swap|shift/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Undo" })).toHaveLength(1);
  });

  it("reorders by dragging the handle, listening on the window so a moved row keeps the drag", () => {
    render(<Harness />);
    screen.getAllByRole("listitem").forEach((li) => {
      li.getBoundingClientRect = () => {
        const index = Array.from(li.parentElement!.children).indexOf(li);
        return { top: index * 60, height: 60 } as DOMRect;
      };
    });

    fireEvent.pointerDown(handle("Throat"), { button: 0, clientY: 270 });
    fireEvent.pointerMove(window, { clientY: 100 });
    expect(latest.order).toEqual(["Crown", "Forehead", "Throat", "Ajna", "Back Head"]);
    fireEvent.pointerMove(window, { clientY: 10 });
    expect(latest.order[0]).toBe("Throat");

    fireEvent.pointerUp(window);
    fireEvent.pointerMove(window, { clientY: 290 });
    expect(latest.order[0]).toBe("Throat");
  });
});
