import { expect, test } from "vitest";
import { SHOTS, narration, TOTAL_FRAMES } from "../video/src/timeline.ts";
import { FPS } from "../video/src/theme.ts";

test("Ship a feature opens on the title and demonstrates the full workflow in order", () => {
  expect(SHOTS[0].kind).toBe("title");
  expect(SHOTS.filter(s => s.kind === "clip").map(s => s.vo)).toEqual([
    "plan", "workflow", "build", "done-gate", "review", "ship", "retro",
  ]);
  let frame = 0;
  for (const [i, line] of narration().entries()) {
    expect(line.start).toBeGreaterThanOrEqual(frame / FPS);
    expect(line.end).toBeGreaterThan(line.start);
    frame += SHOTS[i].frames;
    expect(line.end).toBeLessThanOrEqual(frame / FPS);
  }
  expect(frame).toBe(TOTAL_FRAMES);
});
