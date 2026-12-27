import { expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ScanStep } from "./ScanStep";

const version = vi.hoisted(() => ({ isNewView: false }));
vi.mock("../../ui-version", () => ({ useUiVersion: () => version }));
vi.mock("../ChakraScan/ChakraManualEntry", () => ({ ChakraManualEntry: () => <p>Manual entry</p> }));

it.each([false, true])("offers manual entry only, new view %s", (isNewView) => {
  version.isNewView = isNewView;
  render(<ScanStep title="Pre scan" value={[]} onChange={vi.fn()} availableChakras={[]} />);
  expect(screen.getByText("Manual entry")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Voice/ })).not.toBeInTheDocument();
});
