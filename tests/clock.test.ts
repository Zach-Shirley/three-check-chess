// Timed games: time controls and the clock face (src/ui/clock.tsx).
import { describe, expect, it } from "vitest";
import { formatClock, freshClock, timeControl } from "../src/ui/clock";

describe("clock", () => {
  it("formats minutes and seconds, and tenths under ten seconds", () => {
    expect(formatClock(180_000)).toBe("3:00");
    expect(formatClock(61_200)).toBe("1:02");
    expect(formatClock(9_870)).toBe("9.8");
    expect(formatClock(-5)).toBe("0.0");
  });

  it("starts both sides with the full time, and Off has no clock", () => {
    expect(freshClock(timeControl("5+3"))).toEqual({ control: "5+3", remaining: { white: 300_000, black: 300_000 } });
    expect(timeControl("5+3").increment).toBe(3);
    expect(freshClock(timeControl("off"))).toBeNull();
    expect(timeControl("nonsense").id).toBe("off");
  });
});
