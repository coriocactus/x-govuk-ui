import { expect, test } from "bun:test";
import { soundCues } from "x-govuk-ui";
import { soundFamilies } from "x-govuk-ui/internal";
import { bezier, easeDrawer, easeNumber, easeOut } from "../../packages/core/src/motion";
import { durationOf, ribbonsOf } from "../../site/examples/sound/shape";

test("every sound is in one family, and each draws as a ribbon a voice", () => {
  const listed = Object.values(soundFamilies).flat();
  expect([...listed].sort()).toEqual([...soundCues].sort());
  expect(new Set(listed).size).toBe(listed.length);
  for (const cue of soundCues) {
    expect(durationOf(cue)).toBeGreaterThan(0);
    expect(durationOf(cue)).toBeLessThan(0.5);
    for (const path of ribbonsOf(cue)) {
      expect(path).toMatch(/^M[\d. L-]+Z$/u);
    }
  }
});

test("a bezier curve is where CSS's cubic-bezier() is, at every share of its time", () => {
  // How far along each curve is at 5%, 10%, 25%, 50%, 75%, 90% and 99% of its time. The figures are
  // from Cardano's formula, which solves the curve's cubic for the point at a time. Chromium,
  // Firefox and WebKit give the same for cubic-bezier(), as the progress of a paused animation, to
  // six decimal places. The last curve is the jump of Radios' dot.
  const shares = [0.05, 0.1, 0.25, 0.5, 0.75, 0.9, 0.99];
  const figures: [readonly [number, number, number, number], number[]][] = [
    [
      easeOut,
      [0.215_033_5, 0.401_096_9, 0.764_864_7, 0.961_382_5, 0.996_894_2, 0.999_839_5, 0.999_999_9],
    ],
    [
      easeDrawer,
      [0.121_923_4, 0.269_820_7, 0.779_131_2, 0.954_809_4, 0.992_348_7, 0.998_969_2, 0.999_990_6],
    ],
    [
      [0.33, 0, 0.25, 1],
      [0.008_408_9, 0.037_063_3, 0.284_11, 0.765_374_9, 0.954_964, 0.993_630_8, 0.999_940_3],
    ],
  ];
  for (const [curve, values] of figures) {
    for (const [index, share] of shares.entries()) {
      expect(bezier(curve, share)).toBeCloseTo(values[index] ?? Number.NaN, 6);
    }
  }
  // A straight line is its own time, and every curve starts at 0 and ends at 1.
  expect(bezier([0.25, 0.25, 0.75, 0.75], 0.3)).toBeCloseTo(0.3, 8);
  expect(bezier(easeOut, 0)).toBeCloseTo(0, 8);
  expect(bezier(easeOut, 1)).toBeCloseTo(1, 8);
});

test("a number that is stopped first comes up to where it is at that moment", () => {
  // A Dial starts its turn again at each step of a drag, and stops the last turn first. The steps
  // can come faster than the frames. A stop that gave no value would leave the drum still while
  // they came, to catch up in one long glide once they stopped.
  const real = {
    now: performance.now,
    request: globalThis.requestAnimationFrame,
    cancel: globalThis.cancelAnimationFrame,
  };
  let clock = 1000;
  const frames = new Map<number, () => void>();
  performance.now = () => clock;
  globalThis.requestAnimationFrame = (frame) =>
    frames.set(frames.size + 1, () => frame(clock)).size;
  globalThis.cancelAnimationFrame = (id) => void frames.delete(id);
  try {
    const values: number[] = [];
    let completed = 0;
    const turn = easeNumber(10, 20, {
      seconds: 0.16,
      curve: easeOut,
      onUpdate: (value) => values.push(value),
      onComplete: () => completed++,
    });
    // No frame has come by the time it is stopped, 40ms in, a quarter of its time.
    clock += 40;
    turn.stop();
    expect(values).toEqual([10 + 10 * bezier(easeOut, 0.25)]);
    expect(turn.running).toBe(false);
    // Stopped, it asks for no more frames, gives no more values and never completes.
    expect(frames.size).toBe(0);
    turn.stop();
    expect(values.length).toBe(1);
    expect(completed).toBe(0);

    // Left to run, it gives a value at each frame, then the end itself, and completes once.
    const whole = easeNumber(0, 1, {
      seconds: 0.16,
      curve: easeOut,
      onUpdate: (value) => values.push(value),
      onComplete: () => completed++,
    });
    for (const elapsed of [80, 200]) {
      clock += elapsed;
      const [id, frame] = [...frames][0] ?? [];
      frames.delete(id ?? 0);
      frame?.();
    }
    expect(values.slice(1)).toEqual([bezier(easeOut, 0.5), 1]);
    expect(completed).toBe(1);
    expect(whole.running).toBe(false);
  } finally {
    performance.now = real.now;
    globalThis.requestAnimationFrame = real.request;
    globalThis.cancelAnimationFrame = real.cancel;
  }
});
