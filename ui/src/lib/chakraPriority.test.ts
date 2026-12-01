import { describe, it, expect } from "vitest";
import { moveTo, numberErrors, setNumber, swap } from "./chakraPriority";

const order = ["Crown", "Forehead", "Ajna", "Back Head", "Throat"];

describe("chakra priority rules", () => {
  it("moves a chakra and shifts the others, keeping within the list", () => {
    expect(moveTo(order, "Throat", 2)).toEqual(["Crown", "Forehead", "Throat", "Ajna", "Back Head"]);
    expect(moveTo(order, "Crown", 99)).toEqual(["Forehead", "Ajna", "Back Head", "Throat", "Crown"]);
  });

  it("swaps two chakras", () => {
    expect(swap(order, "Throat", "Ajna")).toEqual(["Crown", "Forehead", "Throat", "Back Head", "Ajna"]);
  });

  it("keeps the rows and marks both chakras when a typed number is already used", () => {
    const typed = setNumber({ order, overrides: {} }, "Throat", "3");

    expect(typed).toEqual({ order, overrides: { Throat: "3" } });
    expect(numberErrors(typed.order, typed.overrides)).toEqual({
      Ajna: "Number 3 is also on Throat.",
      Throat: "Number 3 is also on Ajna.",
    });
  });

  it("re-sorts once every number is unique again", () => {
    const first = setNumber({ order, overrides: {} }, "Throat", "3");

    expect(setNumber(first, "Ajna", "5")).toEqual({
      order: ["Crown", "Forehead", "Throat", "Back Head", "Ajna"],
      overrides: {},
    });
  });

  it("refuses numbers outside 1 to the number of chakras, 0 included", () => {
    for (const value of ["0", "6"]) {
      const typed = setNumber({ order, overrides: {} }, "Ajna", value);
      expect(typed.order).toEqual(order);
      expect(numberErrors(typed.order, typed.overrides)).toEqual({ Ajna: "Enter a number from 1 to 5." });
    }
  });

  it("keeps the old number for a blank box, and drops a change typed back to the own position", () => {
    const state = { order, overrides: { Throat: "3" } };
    expect(setNumber(state, "Throat", "")).toEqual(state);
    expect(setNumber(state, "Throat", "05")).toEqual({ order, overrides: {} });
  });
});
