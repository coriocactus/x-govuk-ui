"use client";

import {
  Children,
  type ComponentPropsWithRef,
  createContext,
  type PointerEvent,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { type BoardAnswers, boardDrags, type Pressed } from "./board-drag";
import { chain } from "./events";
import { focusIsFree } from "./focus";
import { MoreIcon } from "./icons";
import { useLabels } from "./labels";
import { DropdownMenu, DropdownMenuTrigger, MenuContent, MenuItem, MenuSeparator } from "./menu";
import { useMotionTiming } from "./motion";
import { useLatest, useMergedRef } from "./refs";
import { type Registry, useRegister, useRegistry } from "./registry";
import { ScrollArea } from "./scroll-area";
import { useScopeSound } from "./sound-scope";

/*
 * A board of things in stages, such as companies being onboarded, as columns of cards. Its parts:
 *
 * - Board names the board and hears where users move each card.
 * - BoardColumn is one stage, with its heading, its count and its cards, in order.
 * - BoardCard is one thing, with a menu that moves it up or down its stage, or to another stage.
 *
 * A card moves from its menu, by keyboard, pointer or touch alike, so moving needs no drag, as
 * WCAG 2.2's dragging movements asks. A mouse or pen can also drag a card to another place, in
 * its stage or another, and a finger can once it has held the card for a moment, so a swipe still
 * scrolls the board. As it is dragged, the cards make way for it where it would drop. Once the
 * card is in its new place, screen readers hear where it went, and a card moved from its menu
 * takes focus there. Until then, they hear nothing, so a move that fails says nothing untrue.
 */

/** The words Board writes, which a LabelsProvider or its `labels` can change. */
export type BoardLabels = {
  /** Names a card's menu, given the card's name. */
  move: (card: string) => string;
  /** Names the item that moves a card one place up its stage. */
  moveUp: string;
  /** Names the item that moves a card one place down its stage. */
  moveDown: string;
  /** Names the item that moves a card to the foot of another stage. */
  moveTo: (stage: string) => string;
  /** Says where a card went, for screen readers, as its place among the stage's cards. */
  moved: (card: string, stage: string, place: number, count: number) => string;
  /** Says how many cards a stage has, for screen readers, after its name. */
  count: (count: number) => string;
  /** Stands in a stage without cards. */
  empty: string;
};

export const defaultBoardLabels: BoardLabels = {
  move: (card) => `Move ${card}`,
  moveUp: "Move up",
  moveDown: "Move down",
  moveTo: (stage) => `Move to ${stage}`,
  moved: (card, stage, place, count) => `${card} moved to ${stage}, ${place} of ${count}`,
  count: (count) => `${count} ${count === 1 ? "card" : "cards"}`,
  empty: "None",
};

type Stage = { value: string; label: string };

/**
 * A move users asked for: the card, the stage it leaves, the stage it goes to, and the card it goes
 * before there, or null for the stage's foot. A card moved from its menu takes focus as it arrives.
 */
type Move = { card: string; from: string; to: string; before: string | null; focus: boolean };

type BoardContextValue = {
  /** The stages, in the page's order. */
  stages: readonly Stage[];
  /** Where each stage registers, so a stage in a wrapper of a service's own is found too. */
  registry: Registry<Stage>;
  /** Asks the service for a move. */
  move: (move: Move) => void;
  /** The move users asked for last, until the card is in its new place. */
  moving: Move | null;
  /** Runs as the moving card appears in its new place, with that place among its stage's cards. */
  arrive: (card: string, label: string, stage: string, place: number, count: number) => void;
  /** The card that moved last, which rises into its new place. */
  moved: string | null;
  /** Each stage's column, by its value, to find the stage under a dragged card. */
  columns: RefObject<Map<string, HTMLElement>>;
  /** Each card's value, by its element, to say which card a dragged one would drop before. */
  cards: RefObject<Map<Element, string>>;
  /** Follows a press on a card, which becomes a drag once it moves, or once a finger holds. */
  press: (event: PointerEvent<HTMLLIElement>, card: Pressed) => void;
  headingLevel: 2 | 3 | 4 | 5 | 6;
  labels: BoardLabels;
};

const BoardContext = createContext<BoardContextValue | null>(null);

/**
 * The stage a card is in, where the card registers, so its stage can count it, and the stage's
 * cards in order, so a card knows its place.
 */
const StageContext = createContext<{
  value: string;
  cards: Registry<string> | null;
  order: readonly string[];
}>({ value: "", cards: null, order: [] });

function useBoard() {
  const board = useContext(BoardContext);
  if (!board) {
    throw new Error("A Board's parts belong inside a Board.");
  }
  return board;
}

/** What a press on starts its own action, not a drag. */
const CONTROL = "button, input, select, textarea, label, [contenteditable]";

export type BoardProps = ComponentPropsWithRef<"section"> & {
  /** Names the board, such as Onboarding. */
  label: string;
  /**
   * Runs as users move a card, to another place in its stage or to another stage, from its menu or
   * by dragging it. It has the card's value, the stage's, and the value of the card it now goes
   * before, or null where it goes at the stage's foot, as a card moved to another stage from its
   * menu does. Put the card there, at once or once the move is saved. If the move fails, leave the
   * card where it was, and tell users.
   */
  onMove: (card: string, stage: string, before: string | null) => void;
  /** The level of each stage's heading. */
  headingLevel?: 2 | 3 | 4 | 5 | 6;
  /** The stages, as `BoardColumn` parts, in order. */
  children: ReactNode;
  /** Its words, in place of a LabelsProvider's or the defaults. */
  labels?: Partial<BoardLabels>;
};

/**
 * Things in stages, as columns of cards side by side, which scroll sideways in a Scroll area where
 * there are more than fit, fading at the edges with more beyond. The board fills the height its
 * container gives it, such as a page laid out to fill the window, or a tile. Its stages then reach
 * its foot, each scrolls its own cards, and the scrollbar sits at the foot. In a page that flows,
 * the board is as tall as its tallest stage, and only the page scrolls down.
 */
export function Board({
  label,
  onMove,
  headingLevel = 3,
  className = "",
  children,
  labels: ownLabels,
  ref,
  ...props
}: BoardProps) {
  const labels = useLabels("board", defaultBoardLabels, ownLabels);
  const play = useScopeSound();
  const timing = useMotionTiming();
  const { items: stages, registry } = useRegistry<Stage>();
  const [moving, setMoving] = useState<Move | null>(null);
  const [moved, setMoved] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  const section = useRef<HTMLElement>(null);
  const merged = useMergedRef(section, ref);
  const viewport = useRef<HTMLDivElement>(null);
  const columns = useRef(new Map<string, HTMLElement>());
  const cards = useRef(new Map<Element, string>());
  // The service's handler, kept apart from the context, so a new one at each render, as an inline
  // function is, renders no card again.
  const moveTo = useLatest(onMove);
  const move = useCallback((next: Move) => {
    setMoving(next);
    moveTo.current(next.card, next.to, next.before);
  }, []);
  const arrive = useCallback(
    (card: string, name: string, to: string, place: number, count: number) => {
      const stage = stages.find((each) => each.value === to);
      setMoving(null);
      setMoved(card);
      setSaid(labels.moved(name, stage?.label ?? to, place, count));
    },
    [stages, labels],
  );

  const answers = useLatest<BoardAnswers>({
    reduced: timing.reduced,
    play,
    drop: (card, to, before) =>
      move({ card: card.value, from: card.stage, to, before, focus: false }),
  });
  const [drags] = useState(() => boardDrags({ section, viewport, columns, cards }, answers));
  useLayoutEffect(drags.drawn);

  // A finger that holds a card drags it, so the page does not scroll under it, and its press opens
  // no menu of the browser's. The browser lets a listener stop a scroll only if it was there before
  // the touch began, so this one is on the board throughout. It costs one wait for the page's
  // script as a touch on the board starts to scroll, and nothing after: the browser sends the rest
  // of the scroll's moves without waiting. A drag under way ends with the board.
  useEffect(() => {
    const element = section.current;
    if (!element) {
      return;
    }
    const holding = (event: Event) => {
      if (drags.holds()) {
        event.preventDefault();
      }
    };
    element.addEventListener("touchmove", holding, { passive: false });
    element.addEventListener("contextmenu", holding);
    return () => {
      element.removeEventListener("touchmove", holding);
      element.removeEventListener("contextmenu", holding);
      drags.finish();
    };
  }, [drags]);

  const context = useMemo(
    () => ({
      stages,
      registry,
      move,
      moving,
      arrive,
      moved,
      columns,
      cards,
      press: drags.press,
      headingLevel,
      labels,
    }),
    [stages, registry, move, moving, arrive, moved, drags, headingLevel, labels],
  );
  return (
    <BoardContext value={context}>
      <section
        aria-label={label}
        {...props}
        ref={merged}
        className={`x-govuk-ui-board ${className}`.trim()}
      >
        {/* Unnamed, it adds no Tab stop, because each card's menu can take focus. */}
        <ScrollArea
          orientation="horizontal"
          fade
          viewportRef={viewport}
          className="x-govuk-ui-board-scroll"
        >
          <div className="x-govuk-ui-board-stages">{children}</div>
        </ScrollArea>
        <p className="x-govuk-ui-visually-hidden" role="status">
          {said}
        </p>
      </section>
    </BoardContext>
  );
}

export type BoardColumnProps = Omit<ComponentPropsWithRef<"div">, "children"> & {
  /** Says which stage it is, for `onMove`. */
  value: string;
  /** The stage's name, such as Meeting held. */
  label: string;
  /**
   * Sits before the name, such as a dot in the stage's colour. It is hidden from screen readers,
   * because the name already says which stage it is.
   */
  marker?: ReactNode;
  /** The stage's cards, as `BoardCard` parts. */
  children?: ReactNode;
};

/**
 * One stage: its name, how many cards it has, and its cards, in order, the first at the top, which
 * scroll in a Scroll area where the board is too short for them. It is a group named by its
 * heading, not a region, so the board adds one landmark, not one for each stage. While a card from
 * another stage is dragged over it, it is outlined, ready to take the card, and its cards make way
 * for it where it would drop. Near its top or foot, its cards scroll.
 */
export function BoardColumn({
  value,
  label,
  marker,
  className = "",
  children,
  ref,
  ...props
}: BoardColumnProps) {
  const board = useBoard();
  const { labels, columns } = board;
  const place = useRef<HTMLDivElement | null>(null);
  const stage = useMemo(() => ({ value, label }), [value, label]);
  useRegister(board.registry, stage, place);
  const own = useCallback(
    (element: HTMLDivElement | null) => {
      if (!element) {
        return;
      }
      place.current = element;
      columns.current.set(value, element);
      return () => {
        place.current = null;
        if (columns.current.get(value) === element) {
          columns.current.delete(value);
        }
      };
    },
    [columns, value],
  );
  const merged = useMergedRef(own, ref);
  // Each card registers once it renders, so a card in a wrapper of a service's own is counted.
  // Until then, as the server renders, the cards are the direct children.
  const { items: cards, registry: cardRegistry } = useRegistry<string>();
  const [registered, setRegistered] = useState(false);
  useLayoutEffect(() => setRegistered(true), []);
  const count = registered ? cards.length : Children.toArray(children).length;
  const inStage = useMemo(
    () => ({ value, cards: cardRegistry, order: registered ? cards : [] }),
    [value, cardRegistry, registered, cards],
  );
  const Heading = `h${board.headingLevel}` as const;
  const heading = useId();
  return (
    <StageContext value={inStage}>
      {/* biome-ignore lint/a11y/useSemanticElements: a stage of cards is a group, not a fieldset of fields. */}
      <div
        role="group"
        aria-labelledby={heading}
        {...props}
        ref={merged}
        className={`x-govuk-ui-board-column ${className}`.trim()}
      >
        <Heading id={heading} className="x-govuk-ui-board-column-heading">
          {marker && (
            <span className="x-govuk-ui-board-column-marker" aria-hidden="true">
              {marker}
            </span>
          )}
          <span className="x-govuk-ui-board-column-name">{label}</span>
          <span className="x-govuk-ui-board-column-count">
            <span aria-hidden="true">{count}</span>
            <span className="x-govuk-ui-visually-hidden">{labels.count(count)}</span>
          </span>
        </Heading>
        {/* The list is always drawn, so a wrapper that draws no card yet can draw one later. */}
        <ScrollArea orientation="vertical" fade className="x-govuk-ui-board-column-scroll">
          <ol className="x-govuk-ui-board-cards">{children}</ol>
        </ScrollArea>
        {count === 0 && <p className="x-govuk-ui-board-empty">{labels.empty}</p>}
      </div>
    </StageContext>
  );
}

export type BoardCardProps = Omit<ComponentPropsWithRef<"li">, "value"> & {
  /** Says which card it is, for `onMove`. */
  value: string;
  /** The card's name, which its menu and screen readers use, such as a company's name. */
  label: string;
  /** What the card shows, such as a RecordChip and a Tag. */
  children: ReactNode;
};

/**
 * One thing on the board, with a menu at its corner that moves it up or down its stage, or to the
 * foot of another stage. A mouse or pen drags it by anywhere but a control, such as its menu, and
 * a finger once it has held it for a moment. Dragged, a copy follows the pointer, and the cards
 * make way for it where it would drop, in its own stage or another, which is outlined. In its own
 * stage, the card itself, faded, shows where it would drop. Near the board's edge, the stages
 * scroll. Escape, or a drop outside any stage, puts it back. Once it is in its new place, the card
 * rises into it, unless users ask for reduced motion. Moved from its menu, its menu takes focus
 * there.
 */
export function BoardCard({
  value,
  label,
  className = "",
  children,
  onPointerDown,
  onDragStart,
  ref,
  ...props
}: BoardCardProps) {
  const board = useBoard();
  const { value: stage, cards, order } = useContext(StageContext);
  const place = useRef<HTMLLIElement | null>(null);
  useRegister(cards, value, place);
  const values = board.cards;
  const own = useCallback(
    (element: HTMLLIElement | null) => {
      if (!element) {
        return;
      }
      values.current.set(element, value);
      return () => {
        values.current.delete(element);
      };
    },
    [values, value],
  );
  const trigger = useRef<HTMLButtonElement>(null);
  const { moving, arrive } = board;
  const index = order.indexOf(value);
  const previous = index > 0 ? order[index - 1] : undefined;
  const next = index >= 0 ? (order[index + 1] ?? null) : null;
  // A card moved to another stage is drawn anew there. A card moved within its stage is drawn
  // again before the card it was to go before. Either way, it knows it has arrived as its stage
  // counts it in its new place. Any other change is not the move, such as one that a colleague
  // makes after the service has refused this one.
  const arriving =
    moving?.card === value &&
    moving.to === stage &&
    index >= 0 &&
    (moving.from !== stage || moving.before === next);
  const focus = arriving && moving.focus;
  useEffect(() => {
    if (!arriving) {
      return;
    }
    // A service can take a while to save a move. Focus that has gone elsewhere meanwhile stays.
    if (focus && focusIsFree(document, place.current)) {
      trigger.current?.focus();
    }
    arrive(value, label, stage, index + 1, order.length);
  }, [arriving, focus, arrive, value, label, stage, index, order.length]);
  const arrived = board.moved === value;
  const go = (to: string, before: string | null) =>
    board.move({ card: value, from: stage, to, before, focus: true });
  const others = board.stages.filter((each) => each.value !== stage);
  return (
    <li
      {...props}
      ref={useMergedRef(useMergedRef(place, own), ref)}
      className={`x-govuk-ui-board-card ${className}`.trim()}
      data-arrived={arrived || undefined}
      onPointerDown={chain(onPointerDown, (event) => {
        if (event.button !== 0 || !event.isPrimary) {
          return;
        }
        if ((event.target as Element).closest(CONTROL)) {
          return;
        }
        board.press(event, { value, stage });
      })}
      // The browser's own drag of a link or image would take the pointer from the card's.
      onDragStart={chain(onDragStart, (event) => event.preventDefault())}
    >
      <div className="x-govuk-ui-board-card-body">{children}</div>
      <DropdownMenu>
        <DropdownMenuTrigger
          ref={trigger}
          variant="quiet"
          size="small-icon"
          chevron={false}
          className="x-govuk-ui-board-card-menu"
          aria-label={board.labels.move(label)}
        >
          <MoreIcon />
        </DropdownMenuTrigger>
        <MenuContent align="end">
          {previous !== undefined && (
            <MenuItem onSelect={() => go(stage, previous)}>{board.labels.moveUp}</MenuItem>
          )}
          {next !== null && (
            <MenuItem onSelect={() => go(stage, order[index + 2] ?? null)}>
              {board.labels.moveDown}
            </MenuItem>
          )}
          {(previous !== undefined || next !== null) && others.length > 0 && <MenuSeparator />}
          {others.map((each) => (
            <MenuItem key={each.value} onSelect={() => go(each.value, null)}>
              {board.labels.moveTo(each.label)}
            </MenuItem>
          ))}
        </MenuContent>
      </DropdownMenu>
    </li>
  );
}
