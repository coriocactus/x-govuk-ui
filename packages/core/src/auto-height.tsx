"use client";

import { type ComponentPropsWithRef, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { duration, easeOut, useMotionTiming } from "./motion";
import { useLatest, useMergedRef } from "./refs";

const curve = `cubic-bezier(${easeOut.join(", ")})`;
// Content rises into its place as it arrives, and goes on upward as it leaves. It leaves faster
// than it arrives, and travels less, so the content that arrives is what users watch. A little
// blur softens the frames in which the two overlap.
const away = { opacity: 0, translate: "0 -2px", filter: "blur(2px)" };
const below = { translate: "0 3px", filter: "blur(2px)" };
const there = { opacity: 1, translate: "0 0", filter: "blur(0px)" };

/**
 * Fades out content that is leaving an AutoHeight, and calls `left` once it has gone. The content
 * carries `data-leaving` meanwhile, which takes it out of the layout, so the box measures only
 * what takes its place. Returns a way to stop the fade, which shows the content as it was.
 * @internal
 */
export function fadeOut(element: HTMLElement, left: () => void) {
  const fade = element.animate([there, away], {
    duration: duration.fast * 1000,
    easing: curve,
    // It stays clear until it is taken off the page.
    fill: "forwards",
  });
  let current = true;
  // A fade that is stopped rejects, and nothing has left.
  fade.finished.then(
    () => current && left(),
    () => undefined,
  );
  return () => {
    current = false;
    fade.cancel();
  };
}

/** @internal The stage is a div, which takes every other prop. */
export type AutoHeightStageProps = ComponentPropsWithRef<"div"> & {
  /** Whether it is the stage on show. */
  show: boolean;
};

/**
 * One of the stages that an AutoHeight shows one at a time, for stages that leave the page when
 * they are not on show. A stage that stops showing stays while it fades out over the stage that
 * takes its place. It takes no input meanwhile, and screen readers pass over it.
 * @internal
 */
export function AutoHeightStage({ show, children, ref, ...props }: AutoHeightStageProps) {
  const element = useRef<HTMLDivElement>(null);
  const merged = useMergedRef(element, ref);
  const timing = useMotionTiming();
  // Whether it was on show at the last render, which says whether it starts to leave at this one.
  const [shown, setShown] = useState(show);
  const [leaving, setLeaving] = useState(false);
  if (shown !== show) {
    setShown(show);
    setLeaving(!show && !timing.reduced);
  }
  useLayoutEffect(() => {
    if (leaving && element.current) {
      return fadeOut(element.current, () => setLeaving(false));
    }
  }, [leaving]);
  if (!show && !leaving) {
    return null;
  }
  return (
    <div {...props} ref={merged} data-leaving={leaving || undefined} inert={leaving}>
      {children}
    </div>
  );
}

/**
 * Whether content is easing its own height, as a row that opens for an error message does, or a
 * box that folds.
 */
function folds(content: HTMLElement) {
  return content
    .getAnimations({ subtree: true })
    .some(
      (animation) =>
        animation instanceof CSSTransition &&
        (animation.transitionProperty === "grid-template-rows" ||
          animation.transitionProperty === "height"),
    );
}

/** @internal The box is a div, which takes every other prop. */
export type AutoHeightProps = ComponentPropsWithRef<"div"> & {
  /**
   * Names what the box shows, for a box that shows one thing at a time, such as a form's step.
   * The new content fades in each time the name changes.
   */
  stage?: string | number | null;
};

/**
 * A box that eases to the height of its content in one continuous movement. The content itself
 * changes at once, so it can take focus at once. The box sets the height it measures as a style,
 * and its stylesheet eases it. The first height replaces `auto`, which CSS cannot ease from, so
 * the box never eases as it first shows.
 *
 * The box eases a change that comes in one step, such as a new stage. It does not ease a change
 * that its content is easing already, such as an error message that opens under a question. It
 * keeps to the content's height at each frame then. Eased twice, the box would trail the content
 * and cut it short.
 *
 * Given a `stage`, the box fades the new content in as it eases. Content that carries
 * `data-leaving` is the old stage, kept while `fadeOut` fades it out. What stands beside it then
 * fades in from clear beneath it, as Cookie banner's confirmation does beneath its question.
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
  const [following, setFollowing] = useState(false);
  const [moving, setMoving] = useState(false);
  const [fading, setFading] = useState(false);
  const timing = useMotionTiming();
  const known = useLatest(height);
  // A new stage is eased, whatever is folding inside the old one.
  const staged = useRef(false);
  const measure = () => {
    const content = inner.current;
    if (content && content.offsetHeight !== known.current) {
      setFollowing(!staged.current && folds(content));
      setHeight(content.offsetHeight);
    }
  };
  // A new stage rises a little as it fades in, so it does not cut in while the box moves. The
  // first stage does not fade, as the box does not ease as it first shows.
  const shown = useRef(stage);
  useLayoutEffect(() => {
    if (shown.current === stage) {
      return;
    }
    shown.current = stage;
    staged.current = true;
    const content = inner.current;
    if (timing.reduced || !content) {
      return;
    }
    // What stands beside the content that is leaving takes its place, and fades in from clear as
    // the other fades out over it. Where no content is kept as it leaves, the old stage is gone
    // already. The new one then starts part shown, so the box is never empty.
    const leaving = [...content.querySelectorAll("[data-leaving]")];
    const arriving = new Set(
      leaving.flatMap((element) => [...(element.parentElement?.children ?? [])]),
    );
    for (const element of leaving) {
      arriving.delete(element);
    }
    const from = { ...below, opacity: leaving.length > 0 ? 0 : 0.4 };
    const fades = [...(leaving.length > 0 ? arriving : [content])].map((element) =>
      element.animate([from, there], { duration: duration.medium * 1000, easing: curve }),
    );
    setFading(true);
    let current = true;
    // A fade that is cancelled ends too.
    void Promise.allSettled(fades.map((fade) => fade.finished)).then(() => {
      if (current) {
        setFading(false);
      }
    });
    return () => {
      current = false;
      setFading(false);
      // A stage that changes again starts its fade again.
      for (const fade of fades) {
        fade.cancel();
      }
    };
  }, [stage, timing.reduced]);
  // The content is measured as each render is drawn, before the browser paints it, so the box
  // clips new content from its first frame. An observer reports a new size only after that frame
  // is painted, with the new content drawn over whatever is beneath the box.
  useLayoutEffect(() => {
    measure();
    staged.current = false;
  });
  // The observer finds a change that comes without a render, such as words that wrap as the page
  // narrows, or a row that starts to open.
  const measured = useLatest(measure);
  useLayoutEffect(() => {
    const element = inner.current;
    if (!element) {
      return;
    }
    const observer = new ResizeObserver(() => measured.current());
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  // While the content eases its own height, the box takes that height at the start of each frame.
  // The observer is told of a new size after the frame is laid out, and React would set the
  // height after the paint, so the box would stay a frame behind the content. Setting the height
  // as the observer runs would resize what is around the box too late for the observers there,
  // which the browser reports as an error. One frame more catches the height the content ends at.
  useLayoutEffect(() => {
    if (!following) {
      return;
    }
    let last = false;
    const follow = () => {
      const content = inner.current;
      if (!content) {
        return;
      }
      if (content.offsetHeight !== known.current) {
        flushSync(() => setHeight(content.offsetHeight));
      }
      if (!last) {
        last = !folds(content);
        frame = requestAnimationFrame(follow);
      }
    };
    let frame = requestAnimationFrame(follow);
    return () => cancelAnimationFrame(frame);
  }, [following]);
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
      data-following={following || undefined}
      style={{ ...style, height: height ?? undefined }}
    >
      <div ref={inner}>{children}</div>
    </div>
  );
}
