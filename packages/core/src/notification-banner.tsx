"use client";

import {
  type ComponentPropsWithRef,
  createContext,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Button, type ButtonProps } from "./button";
import { useControllableState } from "./controllable-state";
import { chain } from "./events";
import { CrossIcon } from "./icons";
import { useLabels } from "./labels";
import { useMotionTiming } from "./motion";
import { useMergedRef } from "./refs";
import { useScopeSound } from "./sound-scope";
import { FLICK_DISTANCE, FLICK_SPEED, SWIPE_DISTANCE } from "./swipe";

/*
 * GOV.UK's notification banner, and a way for users to dismiss it that a service opts into.
 *
 * A banner shows while it is `open`. A dismissible banner sits in a container. As the banner goes,
 * it fades, and carries on a little way if it was dragged. The container then closes up the space
 * the banner leaves, by a grid row that eases to no height, as an error message's box does. The
 * banner stays on the page until the container's transitions end. A banner that is not dismissible
 * has no container, so its markup is GOV.UK's alone, and it goes at once.
 *
 * A banner that goes while it has focus gives focus to the element that takes its place, so users
 * carry on reading from where it was.
 */

/** The words a notification banner writes, which a LabelsProvider can change. */
export type NotificationBannerLabels = {
  /** The title of an important banner that is given no `title`. */
  important: string;
  /** The title of a success banner that is given no `title`. */
  success: string;
  /** Names the × that dismisses a banner. */
  dismiss: string;
};

export const defaultNotificationBannerLabels: NotificationBannerLabels = {
  important: "Important",
  success: "Success",
  dismiss: "Dismiss notification",
};

export type NotificationBannerProps = Omit<ComponentPropsWithRef<"div">, "title" | "autoFocus"> & {
  /**
   * `important` tells users about something that affects them. `success` confirms that something
   * they did has worked.
   */
  type?: "important" | "success";
  /** The banner's title. By default, its type's label, such as Important. */
  title?: ReactNode;
  /** The title's heading level. */
  titleLevel?: 2 | 3 | 4 | 5 | 6;
  /**
   * A success banner takes focus when it appears, as GOV.UK's does, so screen readers announce it.
   * Turn this off when the banner is part of the page from the start.
   */
  autoFocus?: boolean;
  /**
   * Lets users dismiss the banner, by a × in its bar or by dragging it sideways. It then fades
   * away, and the content beneath it moves up into its place. Leave it off for a message that users
   * must not miss.
   */
  dismissible?: boolean;
  /**
   * Whether the banner shows. Leave it out to let the banner keep track, from `defaultOpen`. A
   * banner that is not dismissible goes at once when it closes.
   */
  open?: boolean;
  /** Whether the banner shows at first, when `open` is left out. */
  defaultOpen?: boolean;
  /** Called with `false` when users dismiss the banner. */
  onOpenChange?: (open: boolean) => void;
  /** Words for this banner, which come before a LabelsProvider's. */
  labels?: Partial<NotificationBannerLabels>;
  children: ReactNode;
};

/**
 * GOV.UK's notification banner, with a coloured title bar over the message. An important banner is
 * a region named by its title. A success banner is an alert. It plays the success sound as it
 * appears, and takes focus. Put the message in `NotificationBannerHeading` when it is short. It is
 * a `NotificationBannerRoot` holding a `NotificationBannerHeader` with its
 * `NotificationBannerTitle` and, when it is dismissible, its `NotificationBannerClose`, and a
 * `NotificationBannerContent`, which compose a banner of your own.
 */
export function NotificationBanner({
  type = "important",
  title,
  titleLevel = 2,
  dismissible = false,
  labels,
  children,
  ...props
}: NotificationBannerProps) {
  const words = useLabels("notificationBanner", defaultNotificationBannerLabels, labels);
  return (
    <NotificationBannerRoot {...props} type={type} dismissible={dismissible}>
      <NotificationBannerHeader>
        <NotificationBannerTitle level={titleLevel}>{title ?? words[type]}</NotificationBannerTitle>
        {dismissible && <NotificationBannerClose label={words.dismiss} />}
      </NotificationBannerHeader>
      <NotificationBannerContent>{children}</NotificationBannerContent>
    </NotificationBannerRoot>
  );
}

/** The id of a banner's title, which names the banner, and the way to close the banner. */
const BannerContext = createContext<{ titleId: string; close: () => void } | null>(null);

export type NotificationBannerRootProps = Omit<
  NotificationBannerProps,
  "title" | "titleLevel" | "labels"
> & {
  /**
   * The id of its title, which names it. Its `NotificationBannerTitle` takes the id from it. One is
   * generated when it is left out.
   */
  titleId?: string;
};

/**
 * How a dragged banner fades. It stays solid until letting go would dismiss it, at
 * `SWIPE_DISTANCE`. Past that, it fades gently, slowly at each end, over this share of its own
 * width, so a wide banner and a phone's feel alike. While it is held, it never fades below
 * `HELD_OPACITY`.
 */
const FADE_ACROSS = 0.75;
const HELD_OPACITY = 0.4;

/**
 * Pixels across. A banner let go carries on this far as it fades, as a toast does. A toast goes
 * further, but a banner thrown as far would leave its column on a phone before it had faded.
 */
const THROW = 80;

/** The controls that a drag never starts from, so a press on one keeps its own action. */
const CONTROL =
  'a, button, input, select, textarea, label, summary, [contenteditable], [role="button"]';

/**
 * A banner of your own. Put a `NotificationBannerHeader` in it, with its title, then a
 * `NotificationBannerContent`. A dismissible banner's class, style and `ref` go on the banner, not
 * on the container around it.
 *
 * Dismissible, it follows a sideways drag and lifts, as a toast does. Past 40 pixels, where letting
 * go dismisses it, it fades a little. Let go there, or flicked, it carries on a little way as it
 * fades out. Let go sooner, it eases back. A finger drags it by anywhere but a control. A mouse or pen drags it by its bar,
 * because they select the message's words by dragging.
 */
export function NotificationBannerRoot({
  type = "important",
  titleId: givenTitleId,
  autoFocus = true,
  dismissible = false,
  open: givenOpen,
  defaultOpen = true,
  onOpenChange,
  children,
  className = "",
  style,
  ref,
  onPointerDown,
  ...props
}: NotificationBannerRootProps) {
  const generated = useId();
  const titleId = givenTitleId ?? generated;
  const banner = useRef<HTMLDivElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const success = type === "success";
  const timing = useMotionTiming();
  const play = useScopeSound();
  const [open, setOpen] = useControllableState(givenOpen, defaultOpen, onOpenChange);
  // The banner stays on the page after it closes, until it has gone.
  const [shown, setShown] = useState(open);
  if (open && !shown) {
    setShown(true);
  }
  const closing = shown && !open;
  // How far across a banner was dragged as it was let go, so it slides on from there. A banner
  // that opens again, or that a service keeps open, forgets it.
  const [thrown, setThrown] = useState<number | null>(null);
  if (open && thrown !== null) {
    setThrown(null);
  }
  useEffect(() => {
    if (shown && success && autoFocus) {
      banner.current?.focus();
    }
  }, [shown, success, autoFocus]);

  useLayoutEffect(() => {
    const outer = container.current ?? banner.current;
    if (!closing || !outer) {
      return;
    }
    if (outer.contains(outer.ownerDocument.activeElement)) {
      focusInPlaceOf(outer);
    }
    if (!dismissible || timing.reduced) {
      setShown(false);
      return;
    }
    outer.inert = true;
    // The gap its group keeps after it, or before it when it is last, closes with it. Otherwise
    // the content beneath would jump by the gap as the container leaves the page.
    const parent = outer.parentElement;
    const gap = parent ? Number.parseFloat(getComputedStyle(parent).rowGap) || 0 : 0;
    let side: "marginBottom" | "marginTop" | null = null;
    if (outer.nextElementSibling) {
      side = "marginBottom";
    } else if (outer.previousElementSibling) {
      side = "marginTop";
    }
    if (side) {
      outer.style[side] = `${-gap}px`;
    }
    // Listing the container's animations starts the transitions that closing asks for. They end
    // after the banner's own, which they wait for.
    const running = outer.getAnimations();
    let waiting = true;
    // A transition that is cancelled, as when the banner stops being displayed, ends the wait too.
    void Promise.allSettled(running.map((animation) => animation.finished)).then(() => {
      if (waiting) {
        setShown(false);
      }
    });
    return () => {
      waiting = false;
      outer.inert = false;
      if (side) {
        outer.style[side] = "";
      }
    };
  }, [closing, dismissible, timing.reduced]);

  const mergedRef = useMergedRef(banner, ref);
  if (!shown) {
    return null;
  }

  const close = () => setOpen(false);

  const press = (event: ReactPointerEvent<HTMLDivElement>) => {
    const target = event.target as Element;
    if (event.button !== 0 || !event.isPrimary || target.closest(CONTROL)) {
      return;
    }
    const touch = event.pointerType === "touch";
    // A mouse or pen selects the message's words by dragging, so they drag the banner by its bar.
    if (!touch && target.closest(".x-govuk-ui-notification-banner-content")) {
      return;
    }
    // A press in the bar starts no selection of its own, and keeps one that users have made.
    if (!touch) {
      event.preventDefault();
    }
    const element = event.currentTarget;
    const holder = container.current!;
    const view = element.ownerDocument.defaultView;
    const pointer = event.pointerId;
    const start = { x: event.clientX, y: event.clientY, time: event.timeStamp };
    let moved = false;
    let fadeAcross = 0;
    const end = () => {
      view?.removeEventListener("pointermove", move);
      view?.removeEventListener("pointerup", up);
      view?.removeEventListener("pointercancel", cancel);
      holder.removeAttribute("data-dragging");
      // From here, the banner eases back, or carries on and fades as it closes.
      element.style.transform = "";
      element.style.opacity = "";
      // Once the banner has eased back, its container clips at its own edges again. A banner that
      // closes leaves the page with its container.
      requestAnimationFrame(async () => {
        await Promise.allSettled(element.getAnimations().map((animation) => animation.finished));
        if (!holder.matches("[data-dragging], [data-closing]")) {
          holder.removeAttribute("style");
        }
      });
    };
    function move(next: PointerEvent) {
      if (next.pointerId !== pointer) {
        return;
      }
      const dx = next.clientX - start.x;
      const dy = next.clientY - start.y;
      if (!moved) {
        if (dx === 0 && dy === 0) {
          return;
        }
        moved = true;
        // The banner captures the pointer, so its grabbing cursor shows wherever the pointer goes.
        holder.setAttribute("data-dragging", "");
        widen(holder);
        fadeAcross = FADE_ACROSS * element.offsetWidth;
        try {
          element.setPointerCapture(pointer);
        } catch {
          // A pointer that a script makes, as a test does, cannot be captured.
        }
      }
      // It follows the pointer across, and gives a little up and down, as a rubber band does. Past
      // the distance that dismisses it, it fades a little.
      element.style.transform = `translate(${dx}px, ${Math.sign(dy) * Math.abs(dy) ** 0.5}px)`;
      const share = Math.min(1, Math.max(0, Math.abs(dx) - SWIPE_DISTANCE) / fadeAcross);
      element.style.opacity = String(1 - (1 - HELD_OPACITY) * share * share * (3 - 2 * share));
    }
    function up(last: PointerEvent) {
      if (last.pointerId !== pointer) {
        return;
      }
      end();
      if (!moved) {
        return;
      }
      const dx = last.clientX - start.x;
      const across = Math.abs(dx);
      const speed = across / Math.max(1, last.timeStamp - start.time);
      const flicked =
        across >= FLICK_DISTANCE &&
        across >= Math.abs(last.clientY - start.y) &&
        speed >= FLICK_SPEED;
      if (across > SWIPE_DISTANCE || flicked) {
        setThrown(dx);
        play("close");
        close();
      }
    }
    function cancel(last: PointerEvent) {
      if (last.pointerId === pointer) {
        end();
      }
    }
    view?.addEventListener("pointermove", move);
    view?.addEventListener("pointerup", up);
    view?.addEventListener("pointercancel", cancel);
  };

  // A service's own cue for the banner's arrival comes before the banner's. SoundScope plays the
  // cue of the element that arrives on the page, so a container carries it too.
  const cue = (props as { "data-sound-enter"?: string })["data-sound-enter"];
  const arrival = cue ?? (success ? "success" : undefined);
  const element = (
    // biome-ignore lint/a11y/useAriaPropsSupportedByRole: Both of its roles, region and alert, can be named by the title.
    <div
      {...props}
      ref={mergedRef}
      className={`x-govuk-ui-notification-banner ${className}`.trim()}
      // A banner let go across carries on a little way as it fades. Otherwise it only fades.
      style={
        closing && thrown !== null
          ? { ...style, transform: `translateX(${thrown + Math.sign(thrown) * THROW}px)` }
          : style
      }
      data-type={type}
      role={success ? "alert" : "region"}
      aria-labelledby={props["aria-labelledby"] ?? titleId}
      tabIndex={props.tabIndex ?? (success ? -1 : undefined)}
      data-sound-enter={dismissible ? cue : arrival}
      onPointerDown={dismissible ? chain(onPointerDown, press) : onPointerDown}
    >
      <BannerContext value={{ titleId, close }}>{children}</BannerContext>
    </div>
  );
  if (!dismissible) {
    return element;
  }
  return (
    <div
      ref={container}
      className="x-govuk-ui-notification-banner-container"
      data-closing={closing || undefined}
      data-sound-enter={arrival}
    >
      {element}
    </div>
  );
}

/**
 * Widens a dragged banner's container across, to the edges of the nearest box that scrolls or
 * clips across, or of the window. The container then clips the banner only there, so the banner
 * floats free and its shadow shows whole, as a toast's does, and still nothing scrolls sideways.
 * Its stylesheet sets its margin across to the negative of its padding. Both grow alike, so
 * nothing on the page moves.
 */
function widen(holder: HTMLElement) {
  const page = holder.ownerDocument.documentElement;
  let edges = { left: 0, right: page.clientWidth };
  for (let box = holder.parentElement; box && box !== page; box = box.parentElement) {
    if (getComputedStyle(box).overflowX !== "visible") {
      const left = box.getBoundingClientRect().left + box.clientLeft;
      edges = { left, right: left + box.clientWidth };
      break;
    }
  }
  const own = holder.getBoundingClientRect();
  const look = getComputedStyle(holder);
  const left = Number.parseFloat(look.paddingLeft) + Math.max(0, own.left - edges.left);
  const right = Number.parseFloat(look.paddingRight) + Math.max(0, edges.right - own.right);
  holder.style.padding = `0 ${right}px 0 ${left}px`;
  holder.style.marginLeft = `${-left}px`;
  holder.style.marginRight = `${-right}px`;
}

/**
 * Gives focus to the element that takes a banner's place as it goes. That is the next element
 * beside it, or else the one before, or else the box it is in. The element takes focus for as long
 * as it has it, without becoming a Tab stop, as the content does that a Skip link moves focus to.
 * The next Tab then carries on from where the banner was, and screen readers read on from there.
 */
function focusInPlaceOf(gone: HTMLElement) {
  const places: Element[] = [];
  for (let next = gone.nextElementSibling; next; next = next.nextElementSibling) {
    places.push(next);
  }
  for (let before = gone.previousElementSibling; before; before = before.previousElementSibling) {
    places.push(before);
  }
  if (gone.parentElement) {
    places.push(gone.parentElement);
  }
  for (const place of places) {
    if (!(place instanceof HTMLElement)) {
      continue;
    }
    const lent = place.tabIndex < 0 && !place.hasAttribute("tabindex");
    if (lent) {
      place.setAttribute("tabindex", "-1");
    }
    place.focus({ preventScroll: true });
    // An element that is hidden takes no focus, so the next place is tried.
    if (place.ownerDocument.activeElement === place) {
      if (lent) {
        place.addEventListener("blur", () => place.removeAttribute("tabindex"), { once: true });
      }
      return;
    }
    if (lent) {
      place.removeAttribute("tabindex");
    }
  }
}

/** A banner's coloured bar, which holds its title. */
export function NotificationBannerHeader({
  className = "",
  ...props
}: ComponentPropsWithRef<"div">) {
  return <div {...props} className={`x-govuk-ui-notification-banner-header ${className}`.trim()} />;
}

export type NotificationBannerTitleProps = ComponentPropsWithRef<"h2"> & {
  /** The title's heading level. */
  level?: 2 | 3 | 4 | 5 | 6;
};

/** A banner's title, such as Important, which names the banner. It takes its id from its banner. */
export function NotificationBannerTitle({
  level = 2,
  className = "",
  ...props
}: NotificationBannerTitleProps) {
  const titleId = useContext(BannerContext)?.titleId;
  const Title = `h${level}` as const;
  return (
    <Title
      {...props}
      id={props.id ?? titleId}
      className={`x-govuk-ui-notification-banner-title ${className}`.trim()}
    />
  );
}

/** The × is a Button, and takes a Button's props. */
export type NotificationBannerCloseProps = Omit<ButtonProps, "children"> & {
  /** Names the × for screen readers. By default, the banner's `dismiss` label. */
  label?: string;
};

/**
 * The × that dismisses its banner, for a banner of your own. Put it in the
 * `NotificationBannerHeader` of a `dismissible` NotificationBannerRoot, where it sits at the end
 * of the bar. It plays the close sound.
 */
export function NotificationBannerClose({
  label: ownLabel,
  className = "",
  onClick,
  ...props
}: NotificationBannerCloseProps) {
  const banner = useContext(BannerContext);
  if (!banner) {
    throw new Error("NotificationBannerClose must be inside NotificationBannerRoot.");
  }
  const labels = useLabels("notificationBanner", defaultNotificationBannerLabels);
  return (
    <Button
      variant="quiet"
      size="small-icon"
      aria-label={ownLabel ?? labels.dismiss}
      data-sound="close"
      {...props}
      className={`x-govuk-ui-notification-banner-close ${className}`.trim()}
      onClick={chain(onClick, banner.close)}
    >
      <CrossIcon />
    </Button>
  );
}

/** A banner's message, beneath its bar. */
export function NotificationBannerContent({
  className = "",
  ...props
}: ComponentPropsWithRef<"div">) {
  return (
    <div {...props} className={`x-govuk-ui-notification-banner-content ${className}`.trim()} />
  );
}

/** The banner's message in bold, as GOV.UK sets a short one. */
export function NotificationBannerHeading({
  className = "",
  ...props
}: ComponentPropsWithRef<"p">) {
  return <p {...props} className={`x-govuk-ui-notification-banner-heading ${className}`.trim()} />;
}
