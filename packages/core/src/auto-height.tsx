"use client";

import {
  type ComponentPropsWithRef,
  type ReactNode,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { duration, easeOut, useMotionTiming } from "./motion";
import { useLatest, useMergedRef } from "./refs";

const curve = `cubic-bezier(${easeOut.join(", ")})`;
// Content rises into its place as it arrives, and goes on upward as it leaves. It leaves faster
// than it arrives, and travels less, so the content that arrives is what users watch. A little
// blur softens the frames in which the two overlap.
const blurred = "blur(2px)";
const there = { opacity: 1, translate: "0 0", filter: "blur(0px)" };

/**
 * Where content in an AutoHeight arrives from, and where it leaves to. That is from below and
 * upward, unless the box says which side content comes from. The sides follow the writing
 * direction.
 */
function ways(element: HTMLElement) {
  const box = element.closest<HTMLElement>(".x-govuk-ui-auto-height");
  if (!box?.dataset.from) {
    return { arrive: "0 3px", leave: "0 -2px" };
  }
  const right = (box.dataset.from === "end") === (getComputedStyle(box).direction === "ltr");
  return right ? { arrive: "8px 0", leave: "-4px 0" } : { arrive: "-8px 0", leave: "4px 0" };
}

/**
 * Fades out content that is leaving an AutoHeight, and calls `left` once it has gone. The content
 * carries `data-leaving` meanwhile, which takes it out of the layout, so the box measures only
 * what takes its place. Returns a way to stop the fade, which shows the content as it was.
 * @internal
 */
export function fadeOut(element: HTMLElement, left: () => void) {
  const away = { opacity: 0, translate: ways(element).leave, filter: blurred };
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

/** @internal */
export type AutoHeightStagesProps = {
  /** Names the content, as the AutoHeight's own `stage` does. */
  stage: string | number | null;
  /** Goes on the box around each stage. */
  className?: string;
  children: ReactNode;
};

/**
 * What an AutoHeight shows, for content that is replaced as its `stage` changes. The old content
 * stays as it last was while it fades out, so whoever gives the content gives only what shows now.
 * A part that knows all its stages can write each as an AutoHeightStage instead.
 * @internal
 */
export function AutoHeightStages({ stage, children, className }: AutoHeightStagesProps) {
  const [now, setNow] = useState({ stage, children });
  const [before, setBefore] = useState<typeof now | null>(null);
  if (now.stage !== stage) {
    setBefore(now);
  }
  if (now.stage !== stage || now.children !== children) {
    setNow({ stage, children });
  }
  return [before, now].map(
    (each) =>
      each && (
        <AutoHeightStage key={String(each.stage)} show={each.stage === stage} className={className}>
          {each.children}
        </AutoHeightStage>
      ),
  );
}

/** The properties by which the library's parts ease their own height. */
const eased = new Set(["grid-template-rows", "height"]);

/**
 * Whether content is easing its own height, as a row that opens for an error message does, or a
 * box that folds. Content that is leaving is out of the layout, so it does not count.
 */
function folds(content: HTMLElement) {
  return content.getAnimations({ subtree: true }).some((animation) => {
    const target = animation.effect instanceof KeyframeEffect ? animation.effect.target : null;
    return (
      animation instanceof CSSTransition &&
      eased.has(animation.transitionProperty) &&
      !target?.closest("[data-leaving]")
    );
  });
}

/**
 * Gives a floating card its new size at once, as Base UI sees it, while a box inside it eases, such
 * as a Tour's card at a new step. Base UI places a card by its size. A card that grew step by step
 * would be placed for its old size, and would change sides part of the way, where it stopped
 * fitting. A margin makes up the difference to the size the card ends at, on the height's own
 * curve and from the same moment. It is on the side away from the anchor, so the card's edge by the
 * anchor stays still.
 */
function reserve(box: HTMLElement, height: CSSTransition) {
  const card = box.closest<HTMLElement>(".x-govuk-ui-floating-positioner > *");
  const { effect } = height;
  if (!card || !(effect instanceof KeyframeEffect)) {
    return;
  }
  const [from = 0, to = 0] = effect
    .getKeyframes()
    .map((keyframe) => Number.parseFloat(String(keyframe.height)));
  const side = card.dataset.side === "top" ? "marginTop" : "marginBottom";
  const { duration, easing } = effect.getTiming();
  const margin = card.animate([{ [side]: `${to - from}px` }, { [side]: "0px" }], {
    duration,
    easing,
  });
  // Left to themselves, the two can start a frame apart, and the size would then be out.
  height.startTime = document.timeline.currentTime;
  margin.startTime = height.startTime;
  return margin;
}

/** @internal The box is a div, which takes every other prop. */
export type AutoHeightProps = ComponentPropsWithRef<"div"> & {
  /**
   * Names what the box shows, for a box that shows one thing at a time, such as a form's step.
   * The new content fades in each time the name changes.
   */
  stage?: string | number | null;
  /**
   * The side a new stage comes from, for stages in a row, such as the sources of a citation. The
   * old stage leaves by the other side. Without it, a new stage rises into place.
   */
  from?: "start" | "end";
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
  from,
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
  // The height is the content's own, to a part of a pixel. Rounded, the box would be up to half a
  // pixel out at each frame it follows its content, and what is beneath would shake. A height is
  // new when it differs by a hundredth of a pixel, which is less than the least a browser lays
  // out. The same height read at two places on the page can differ by less, and is no change. It
  // is read from the style, which leaves out any scale, such as of a popup that grows as it opens.
  const tall = (content: HTMLElement) => Number.parseFloat(getComputedStyle(content).height) || 0;
  const changed = (content: HTMLElement) =>
    known.current === null || Math.abs(tall(content) - known.current) >= 0.01;
  const measure = () => {
    const content = inner.current;
    if (content && changed(content)) {
      setFollowing(false);
      setHeight(tall(content));
    }
  };
  // The frame at which the box next takes the height of content that eases itself, or 0.
  const frame = useRef(0);
  // A new stage rises a little as it fades in, so it does not cut in while the box moves. The
  // first stage does not fade, as the box does not ease as it first shows.
  const shown = useRef(stage);
  useLayoutEffect(() => {
    if (shown.current === stage) {
      return;
    }
    shown.current = stage;
    // A new stage is eased, whatever was folding in the old one.
    cancelAnimationFrame(frame.current);
    frame.current = 0;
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
    const first = {
      opacity: leaving.length > 0 ? 0 : 0.4,
      translate: ways(content).arrive,
      filter: blurred,
    };
    const fades = [...(leaving.length > 0 ? arriving : [content])].map((element) =>
      element.animate([first, there], { duration: duration.medium * 1000, easing: curve }),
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
  // While the content eases its own height, the box takes that height at the start of each frame,
  // and does not ease it again. The content says when it starts, by the event that every CSS
  // transition sends before its first frame. The observer would find the new size only after
  // that frame is laid out, and React would set the height after the paint, so the box would stay
  // a frame behind. What is beneath it would then jump at the first frame, and again at the last.
  // Setting the height as the observer runs is no better. It resizes what is around the box too
  // late for the observers there, which the browser reports as an error.
  const follow = useLatest(() => {
    const content = inner.current;
    frame.current = 0;
    if (!content) {
      return;
    }
    if (changed(content)) {
      flushSync(() => {
        setFollowing(true);
        setHeight(tall(content));
      });
    }
    // One frame more catches the height the content ends at.
    if (folds(content) || !ending.current) {
      ending.current = !folds(content);
      frame.current = requestAnimationFrame(() => follow.current());
    }
  });
  const ending = useRef(false);
  useLayoutEffect(() => {
    const content = inner.current;
    if (!content) {
      return;
    }
    const start = (event: TransitionEvent) => {
      const leaving = event.target instanceof Element && event.target.closest("[data-leaving]");
      if (eased.has(event.propertyName) && !leaving && !frame.current) {
        ending.current = false;
        frame.current = requestAnimationFrame(() => follow.current());
      }
    };
    content.addEventListener("transitionrun", start);
    return () => {
      content.removeEventListener("transitionrun", start);
      cancelAnimationFrame(frame.current);
    };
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
    const reserved = box.current && reserve(box.current, running[0] as CSSTransition);
    let current = true;
    // A transition that is cancelled, as when the box stops being displayed, ends the movement too.
    void Promise.allSettled(running.map((animation) => animation.finished)).then(() => {
      if (current) {
        setMoving(false);
      }
    });
    return () => {
      current = false;
      reserved?.cancel();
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
      data-from={from}
      style={{ ...style, height: height ?? undefined }}
    >
      <div ref={inner}>{children}</div>
    </div>
  );
}
