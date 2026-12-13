import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

import { TextField, type TanstackField } from "./Field";

const field = (value: string, handleChange = vi.fn()): TanstackField => ({
  state: { value, meta: { errors: [] } },
  handleChange,
  handleBlur: () => {},
});

describe("TextField trimSpaces", () => {
  it("stores a pasted number without spaces, so what is shown is what is submitted", () => {
    const handleChange = vi.fn();
    render(<TextField field={field("", handleChange)} trimSpaces />);

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "+91 98765 43210" } });

    expect(handleChange).toHaveBeenCalledWith("+919876543210");
  });

  it("leaves spaces alone when trimSpaces is off", () => {
    const handleChange = vi.fn();
    render(<TextField field={field("", handleChange)} />);

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Asha Rao" } });

    expect(handleChange).toHaveBeenCalledWith("Asha Rao");
  });
});
