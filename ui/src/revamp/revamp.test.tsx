import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { REVAMP_KEY, RevampToggle, withRevamp } from "@/revamp";

let isNewView = true;
vi.mock("@/ui-version", () => ({ useUiVersion: () => ({ isNewView }) }));

const Current = () => <p>current screen</p>;
const Revamped = () => <p>revamped screen</p>;
const Screen = withRevamp(
  () => Promise.resolve({ default: Current }),
  () => Promise.resolve({ default: Revamped })
);

describe("revamp switch", () => {
  beforeEach(() => {
    localStorage.clear();
    isNewView = true;
  });

  it("shows the current UI by default", async () => {
    render(<Screen />);
    expect(await screen.findByText("current screen")).toBeInTheDocument();
  });

  it("flips every screen with one click, saved in local storage only", async () => {
    const user = userEvent.setup();
    render(
      <>
        <RevampToggle />
        <Screen />
      </>
    );
    await screen.findByText("current screen");
    await user.click(screen.getByRole("switch", { name: /Try the new look/ }));
    expect(await screen.findByText("revamped screen")).toBeInTheDocument();
    expect(localStorage.getItem(REVAMP_KEY)).toBe("on");
    await user.click(screen.getByRole("switch", { name: /Try the new look/ }));
    expect(await screen.findByText("current screen")).toBeInTheDocument();
    expect(localStorage.getItem(REVAMP_KEY)).toBeNull();
  });

  it("follows a change made in another tab", async () => {
    render(<Screen />);
    await screen.findByText("current screen");
    act(() => {
      localStorage.setItem(REVAMP_KEY, "on");
      window.dispatchEvent(new StorageEvent("storage", { key: REVAMP_KEY }));
    });
    expect(await screen.findByText("revamped screen")).toBeInTheDocument();
  });

  it("stays off and hides the switch when the classic kill switch is on", async () => {
    isNewView = false;
    localStorage.setItem(REVAMP_KEY, "on");
    render(
      <>
        <RevampToggle />
        <Screen />
      </>
    );
    expect(await screen.findByText("current screen")).toBeInTheDocument();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
  });
});
