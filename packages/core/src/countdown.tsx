"use client";

import { type CSSProperties, useLayoutEffect, useRef } from "react";

export type CountdownProps = {
  /** How long the line takes, in milliseconds. */
  time: number;
  /** Whether its card is open. A card that opens again before it has gone starts its time again. */
  open?: boolean;
  /** Keeps the time without showing the line. */
  hidden?: boolean;
  /** Runs as the time runs out, for a card with no timer of its own. */
  onEnd?: () => void;
};

/**
 * A line along the foot of a card that shrinks as its time runs out, for a Callout or a toast that
 * closes by itself. It runs in CSS, which stops it while users are on the card. A Callout has no
 * other clock, so what users see is always the time left. Base UI keeps a toast's time. Give it a
 * new `key` when its time changes.
 * @internal
 */
export function Countdown({ time, open = true, hidden = false, onEnd }: CountdownProps) {
  const line = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (!open) {
      return;
    }
    for (const clock of line.current?.getAnimations() ?? []) {
      clock.currentTime = 0;
    }
  }, [open]);
  return (
    <span
      ref={line}
      className="x-govuk-ui-countdown"
      data-hidden={hidden || undefined}
      style={{ "--x-govuk-ui-countdown-time": `${time}ms` } as CSSProperties}
      aria-hidden="true"
      onAnimationEnd={onEnd}
    />
  );
}
