import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import PatientHealthStep from "./PatientHealthStep";

describe("PatientHealthStep: three steps", () => {
  it("asks for a complaint before moving on, and offers the declaration only on the last step", async () => {
    const user = userEvent.setup();
    const onContinue = vi.fn();
    render(<PatientHealthStep onContinue={onContinue} />);
    const next = await screen.findByRole("button", { name: /^next: presenting illness$/i });
    expect(screen.queryByRole("button", { name: /next: declaration/i })).not.toBeInTheDocument();

    await user.click(next);
    expect(await screen.findByText(/medical diagnosis is required/i)).toBeVisible();

    await user.type(screen.getByLabelText(/problem 1/i, { selector: "input" }), "Knee pain");
    await user.type(screen.getByLabelText(/duration 1/i, { selector: "input" }), "2");
    await user.click(screen.getByRole("combobox", { name: /period 1/i }));
    await user.click(await screen.findByRole("option", { name: "Days" }));
    await user.click(screen.getByRole("button", { name: /^next: presenting illness$/i }));
    await user.click(await screen.findByRole("radio", { name: "Pattern" }));
    await user.click(screen.getByRole("button", { name: /^next: lab findings and more$/i }));
    expect(await screen.findByText("Describe the pattern for this problem")).toBeVisible();
    expect(screen.queryByRole("button", { name: /next: declaration/i })).not.toBeInTheDocument();
    await user.type(screen.getByLabelText(/describe the pattern/i), "at night");
    await user.click(screen.getByRole("button", { name: /^next: lab findings and more$/i }));

    expect(screen.getByRole("button", { name: /next: declaration/i })).toBeVisible();
    expect(onContinue).not.toHaveBeenCalled();
  });
});
