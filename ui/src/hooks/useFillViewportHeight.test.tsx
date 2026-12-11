import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useFillViewportHeight } from "./useFillViewportHeight";

function Probe() {
  const [ref, style] = useFillViewportHeight();
  return <div ref={ref} style={style} data-testid="page" />;
}

const screenIsWide = (matches: boolean) => vi.stubGlobal("matchMedia", () => ({ matches }));

describe("useFillViewportHeight", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("fills the window on a wide screen", () => {
    screenIsWide(true);
    vi.stubGlobal("innerHeight", 900);
    render(<Probe />);
    expect(screen.getByTestId("page").style.height).toBe("876px");
  });

  it("leaves the height alone on a narrow screen", () => {
    screenIsWide(false);
    render(<Probe />);
    expect(screen.getByTestId("page").style.height).toBe("");
  });
});
