import type { PointerEvent, RefObject } from "react";
import { swallowClick } from "./events";
import { duration } from "./motion";
import type { PlayOptions, SoundCue } from "./sound";

/*
 * A press on a Board's card, from the press to the card at rest. It is one of four things at any
 * time:
 *
 * - `pressed`, until the pointer moves far enough to drag, or a finger holds long enough. A finger
 *   that moves first is scrolling, and the press ends.
 * - `dragging`, with a copy of the card under the pointer, and the other cards making way for it.
 * - `settling`, once it is let go, while everything glides to where it belongs.
 * - `over`.
 *
 * All that a drag measures and makes is in one `Drag`, which exists only while the card is dragged.
 * It writes to the page directly, because a render at each frame would draw every card again.
 */

/** How far a mouse or pen moves before a press becomes a drag, in pixels. */
const MOUSE_SLOP = 4;
/** How far a finger moves before it holds, after which the press is a scroll, in pixels. */
const TOUCH_SLOP = 10;
/** How long a finger holds a card before it lifts, in milliseconds. */
const HOLD = 350;
/** How near the board's edge a dragged card scrolls the stages, in pixels. */
const EDGE = 64;
/** How far above or below the stages a card can still drop into one, in pixels. */
const SLACK = 48;

/**
 * A stage's cards as they lie when a drag begins, each by its top in the stage's list and its
 * height, with the area its cards scroll in.
 */
type Laid = {
  stage: string;
  list: HTMLElement;
  scroll: HTMLElement | null;
  cards: { element: HTMLElement; top: number; height: number }[];
};

/** A place among a stage's other cards, from 0. */
type Place = { stage: string; place: number };

/** What a drag knows and has made, all of it as the drag began, before any card made way. */
type Drag = {
  /** The copy that follows the pointer. */
  ghost: HTMLElement;
  /** The card's own box. */
  origin: DOMRect;
  /**
   * Each stage's cards, by where each sits in its list. The list moves as its stage scrolls, so
   * each card's place is read from the list's top.
   */
  laid: Laid[];
  /** The card's own stage, where the stage's list was, and the card's place in it. */
  home: Laid;
  homeAt: DOMRect;
  from: number;
  /** The space between cards, and the space the card takes, by which the others make way. */
  gap: number;
  room: number;
};

type State =
  | { name: "pressed" }
  | { name: "dragging"; drag: Drag }
  | { name: "settling"; finish: () => void }
  | { name: "over" };

/** @internal The card a press began on. */
export type Pressed = { value: string; stage: string };

/** @internal The parts of a Board that a drag reads and writes. */
export type BoardSurface = {
  section: RefObject<HTMLElement | null>;
  /** The area the stages scroll in. */
  viewport: RefObject<HTMLElement | null>;
  /** Each stage's column, by its value. */
  columns: RefObject<Map<string, HTMLElement>>;
  /** Each card's value, by its element. */
  cards: RefObject<Map<Element, string>>;
};

/** @internal How a Board answers a drag, as its latest render has it. */
export type BoardAnswers = {
  reduced: boolean;
  play: (cue: SoundCue, options?: PlayOptions) => void;
  /** Asks the service to move a card, to a stage, before another card or at its foot. */
  drop: (card: Pressed, to: string, before: string | null) => void;
};

/**
 * @internal The drags of one Board, for as long as it is on the page. A card can be pressed while
 * the last drag settles, so there can be two at a time, and never two under way.
 */
export function boardDrags(surface: BoardSurface, answers: RefObject<BoardAnswers>) {
  let press: Press | null = null;
  let dragged: Press | null = null;
  // What waits for the board to be drawn again, as it is with a dropped card in its new place.
  let waiting: (() => void) | null = null;
  const drawn = () => {
    const run = waiting;
    waiting = null;
    run?.();
  };
  const drags = {
    /** Whether a drag holds a card, so touch does not scroll. */
    holds: () => press?.holds() ?? false,
    /** Follows a press on a card. */
    press: (event: PointerEvent<HTMLLIElement>, card: Pressed) => {
      if (drags.holds()) {
        press?.finish();
      }
      const { reduced, play, drop } = answers.current;
      press = pressCard(event, card, {
        ...surface,
        reduced,
        play,
        // A drag measures the cards where their lists have them, so the last one's glides end.
        onBegin: () => {
          dragged?.finish();
          dragged = press;
        },
        onDrop: (to, before) => drop(card, to, before),
        afterDraw: (run) => {
          waiting = run;
          requestAnimationFrame(drawn);
        },
      });
    },
    /** Says that React has drawn the board again. */
    drawn,
    /** Ends every drag, as the board goes. */
    finish: () => {
      press?.finish();
      dragged?.finish();
    },
  };
  return drags;
}

/** A press under way, or one whose cards are still settling. */
type Press = {
  /** Whether it holds the card. */
  holds: () => boolean;
  /** Ends it at once, wherever it had got to, with every card where its list has it. */
  finish: () => void;
};

/** What one press needs of its Board. */
type PressBoard = BoardSurface &
  Omit<BoardAnswers, "drop"> & {
    /** Runs as the press becomes a drag, before the drag measures anything. */
    onBegin: () => void;
    onDrop: (to: string, before: string | null) => void;
    /** Runs something once the board is drawn again, or in the next frame if it is not. */
    afterDraw: (run: () => void) => void;
  };

/** Follows a press on a card, which becomes a drag once it moves, or once a finger holds. */
function pressCard(press: PointerEvent<HTMLLIElement>, card: Pressed, board: PressBoard): Press {
  const element = press.currentTarget;
  const page = element.ownerDocument;
  const view = page.defaultView!;
  const pointer = press.pointerId;
  const touch = press.pointerType === "touch";
  const start = { x: press.clientX, y: press.clientY };
  const at = { ...start };
  let state: State = { name: "pressed" };
  // The stage outlined, and where the card would drop.
  let over: string | null = null;
  let aimed: Place | null = null;
  let frame = 0;
  // When the last frame scrolled the stages, or 0 when it did not.
  let scrolled = 0;
  let hold: ReturnType<typeof setTimeout> | undefined;
  const aside = new Set<HTMLElement>();

  // Where the dragged card's middle is, which says where it would drop, not where the pointer is,
  // so a card held by its foot drops where it is seen, as one held by its middle does.
  const middle = ({ origin }: Drag) => ({
    x: origin.left + origin.width / 2 + at.x - start.x,
    y: origin.top + origin.height / 2 + at.y - start.y,
  });
  // The stage whose column is under the card's middle, across the column's width and the half of
  // each gap beside it, while the column is in view in the board. A card held past the board's
  // edge, where the stages scroll, is over the stage at that edge. It only reads layout.
  const stageAt = (area: DOMRect, held: { x: number; y: number }) => {
    if (held.y < area.top - SLACK || held.y > area.bottom + SLACK) {
      return null;
    }
    const x = Math.min(Math.max(held.x, area.left), area.right - 1);
    for (const [value, column] of board.columns.current) {
      const box = column.getBoundingClientRect();
      const left = Math.max(box.left - 6, area.left);
      const right = Math.min(box.right + 6, area.right);
      if (x >= left && x < right) {
        return value;
      }
    }
    return null;
  };
  // Where the card would sit at each place among a stage's other cards, from the top of the
  // stage's list: before each card, as it sits once the card's own space has closed, then past the
  // last.
  const placesIn = ({ home, from, gap, room }: Drag, stage: Laid) => {
    const others = stage.cards.filter((each) => each.element !== element);
    const closed = others.map(
      (each) => each.top - (stage === home && stage.cards.indexOf(each) > from ? room : 0),
    );
    const last = others.length - 1;
    return [...closed, last < 0 ? 0 : (closed[last] ?? 0) + (others[last]?.height ?? 0) + gap];
  };
  // The place whose middle is nearest the card's. Among its own stage's places is the one it came
  // from, so the cards beside it make way once it is half over one, whichever way it goes. It only
  // reads layout.
  const placeIn = (drag: Drag, stage: Laid, y: number) => {
    const top = stage.list.getBoundingClientRect().top + drag.origin.height / 2;
    const places = placesIn(drag, stage);
    let nearest = 0;
    for (const [place, offset] of places.entries()) {
      if (Math.abs(top + offset - y) < Math.abs(top + (places[nearest] ?? 0) - y)) {
        nearest = place;
      }
    }
    return nearest;
  };
  // Marks the stage the card would drop into, other than its own, with a tick as it changes. It
  // only writes.
  const aim = (stage: string | null) => {
    const target = stage === card.stage ? null : stage;
    if (target === over) {
      return;
    }
    if (over) {
      board.columns.current.get(over)?.removeAttribute("data-over");
    }
    if (target) {
      board.columns.current.get(target)?.setAttribute("data-over", "");
      board.play("tick", { velocity: 0.5 });
    }
    over = target;
  };
  // Moves each card aside by a transform, as the card would drop: down past the place it would
  // take, and up over the space it left in its own stage. In its own stage, the faded card goes to
  // the place it would take. Out of its stage, it is hidden, so its space closes. It only writes,
  // and only what changed.
  const shift = (target: HTMLElement, by: number) => {
    const next = by ? `translateY(${by}px)` : "";
    if (target.style.transform === next) {
      return;
    }
    target.style.transform = next;
    aside.add(target);
  };
  const arrange = (drag: Drag, next: Place | null) => {
    if (next?.stage === aimed?.stage && next?.place === aimed?.place) {
      return;
    }
    aimed = next;
    const { laid, home, from, room } = drag;
    for (const stage of laid) {
      let place = 0;
      for (const [index, each] of stage.cards.entries()) {
        if (each.element === element) {
          continue;
        }
        const left = stage === home && index > from;
        const made = stage.stage === next?.stage && place >= next.place;
        shift(each.element, (made ? room : 0) - (left ? room : 0));
        place += 1;
      }
    }
    const stays = next?.stage === card.stage;
    element.toggleAttribute("data-away", !stays);
    // At its own place it does not move, which a sum of measured heights would say only to within
    // a fraction of a pixel.
    if (stays) {
      const by =
        next.place === from
          ? 0
          : (placesIn(drag, home)[next.place] ?? 0) - (home.cards[from]?.top ?? 0);
      shift(element, by);
    }
  };

  // At most once a frame, and only while the pointer moves or a scrolling area scrolls: read where
  // the stages and their cards are, scroll near the board's edge or a stage's top or foot, faster
  // the nearer it, then move the copy, mark the stage and move the cards aside. All the reads come
  // before the writes, so the browser lays out at most once a frame. A pointer held still away
  // from the edges costs nothing.
  const request = () => {
    if (!frame) {
      frame = requestAnimationFrame(step);
    }
  };
  const step = (now = performance.now()) => {
    frame = 0;
    const area = board.viewport.current;
    if (state.name !== "dragging" || !area) {
      return;
    }
    const { drag } = state;
    const box = area.getBoundingClientRect();
    const edge = Math.min(EDGE, box.width / 4);
    const into = Math.max(box.left + edge - at.x, 0) - Math.max(at.x - (box.right - edge), 0);
    const held = middle(drag);
    const target = stageAt(box, held);
    const stage = drag.laid.find((each) => each.stage === target);
    const place = stage ? placeIn(drag, stage, held.y) : 0;
    const lane = stage?.scroll?.getBoundingClientRect();
    const reach = lane ? Math.min(EDGE, lane.height / 4) : 0;
    const down = lane
      ? Math.max(lane.top + reach - at.y, 0) - Math.max(at.y - (lane.bottom - reach), 0)
      : 0;
    // Each scroll is as far as the 60ths of a second since the last one, so the stages scroll at
    // one speed whatever the screen's frame rate. A first scroll counts as one, and a stalled
    // frame as no more than a tenth of a second, so neither jumps.
    const frames = scrolled ? Math.min(now - scrolled, 100) / (1000 / 60) : 1;
    scrolled = into !== 0 || down !== 0 ? now : 0;
    if (into !== 0) {
      area.scrollLeft -=
        Math.round((Math.min(Math.abs(into), edge) / 4) * frames) * Math.sign(into);
    }
    if (down !== 0 && stage?.scroll) {
      stage.scroll.scrollTop -=
        Math.round((Math.min(Math.abs(down), reach) / 4) * frames) * Math.sign(down);
    }
    drag.ghost.style.transform = `translate(${at.x - start.x}px, ${at.y - start.y}px)`;
    aim(target);
    arrange(drag, target ? { stage: target, place } : null);
    if (into !== 0 || down !== 0) {
      request();
    }
  };

  // A drag selects no words. Clearing a selection writes no style, so nothing else restyles.
  const unselect = () => page.getSelection()?.removeAllRanges();
  const noSelect = (select: Event) => select.preventDefault();

  /** Every stage's cards, read once, before any moves, so no later read waits for a layout. */
  const lay = () =>
    [...board.columns.current].flatMap(([stage, column]): Laid[] => {
      const list = column.querySelector<HTMLElement>(".x-govuk-ui-board-cards");
      if (!list) {
        return [];
      }
      const top = list.getBoundingClientRect().top;
      const scroll = column.querySelector<HTMLElement>(
        ".x-govuk-ui-board-column-scroll > .x-govuk-ui-scroll-area-viewport",
      );
      // A card that has just moved is still rising into place, so its place is where it lies less
      // how far it has still to rise.
      const cards = [...list.children].flatMap((child) => {
        if (!board.cards.current.has(child)) {
          return [];
        }
        const box = child.getBoundingClientRect();
        const rising = new DOMMatrixReadOnly(getComputedStyle(child).transform).f;
        return [{ element: child as HTMLElement, top: box.top - rising - top, height: box.height }];
      });
      return [{ stage, list, scroll, cards }];
    });
  /**
   * A copy of the card, which follows the pointer above the page, where no scrolling region cuts
   * it off. The card itself stays in its place, faded. Screen readers pass over the copy.
   */
  const copy = (origin: DOMRect) => {
    const look = getComputedStyle(element);
    const ghost = element.cloneNode(true) as HTMLElement;
    for (const each of [ghost, ...ghost.querySelectorAll("[id]")]) {
      each.removeAttribute("id");
    }
    ghost.removeAttribute("data-arrived");
    ghost.style.transform = "";
    ghost.setAttribute("aria-hidden", "true");
    ghost.inert = true;
    ghost.classList.add("x-govuk-ui-board-ghost");
    Object.assign(ghost.style, {
      left: `${origin.left}px`,
      top: `${origin.top}px`,
      width: `${origin.width}px`,
      height: `${origin.height}px`,
      font: look.font,
      color: look.color,
    });
    return ghost;
  };
  const begin = () => {
    board.onBegin();
    const origin = element.getBoundingClientRect();
    const laid = lay();
    const home = laid.find((each) => each.stage === card.stage);
    if (!home) {
      return finish();
    }
    const gap = Number.parseFloat(getComputedStyle(home.list).rowGap) || 0;
    const ghost = copy(origin);
    state = {
      name: "dragging",
      drag: {
        ghost,
        origin,
        laid,
        home,
        homeAt: home.list.getBoundingClientRect(),
        from: home.cards.findIndex((each) => each.element === element),
        gap,
        room: origin.height + gap,
      },
    };
    page.body.append(ghost);
    // The card holds the pointer, so the grab cursor it shows holds wherever the pointer goes.
    element.setAttribute("data-dragging", "");
    board.section.current?.setAttribute("data-sorting", "");
    try {
      element.setPointerCapture(pointer);
    } catch {
      // A pointer that has already gone cannot be captured, and its end follows.
    }
    unselect();
    page.addEventListener("selectionchange", unselect);
    page.addEventListener("selectstart", noSelect);
    board.play("tap", { velocity: 0.7 });
    request();
  };

  /** Follows the pointer no longer. */
  const release = () => {
    clearTimeout(hold);
    cancelAnimationFrame(frame);
    frame = 0;
    view.removeEventListener("pointermove", onMoveTo);
    view.removeEventListener("pointerup", onUp);
    view.removeEventListener("pointercancel", onCancel);
    view.removeEventListener("keydown", onKey, true);
    page.removeEventListener("selectionchange", unselect);
    page.removeEventListener("selectstart", noSelect);
    aim(null);
  };
  /** Waits for a movement to end, or for a new drag that ends it early, and then puts all away. */
  const settle = (done: () => void, after: number) => {
    const timer = setTimeout(() => finish(), after);
    state = {
      name: "settling",
      finish: () => {
        clearTimeout(timer);
        done();
      },
    };
  };
  /** Sends every card back to where its list has it. Each glides, while the board is sorting. */
  const putBack = () => {
    for (const each of aside) {
      each.style.transform = "";
    }
    element.removeAttribute("data-away");
  };
  /** Ends the sorting, and any glide still running with it. */
  const rest = () => {
    aside.clear();
    board.section.current?.removeAttribute("data-sorting");
  };
  const finish = () => {
    const was = state;
    state = { name: "over" };
    switch (was.name) {
      case "pressed":
        release();
        break;
      case "dragging":
        release();
        was.drag.ghost.remove();
        element.removeAttribute("data-dragging");
        putBack();
        rest();
        break;
      case "settling":
        was.finish();
        break;
      default:
    }
  };
  // A card that does not move goes back to its place, then shows again, as the others glide back to
  // theirs.
  const goBack = (drag: Drag) => {
    const { ghost, home, homeAt } = drag;
    if (board.reduced || !home.list.isConnected) {
      return finish();
    }
    release();
    putBack();
    // Its place is where it lay, moved as far as its stage has scrolled since. It glides there from
    // the place it had made way to, so its own box cannot say.
    const now = home.list.getBoundingClientRect();
    ghost.style.transition =
      "transform var(--x-govuk-ui-duration-medium) var(--x-govuk-ui-ease-out)";
    ghost.style.transform = `translate(${now.left - homeAt.left}px, ${now.top - homeAt.top}px)`;
    settle(() => {
      ghost.remove();
      element.removeAttribute("data-dragging");
      rest();
    }, 400);
    ghost.addEventListener("transitionend", finish, { once: true });
  };
  // A card that drops elsewhere asks the service to move it. The cards stay as they made way until
  // the board is drawn again, then go back at once, as the card is in its new place. Where the
  // service moves it later, once the move is saved, they glide back meanwhile.
  const drop = ({ ghost, laid }: Drag, { stage, place }: Place) => {
    const others = laid
      .find((each) => each.stage === stage)
      ?.cards.filter((each) => each.element !== element);
    const before = others?.[place]?.element;
    const list = element.parentElement;
    const index = list ? [...list.children].indexOf(element) : -1;
    ghost.remove();
    element.removeAttribute("data-dragging");
    release();
    board.play("swoosh");
    state = {
      name: "settling",
      finish: () => {
        putBack();
        rest();
      },
    };
    board.afterDraw(() => {
      if (state.name !== "settling") {
        return;
      }
      const still =
        list !== null &&
        element.parentElement === list &&
        [...list.children].indexOf(element) === index;
      if (!still || board.reduced) {
        return finish();
      }
      putBack();
      settle(rest, duration.medium * 1000);
    });
    board.onDrop(stage, before ? (board.cards.current.get(before) ?? null) : null);
  };

  // A move only notes where the pointer is. The next frame acts on it.
  function onMoveTo(next: globalThis.PointerEvent) {
    if (next.pointerId !== pointer) {
      return;
    }
    at.x = next.clientX;
    at.y = next.clientY;
    if (state.name === "dragging") {
      return request();
    }
    const far = Math.hypot(at.x - start.x, at.y - start.y) > (touch ? TOUCH_SLOP : MOUSE_SLOP);
    if (!far) {
      return;
    }
    // A finger that moves before it holds is scrolling.
    if (touch) {
      finish();
    } else {
      begin();
    }
  }
  function onUp(up: globalThis.PointerEvent) {
    if (up.pointerId !== pointer) {
      return;
    }
    if (state.name !== "dragging") {
      return finish();
    }
    // The press after a drag is not a click, so a link the drag began on does not open.
    swallowClick(view);
    // The frame the pointer moved in may not have come yet, so the drop is aimed now.
    cancelAnimationFrame(frame);
    step();
    const { drag } = state;
    const there = aimed;
    if (there && !(there.stage === card.stage && there.place === drag.from)) {
      drop(drag, there);
    } else {
      goBack(drag);
    }
  }
  function onCancel(cancel: globalThis.PointerEvent) {
    if (cancel.pointerId !== pointer) {
      return;
    }
    if (state.name === "dragging") {
      goBack(state.drag);
    } else {
      finish();
    }
  }
  // Escape puts the card back, and goes no further, so it closes nothing around the board.
  function onKey(key: KeyboardEvent) {
    if (key.key !== "Escape" || state.name !== "dragging") {
      return;
    }
    key.preventDefault();
    key.stopPropagation();
    goBack(state.drag);
  }
  view.addEventListener("pointermove", onMoveTo);
  view.addEventListener("pointerup", onUp);
  view.addEventListener("pointercancel", onCancel);
  view.addEventListener("keydown", onKey, true);
  if (touch) {
    hold = setTimeout(begin, HOLD);
  }
  return { holds: () => state.name === "dragging", finish };
}
