"use client";

import { type ComponentPropsWithRef, useLayoutEffect, useRef, useState } from "react";
import { duration, easeOut, useMotionTiming } from "./motion";
import { useMergedRef } from "./refs";

/** @internal The box is a div, which takes every other prop. */
export type AutoHeightProps = ComponentPropsWithRef<"div"> & {
  /**
   * Names what the box shows, for a box that shows one thing at a time, such as a form's step.
   * The content fades in each time the name changes.
   */
  stage?: string | number | null;
};

/**
 * A box that eases to the height of its content in one continuous movement. The content itself
 * changes at once, so it can take focus at once. Given a `stage`, the box fades the new content in
 * as it eases. Cookie banner uses it, so its confirmation fades in while the banner eases to the
 * new height. The box sets the height it measures as a style, and its stylesheet eases it. The
 * first height replaces `auto`, which CSS cannot ease from, so the box never eases as it first
 * shows.
 * @internal
 */
export function AutoHeight({
  stage,
  className = "",
  style,
  children,
  ref,
  ...props
}: AutoHeightProps) {
  const box = useRef<HTMLDivElement>(null);
  const merged = useMergedRef(box, ref);
  const inner = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | null>(null);
  const [moving, setMoving] = useState(false);
  const [fading, setFading] = useState(false);
  const timing = useMotionTiming();
  // A new stage rises a little as it fades in, so it does not cut in while the box moves. The
  // first stage does not fade, as the box does not ease as it first shows. The browser runs the
  // fade, which starts again from clear if the stage changes while it runs.
  const shown = useRef(stage);
  useLayoutEffect(() => {
    if (shown.current === stage) {
      return;
    }
    shown.current = stage;
    const fade = timing.reduced
      ? undefined
      : inner.current?.animate(
          [
            { opacity: 0, translate: "0 3px" },
            { opacity: 1, translate: "0 0" },
          ],
          { duration: duration.medium * 1000, easing: `cubic-bezier(${easeOut.join(", ")})` },
        );
    if (!fade) {
      return;
    }
    setFading(true);
    let current = true;
    // A fade that is cancelled ends too.
    void Promise.allSettled([fade.finished]).then(() => {
      if (current) {
        setFading(false);
      }
    });
    return () => {
      current = false;
      setFading(false);
    };
  }, [stage, timing.reduced]);
  // The content is measured as each render is drawn, before the browser paints it, so the box
  // clips new content from its first frame. An observer reports a new size only after that frame
  // is painted, with the new content drawn over whatever is beneath the box.
  useLayoutEffect(() => {
    setHeight(inner.current?.offsetHeight ?? null);
  });
  // The observer finds a change that comes without a render, such as words that wrap as the page
  // narrows.
  useLayoutEffect(() => {
    const element = inner.current;
    if (!element) {
      return;
    }
    const observer = new ResizeObserver(() => setHeight(element.offsetHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Only a new height starts a transition.
  useLayoutEffect(() => {
    // To list the box's animations, the browser works out its styles, which starts the transition
    // to a new height. None starts under reduced motion, or while the box is not displayed.
    const running = (box.current?.getAnimations() ?? []).filter(
      (animation) =>
        animation instanceof CSSTransition && animation.transitionProperty === "height",
    );
    setMoving(running.length > 0);
    if (running.length === 0) {
      return;
    }
    let current = true;
    // A transition that is cancelled, as when the box stops being displayed, ends the movement too.
    void Promise.allSettled(running.map((animation) => animation.finished)).then(() => {
      if (current) {
        setMoving(false);
      }
    });
    return () => {
      current = false;
    };
  }, [height]);
  return (
    <div
      {...props}
      ref={merged}
      className={`x-govuk-ui-auto-height ${className}`.trim()}
      // It clips its content only while its height changes or a stage fades in. At rest, anything
      // that reaches outside it, such as a Date input's turning drum or a focus ring, shows in
      // full. A stage that fades in starts below its place. Unclipped, it would reach below a box
      // that scrolls, which would scroll to the part that takes focus, and scroll back as the fade
      // ends.
      data-moving={moving || fading || undefined}
      style={{ ...style, height: height ?? undefined }}
    >
      <div ref={inner}>{children}</div>
    </div>
  );
}
