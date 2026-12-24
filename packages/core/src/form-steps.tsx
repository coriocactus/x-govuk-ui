"use client";

import {
  Children,
  type ComponentPropsWithRef,
  createContext,
  isValidElement,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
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
import { AutoHeight, AutoHeightStages, fadeOut } from "./auto-height";
import { BackLink, type BackLinkProps } from "./back-link";
import { Button, ButtonGroup, type ButtonProps } from "./button";
import { useControllableState } from "./controllable-state";
import { both, chain } from "./events";
import { FormContext, type FormField, present } from "./field";
import { Form, type FormErrors, type FormProps } from "./form";
import { Kbd } from "./kbd";
import { useLabels } from "./labels";
import { useMotionTiming } from "./motion";
import { Panel } from "./panel";
import { useLatest, useMergedRef } from "./refs";
import { inPageOrder, type Registry, useRegister, useRegistry } from "./registry";
import { SummaryList, SummaryListAction, SummaryListRow } from "./summary-list";
import { Tag } from "./tag";

// biome-ignore lint/suspicious/noConfusingVoidType: a step that only saves returns nothing.
type Outcome = FormErrors | void | Promise<FormErrors | void>;

/**
 * A step's props. The step is a fieldset, which takes every prop of a fieldset's, such as `id`,
 * `style` and data attributes, apart from `disabled` and `hidden`, which FormSteps sets as the
 * step comes and goes.
 */
export type FormStepProps = Omit<
  ComponentPropsWithRef<"fieldset">,
  "title" | "children" | "disabled" | "hidden"
> & {
  /**
   * A heading for a step that asks several things. A step that asks one thing can leave it out,
   * and its field's own label or legend is the question.
   */
  title?: ReactNode;
  /**
   * The level of its `title`'s heading. By default, 1 on a page, where the title is the page's
   * heading, and 3 in a card.
   */
  titleLevel?: 1 | 2 | 3 | 4;
  hint?: ReactNode;
  /** The step's fields, each with a `name`. */
  children: ReactNode;
  /** Checks the step's answers as it is sent, and returns a message for each that needs fixing. */
  validate?: (data: FormData) => FormErrors;
  /**
   * Runs once the step's answers pass, before the next step, such as to save the answers as users
   * go. If it returns messages, such as the server's, the form stays on the step and shows them.
   * If it rejects, the form stays on the step too, for users to try again. The button shows a
   * spinner while it runs.
   */
  onContinue?: (data: FormData) => Outcome;
  /**
   * Asks the step only when this returns true for the answers so far. Otherwise, the step's answers
   * are left out.
   */
  when?: (data: FormData) => boolean;
  /** Offers Skip, which moves on without checking and leaves the step's answers out. */
  optional?: boolean;
  /** The step's words, such as its own `continue` button, in place of the form's. */
  labels?: Partial<Pick<FormStepsLabels, "continue">>;
  /** The step's answer in Check your answers, in place of each field's own answer. */
  summary?: (data: FormData) => ReactNode;
};

/** A step as its FormSteps knows it, by an id of its own, which keeps its fields while it moves. */
type StepEntry = { id: string; props: FormStepProps };

/** What an entry in the browser's history says of a FormSteps with `history`. */
type Place = {
  /** The step it shows, or the number of steps for Check your answers. */
  step: number;
  /** Which of the form's own entries it is, from 0. */
  entry: number;
};

/** What a FormSteps gives its steps, so each can draw itself in its place. */
type StepsHost = {
  registry: Registry<StepEntry>;
  /** A registered step's place among the steps, in the page's order. */
  indexOf: (id: string) => number | null;
  draw: (
    id: string,
    index: number | null,
    props: FormStepProps,
    place: Ref<HTMLFieldSetElement>,
  ) => ReactNode;
};

const StepsContext = createContext<StepsHost | null>(null);

/** A part that a service can place, in place of the one FormSteps draws. */
type Part = "back" | "progress" | "summary";
/**
 * Tells FormSteps that a part of a service's own is on the page, until it calls what it returns.
 */
type Claim = (part: Part) => () => void;
/** How many of each part a service has placed. */
type Placed = Partial<Record<Part, number>>;

/** What FormSteps shares with its parts, inside it or in a FormStepsProvider around it. */
type StepsShared = {
  controls: UseFormStepsResult;
  labels: FormStepsLabels;
  layout: "page" | "card";
  /** Whether `done` has taken the place of the steps and their answers. */
  replaced: boolean;
};
const SharedContext = createContext<StepsShared | null>(null);
/**
 * The controls alone, for `useFormSteps`. A page that reads them and draws the form is drawn again
 * only as the form changes, not as its words are given again, such as a function given inline.
 */
const ControlsContext = createContext<UseFormStepsResult | null>(null);
/**
 * The answers, inside the form alone. They change each time they are listed, so they reach only
 * the parts that show them, never a page that draws the form.
 */
const AnswersContext = createContext<UseFormStepsAnswersResult | null>(null);
const ClaimContext = createContext<Claim | null>(null);
/** A FormStepsProvider, which a FormSteps inside it tells where it is, and asks what is placed. */
const ProviderContext = createContext<{
  publish: (shared: StepsShared | null) => void;
  claim: Claim;
  placed: Placed;
} | null>(null);

/** How many of each part are placed, and a way for each to say so. */
function useClaims() {
  const [placed, setPlaced] = useState<Placed>({});
  const claim = useCallback<Claim>((part) => {
    setPlaced((now) => ({ ...now, [part]: (now[part] ?? 0) + 1 }));
    return () => setPlaced((now) => ({ ...now, [part]: (now[part] ?? 1) - 1 }));
  }, []);
  return [placed, claim] as const;
}

/** Says that a part of a service's own is on the page, while it is. Null says nothing. */
function useClaim(part: Part | null) {
  const claim = useContext(ClaimContext);
  useLayoutEffect(() => (part ? claim?.(part) : undefined), [claim, part]);
}
/** A step's place among its FormSteps' direct children, read as the server renders. */
const StepIndex = createContext<number | null>(null);

/**
 * One step of FormSteps, which shows it while it is the step on show. It can sit inside a wrapper
 * of your own. FormSteps takes its steps in the page's order.
 *
 * Keep every step on the page, and give a step that applies only to some answers a `when`. A step
 * is known by its place among the others, so a step that comes or goes moves the steps after it.
 */
export function FormStep(props: FormStepProps): ReactNode {
  const host = useContext(StepsContext);
  const direct = useContext(StepIndex);
  const id = useId();
  const place = useRef<HTMLFieldSetElement>(null);
  const element = useMergedRef(place, props.ref);
  const entry = useMemo(() => ({ id, props }), [id, props]);
  useRegister(host?.registry, entry, place);
  if (!host) {
    return null;
  }
  return host.draw(id, host.indexOf(id) ?? direct, props, element);
}

/**
 * A button that a card's footer has at some steps and not at others, such as Skip. It fades in as
 * it comes. One that is there as the page loads does not, so whether the form has moved is kept
 * from when the button came.
 */
function PassingButton({ moved, ...props }: ButtonProps & { moved: boolean }) {
  const [came] = useState(moved);
  return <Button {...props} variant="outline" size="small" data-came={came || undefined} />;
}

/** Gives each direct child that is a FormStep its place, so the first HTML shows the right step. */
function numberSteps(children: ReactNode) {
  let index = 0;
  return Children.map(children, (child) =>
    isValidElement(child) && child.type === FormStep ? (
      <StepIndex value={index++}>{child}</StepIndex>
    ) : (
      child
    ),
  );
}

export type FormStepsProps = Omit<FormProps, "onSubmit" | "validate" | "children" | "title"> & {
  /** The steps, as FormStep elements, in order. */
  children: ReactNode;
  /**
   * `page` asks as GOV.UK's question pages do, one page after another. `card` is a card set into a
   * page, such as a short survey or an agent's questions, with the title and a ring of progress in
   * its header and the buttons in its footer.
   */
  layout?: "page" | "card";
  /**
   * On a page, the caption above each question, such as the service's name. In a card, its title.
   */
  title?: ReactNode;
  /** Beside the card's title. */
  icon?: ReactNode;
  /**
   * Ends with GOV.UK's Check your answers, with Change for each answer, before the answers are
   * sent. A FormStepsSummary in the form lists the answers in place of its own list.
   */
  checkAnswers?: boolean;
  /**
   * Offers Back from the second step on. A FormStepsBack in the form, or in a FormStepsProvider
   * around it, takes the place of its own.
   */
  back?: boolean;
  /**
   * Shows how far along the form is, such as "Question 2 of 5", or the card's ring. A
   * FormStepsProgress in the form takes the place of either.
   */
  progress?: boolean;
  /**
   * Lists the errors in an Error summary that takes focus, as GOV.UK does. Without it, each field
   * shows only its own message. On by default, except in a card.
   */
  errorSummary?: boolean;
  /** Command or Control with Enter sends the step from anywhere in it. The card shows the keys. */
  keyboardShortcut?: boolean;
  /**
   * Buttons of your own beside Continue, such as GOV.UK's Save and come back later, while the
   * form's buttons show. On a page they come after Continue and Skip, as GOV.UK puts a secondary
   * button. In a card they come before Skip and Continue, which end the footer's row.
   * `useFormSteps` tells them where the form is, such as for a button that one step needs.
   */
  actions?: ReactNode;
  /**
   * Each step is a place in the browser's history, so Back in the browser goes back a step. Once the
   * answers are sent, Back leaves the form.
   */
  history?: boolean;
  /**
   * Called with every answer once the last step, or Check your answers, is sent. Answers to steps
   * skipped or not asked are left out. If it returns messages, such as the server's, the form goes
   * back to the first step that has one. If it rejects, the form stays where it is, for users to
   * send again. Without it, the form is sent as any form is.
   */
  onComplete?: (data: FormData) => Outcome;
  /**
   * The step on show, from 0. The number of steps shows Check your answers. Leave it out to let the
   * form keep track.
   */
  step?: number;
  /** The step it starts on. */
  defaultStep?: number;
  /**
   * The steps users answered and the steps they skipped before, by their places among the steps,
   * from 0, such as when they come back to answers your service kept. Give it with `defaultValues`
   * and `defaultStep`. Check your answers then lists a skipped step as skipped, and Change comes
   * back to Check your answers once the steps after the one changed are settled. `useFormSteps`
   * gives both lists, to keep with the answers.
   */
  defaultSettled?: { answered?: readonly number[]; skipped?: readonly number[] };
  onStepChange?: (step: number) => void;
  /**
   * Shows in place of the steps once the answers are sent. Without it, the answers stay on show,
   * with Change.
   */
  done?: ReactNode;
  /** Its words, in place of a LabelsProvider's or the defaults. */
  labels?: Partial<FormStepsLabels>;
};

/** The words FormSteps writes, which a LabelsProvider or its `labels` can change. */
export type FormStepsLabels = {
  /** Each step's button. */
  continue: string;
  back: string;
  skip: string;
  /** The last button, which sends the answers. */
  submit: string;
  /** Heads the list of answers before they are sent. */
  checkAnswers: ReactNode;
  /** How far along the form is, such as "Question 2 of 5". */
  progress: (step: number, total: number) => string;
  /** Names the card's ring of progress for screen readers. */
  progressRing: string;
  /** What the card's ring says once every question is answered. */
  allAnswered: string;
  /** Says on a page that the answers have been sent, when there is no `done`. */
  sent: string;
  /** Says in a card that the answers have been sent. */
  answered: string;
  /** Shown for a question that was skipped. */
  skipped: string;
  /** Shown for a question left empty. */
  notAnswered: string;
  /** Each answer's Change. */
  change: string;
  /** Follows Change for screen readers, as in "Change your answer to What is your name?". */
  changeAnswer: (question: ReactNode) => ReactNode;
};

export const defaultFormStepsLabels: FormStepsLabels = {
  continue: "Continue",
  back: "Back",
  skip: "Skip",
  submit: "Submit",
  checkAnswers: "Check your answers",
  progress: (step, total) => `Question ${step} of ${total}`,
  progressRing: "Questions answered",
  allAnswered: "All answered",
  sent: "Your answers have been sent",
  answered: "Answered",
  skipped: "Skipped",
  notAnswered: "Not answered",
  change: "Change",
  changeAnswer: (question) => <>your answer to {question}</>,
};

/** An answer as Check your answers lists it. */
export type FormStepsAnswer = {
  /** The step that asks it, by its place among the steps, from 0. */
  step: number;
  /** The question, from its field's label, or the step's title for a step's own `summary`. */
  question: ReactNode;
  /** The answers, one to a line. None for a question left empty, or on a step that was skipped. */
  values: ReactNode[];
  /** The id of the question's field, which takes focus as Change asks it again. */
  id: string;
  /** Whether its step was skipped. */
  skipped: boolean;
  /** The step's own summary of its answers, from its `summary`, there only for such a step. */
  summary?: ReactNode;
};

/** What `useFormSteps` gives a part of your own, such as a button beside Continue. */
export type UseFormStepsResult = {
  /** The step on show, by its place among the steps, from 0. `count` is Check your answers. */
  step: number;
  /** How many steps there are, whether they apply or not. */
  count: number;
  /** Where the step on show comes among the steps that apply, from 0. */
  position: number;
  /** How many steps apply to the answers so far. */
  total: number;
  /** How many of the steps that apply are answered or skipped. */
  settled: number;
  /** The steps users have answered, by their places among the steps, from 0. */
  answered: readonly number[];
  /** The steps users have skipped, by their places among the steps, from 0. */
  skipped: readonly number[];
  /** Whether Check your answers is on show, before the answers are sent. */
  reviewing: boolean;
  /** Whether the answers have been sent. */
  sent: boolean;
  /** Whether a step's `onContinue`, or `onComplete`, is running. */
  busy: boolean;
  /**
   * Goes back to the step before that applies. Null on the first step, and once sent. It does
   * nothing while `busy`.
   */
  back: (() => void) | null;
  /** Skips the step on show. Null unless the step is `optional`. It does nothing while `busy`. */
  skip: (() => void) | null;
  /**
   * The answers as the form would send them now, leaving out steps that were skipped or do not
   * apply, such as for Save and come back later. Null before the form is drawn.
   */
  data: () => FormData | null;
};

export type UseFormStepsAnswersOptions = {
  /**
   * Says that the part lists the answers in place of the form's own list. While it is on the page,
   * FormSteps lists no answers of its own, as it does beside a FormStepsSummary.
   */
  summary?: boolean;
};

/** What `useFormStepsAnswers` gives a list of the answers of your own. */
export type UseFormStepsAnswersResult = {
  /** The answers Check your answers lists, in order. None until it shows. */
  answers: FormStepsAnswer[];
  /** Asks an answer's question again, then comes back to Check your answers. */
  change: (answer: FormStepsAnswer) => void;
};

const noAnswers: FormStepsAnswer[] = [];

/**
 * A field's answer as Check your answers lists it, one answer to a line. A field that says how to
 * show its answer, such as Select with its option's label, does so. Otherwise the answer is what
 * the field sends under its name, with a file by its name.
 */
function answersOf(field: FormField, name: string, data: FormData): ReactNode[] {
  if (field.answer) {
    const given = field.answer(data);
    const list = Array.isArray(given) ? given : [given];
    return list.filter((each) => present(each));
  }
  return data
    .getAll(name)
    .map((value) => (typeof value === "string" ? value.trim() : value.name))
    .filter(Boolean);
}

/** The form's answers, leaving out a step's, such as a step being skipped. */
function answersLeaving(form: HTMLFormElement, step: number) {
  const data = new FormData(form);
  for (const field of form.querySelectorAll<HTMLInputElement>(`[data-step="${step}"] [name]`)) {
    data.delete(field.name);
  }
  return data;
}

/**
 * Moves focus to the first element that takes it, passing over any out of sight. An element that
 * cannot take focus, such as a heading, is made to take it from a script alone.
 */
function focusFirst(elements: (HTMLElement | null | undefined)[]) {
  for (const element of elements) {
    if (!element) {
      continue;
    }
    if (!element.hasAttribute("tabindex") && element.tabIndex < 0) {
      element.tabIndex = -1;
    }
    element.focus();
    if (element.ownerDocument.activeElement === element) {
      return;
    }
  }
}

/**
 * Gives a step's fields a Form that also records them for the step, by name, so Check your answers
 * can list each question the step asks.
 */
function StepFields({
  step,
  fields,
  changed,
  children,
}: {
  /** The step's own id, which stays the same while the step moves among the others. */
  step: string;
  fields: RefObject<Map<string, Map<string, FormField>>>;
  /** Told when a field's question or answer changes. */
  changed: () => void;
  children: ReactNode;
}) {
  const form = useContext(FormContext);
  const parent = form?.register;
  const register = useCallback(
    (name: string, field: FormField) => {
      const unregister = parent?.(name, field);
      const own = fields.current.get(step) ?? new Map<string, FormField>();
      fields.current.set(step, own);
      own.set(name, field);
      return () => {
        unregister?.();
        if (own.get(name) === field) {
          own.delete(name);
        }
        // A question that leaves, such as one a wrapper of your own stops rendering, leaves Check
        // your answers too.
        changed();
      };
    },
    [parent, fields, step, changed],
  );
  const value = useMemo(() => form && { ...form, register, changed }, [form, register, changed]);
  return <FormContext value={value}>{children}</FormContext>;
}

/**
 * A form in steps, shown one at a time, such as GOV.UK's question pages, or a short survey or an
 * agent's questions in a card. Each step contains any fields, which take part by their names, as
 * they do in a Form.
 *
 * Continue checks only the step's answers, and shows what to fix as Form does. It then runs the
 * step's own `onContinue`, such as to save the answers. The next step that applies then comes,
 * passing over any step whose `when` returns false. Back goes to the step before, with its answers
 * as they were. The form can end with Check your answers, worked out from the fields' labels and
 * answers. There, Change asks a question again and then returns.
 *
 * Its progress, its Back, its errors, its keys and its history can each be turned on or off. To
 * continue where users left off, such as with answers the service kept on its server, give
 * `defaultValues` and `defaultStep`. Focus moves to each step as it comes. In a card, each step
 * fades out as the next fades in over it, while the card eases to the new height.
 *
 * Its Back link, its progress and its list of answers are parts too: FormStepsBack,
 * FormStepsProgress and FormStepsSummary. Each one you place takes the place of the form's own. A
 * card's own Back is a button and its progress a ring, which the parts replace with a link and
 * words. `actions` puts buttons of your own beside Continue, and `useFormSteps` gives a part of
 * your own where the form is. A part among the steps is found as the server renders. One in a
 * wrapper of your own, or outside the form, is found once the page has loaded, so the first HTML
 * can show the form's own as well.
 *
 * Its `className` and `style` go on the section that users see, around the title, the progress
 * and the form. Every other prop, including `ref`, goes on the form, as a Form's do.
 */
export function FormSteps({
  children,
  layout = "page",
  title,
  icon,
  checkAnswers = true,
  back = true,
  progress = true,
  errorSummary = layout !== "card",
  keyboardShortcut = true,
  actions,
  history: historyOn = false,
  onComplete,
  step: controlledStep,
  defaultStep = 0,
  defaultSettled,
  onStepChange,
  done: doneContent,
  labels: ownLabels,
  className = "",
  style,
  onKeyDown: givenKeyDown,
  onInput: givenInput,
  onChange: givenChange,
  onClick: givenClick,
  onKeyUp: givenKeyUp,
  ref,
  ...formProps
}: FormStepsProps) {
  const labels = useLabels("formSteps", defaultFormStepsLabels, ownLabels);
  const doneLabel = layout === "card" ? labels.answered : labels.sent;
  // Each step registers itself once it renders, in the page's order. Until then, as the server
  // renders, the steps are the direct children.
  const { items: registered, registry } = useRegistry<StepEntry>();
  const elements = Children.toArray(children).filter(isValidElement);
  const direct = elements
    .filter((child) => child.type === FormStep)
    .map((child) => child.props as FormStepProps);
  const steps = registered.length > 0 ? registered.map((entry) => entry.props) : direct;
  const count = steps.length;
  // Where the form is, as a step's index, or `count` for Check your answers. It is kept as asked
  // for, and kept within the steps as it is read, because steps in a wrapper of your own are not
  // all known until they register.
  const [wanted, setAt] = useControllableState(controlledStep, defaultStep, onStepChange);
  const at = Math.max(0, Math.min(wanted, count));
  const [answered, setAnswered] = useState(() => new Set(defaultSettled?.answered));
  const [skipped, setSkipped] = useState(() => new Set(defaultSettled?.skipped));
  const [plan, setPlan] = useState(() => steps.map((_, index) => index));
  const [rows, setRows] = useState<FormStepsAnswer[]>([]);
  // The step's `onContinue` or the form's `onComplete`, while it runs. It is read as a press comes,
  // before the form draws itself busy. The form cannot refuse the browser's Back and Forward, which
  // abort it, so its end does not move users who have left the step.
  const work = useRef<AbortController | null>(null);
  // The fields each step asks, by the step's id and the field's name, as they register.
  const stepFields = useRef(new Map<string, Map<string, FormField>>());
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const returning = useRef(false);
  const form = useRef<HTMLFormElement | null>(null);
  const formRef = useMergedRef(form, ref);
  const focusNext = useRef<string | null>(null);
  const here = useLatest(at);
  const titleId = useId();
  const historyKey = `x-govuk-ui-form-steps:${titleId}`;
  // Which of the form's own entries in the browser's history is the current one, from 0.
  const entry = useRef<number | null>(null);
  // Before any step is known, as when every step is in a wrapper of your own, nothing shows.
  const ready = count > 0;
  // At Check your answers, before the answers are sent and after.
  const atReview = ready && at >= count;
  const step = steps[at];
  // Check your answers lists the answers again when a field's question or answer changes while it
  // shows, such as when a Select's labels arrive from items in a wrapper.
  const [summaries, setSummaries] = useState(0);
  const listing = useLatest(atReview && !sent);
  const fieldChanged = useCallback(() => {
    if (listing.current) {
      setSummaries((count) => count + 1);
    }
  }, []);

  /** The steps that apply to the answers so far, in order, leaving out a step being skipped. */
  const planFor = (leaving?: number) => {
    const element = form.current;
    if (!element) {
      return steps.map((_, index) => index);
    }
    const data = leaving === undefined ? new FormData(element) : answersLeaving(element, leaving);
    return steps.flatMap((each, index) => (!each.when || each.when(data) ? [index] : []));
  };
  const replan = (leaving?: number) => {
    const next = planFor(leaving);
    setPlan((current) => (current.join() === next.join() ? current : next));
    return next;
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: the plan is worked out once mounted, and again as steps come and go.
  useLayoutEffect(() => {
    replan();
  }, [count]);

  // The steps that apply are worked out again a frame after each change, once React has drawn it,
  // such as in a hidden input that a control fills from its state. A slider or a toggle group
  // changes its answer with a key or a press, not with typing.
  const planning = useRef(0);
  const replanNow = useLatest(() => replan());
  const replanSoon = () => {
    cancelAnimationFrame(planning.current);
    planning.current = requestAnimationFrame(() => replanNow.current());
  };
  useEffect(() => () => cancelAnimationFrame(planning.current), []);

  /** What the current entry in the browser's history says, which is the step it shows. */
  const placeAt = (step: number) => {
    const place: Place = { step, entry: entry.current ?? 0 };
    return { ...window.history.state, [historyKey]: place };
  };
  /** Shows a step, or Check your answers, and moves focus to it, with its place in history. */
  const moveTo = (where: number, push = true) => {
    setAt(where);
    focusNext.current = where >= count ? "summary" : "step";
    if (historyOn && push) {
      entry.current = (entry.current ?? 0) + 1;
      window.history.pushState(placeAt(where), "");
    }
  };
  const go = (where: number, { push = true } = {}) => {
    replan();
    moveTo(where, push);
  };
  const summaryRows = (index: number, skipping: Set<number>): FormStepsAnswer[] => {
    if (!form.current) {
      return [];
    }
    const data = new FormData(form.current);
    // The step's questions in the page's order, leaving out any users cannot see.
    const id = registered[index]?.id;
    const asked = inPageOrder(
      [...((id && stepFields.current.get(id)) || [])].filter(
        ([, field]) => field.shown?.() !== false,
      ),
      ([, field]) => document.getElementById(field.id),
    );
    const each = asked.map(
      ([name, field]): FormStepsAnswer => ({
        step: index,
        question: field.label,
        values: answersOf(field, name, data),
        id: field.id,
        skipped: false,
      }),
    );
    if (skipping.has(index)) {
      return each.map((row) => ({ ...row, values: [], skipped: true }));
    }
    const own = steps[index]?.summary;
    if (own) {
      return [
        {
          step: index,
          question: steps[index]?.title ?? each[0]?.question,
          values: [],
          id: each[0]?.id ?? "",
          skipped: false,
          summary: own(data),
        },
      ];
    }
    return each;
  };

  /** The next step that applies and has not been answered, or Check your answers. */
  const following = (
    from: number,
    route: number[],
    answering: Set<number>,
    skipping: Set<number>,
  ) => {
    const later = route.filter((index) => index > from);
    if (returning.current) {
      const missing = later.find((index) => !answering.has(index) && !skipping.has(index));
      if (missing !== undefined) {
        return missing;
      }
      returning.current = false;
      return count;
    }
    return later[0] ?? count;
  };

  // Each step takes focus as it comes, so screen readers start at the question. In a card, the
  // step's first answer takes focus, or the chosen answer if there is one. On a page, the step's
  // heading takes focus. Focus moves a frame after the change, once the press that caused it is
  // over, because Safari focuses the nearest focusable ancestor of a pressed button. A step that
  // the browser's Back brings while the form is busy is inert, and takes focus once it is not.
  // biome-ignore lint/correctness/useExhaustiveDependencies: focus moves after each change of place.
  useEffect(() => {
    const wanted = focusNext.current;
    if (!wanted || busy) {
      return;
    }
    focusNext.current = null;
    const frame = requestAnimationFrame(() => {
      const root = form.current;
      if (!root) {
        return;
      }
      if (wanted === "summary") {
        const section = root.closest<HTMLElement>(".x-govuk-ui-form-steps");
        const all = (selector: string) => [
          ...(section?.querySelectorAll<HTMLElement>(selector) ?? []),
        ];
        // On a page, the page's heading takes focus, such as Check your answers, a heading of your
        // own above the answers, or the Panel once they are sent. The steps' own are out of sight.
        // Otherwise the first heading of the answers does, or the answers themselves.
        focusFirst([
          ...(layout === "page" ? all("h1") : []),
          ...all(
            ".x-govuk-ui-form-steps-review-title, .x-govuk-ui-form-steps-summary, .x-govuk-ui-form-steps-done",
          ),
        ]);
        return;
      }
      if (wanted.startsWith("#")) {
        // A question asked again takes focus at its answer, or at the chosen answer of a group.
        const field = document.getElementById(wanted.slice(1));
        const group = field?.closest("fieldset:not([data-step])");
        return (group?.querySelector<HTMLElement>("input:checked") ?? field)?.focus();
      }
      const current = root.querySelector<HTMLElement>(`[data-step="${at}"]`);
      // On a page, the step's title takes focus at whatever level it is, or else its question's
      // heading. In a card, and on a page without either, the chosen answer takes focus, or else
      // the first.
      const headings =
        layout === "page"
          ? [
              current?.querySelector<HTMLElement>(":scope > .x-govuk-ui-form-step-title"),
              current?.querySelector<HTMLElement>("h1"),
            ]
          : [];
      focusFirst([
        ...headings,
        current?.querySelector<HTMLElement>("input:checked"),
        ...(current?.querySelectorAll<HTMLElement>(
          "input:not([type=hidden]), textarea, select, button[role=combobox], [tabindex='0']",
        ) ?? []),
      ]);
    });
    return () => cancelAnimationFrame(frame);
  }, [at, sent, busy]);

  // Check your answers lists the answers each time the form comes to it, however it does, such as
  // by Continue or by a `step` given by the page. It lists them again as the steps register, such
  // as steps in a wrapper of your own that a `defaultStep` starts after.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the answers are listed as the form arrives, and as its steps register.
  useLayoutEffect(() => {
    if (atReview && !sent) {
      setRows(planFor().flatMap((index) => summaryRows(index, skipped)));
    }
  }, [atReview, sent, registered, summaries]);

  // With history, the browser's current entry always records the step the form is on. Continue and
  // Back add an entry first. Otherwise the step changes in place, such as when the steps in a
  // wrapper of your own register and the step asked for is known.
  // biome-ignore lint/correctness/useExhaustiveDependencies: The entry is written again as the step changes.
  useEffect(() => {
    if (historyOn) {
      // A page that loads again is on the entry it was on.
      const place: Place | undefined = window.history.state?.[historyKey];
      entry.current ??= place?.entry ?? 0;
      window.history.replaceState(placeAt(at), "");
    }
  }, [historyOn, historyKey, at]);
  // The browser's Back and Forward move between the steps. Once the answers are sent, the form is one
  // finished thing, and its steps are no places to go back to. Back then passes over them, to
  // whatever came before the form. The listener is set once, and calls the latest go.
  const sentNow = useLatest(sent);
  const goNow = useLatest(go);
  useEffect(() => {
    if (!historyOn) {
      return;
    }
    const moved = (event: PopStateEvent) => {
      const place: Place | undefined = event.state?.[historyKey];
      if (!place) {
        return;
      }
      const back = place.entry < (entry.current ?? 0);
      entry.current = place.entry;
      if (!sentNow.current) {
        work.current?.abort();
        goNow.current(place.step, { push: false });
      } else if (back) {
        window.history.go(-place.entry - 1);
      }
    };
    window.addEventListener("popstate", moved);
    return () => window.removeEventListener("popstate", moved);
  }, [historyOn, historyKey]);

  const begin = () => {
    const controller = new AbortController();
    work.current = controller;
    setBusy(true);
    return controller.signal;
  };
  const end = () => {
    work.current = null;
    setBusy(false);
  };

  const finish = async (data: FormData, skipping = skipped) => {
    const element = form.current;
    if (!onComplete) {
      element?.submit();
      return;
    }
    begin();
    let errors: Awaited<Outcome>;
    try {
      errors = await onComplete(data);
    } finally {
      end();
    }
    const wrong = Object.entries(errors ?? {}).filter(([, message]) => present(message));
    if (wrong.length > 0) {
      // The form goes back to the first step with something to fix.
      const first = plan.find((index) =>
        wrong.some(([name]) =>
          element?.querySelector(
            `[data-step="${index}"] [name="${CSS.escape(name)}"], [data-step="${index}"] [name^="${CSS.escape(name)}-"]`,
          ),
        ),
      );
      if (first !== undefined) {
        returning.current = true;
        // On the step already, the Form moves focus to the errors, and nothing else takes it.
        focusNext.current = first === here.current ? null : "step";
        setAt(first);
      }
      return errors;
    }
    // The answers stay on show once sent, unless something else takes their place.
    setRows(planFor().flatMap((index) => summaryRows(index, skipping)));
    setSent(true);
    focusNext.current = "summary";
  };

  const onSubmit = async (data: FormData) => {
    if (work.current) {
      return;
    }
    if (atReview) {
      return finish(data);
    }
    const own = step?.onContinue;
    let signal: AbortSignal | undefined;
    if (own) {
      signal = begin();
      let errors: Awaited<Outcome>;
      try {
        errors = await own(data);
      } finally {
        end();
      }
      if (errors && Object.values(errors).some(present)) {
        // Users who have left the step meet its errors when they come to continue from it again.
        return signal.aborted ? undefined : errors;
      }
    }
    const answering = new Set(answered).add(at);
    const skipping = new Set(skipped);
    skipping.delete(at);
    setAnswered(answering);
    setSkipped(skipping);
    const route = replan();
    if (signal?.aborted) {
      return;
    }
    const next = following(at, route, answering, skipping);
    if (next >= count && !checkAnswers) {
      // The last step sends the answers, without Check your answers.
      return finish(data, skipping);
    }
    // The plan is worked out already, just above.
    moveTo(next);
  };

  const skip = () => {
    // While the answers are saved or sent, a press would send them again, without this step's.
    if (work.current) {
      return;
    }
    const skipping = new Set(skipped).add(at);
    const answering = new Set(answered);
    answering.delete(at);
    setSkipped(skipping);
    setAnswered(answering);
    // The skipped step's answers are left out at once, so the steps after follow from the rest.
    const route = replan(at);
    const next = following(at, route, answering, skipping);
    if (next >= count && !checkAnswers) {
      if (form.current) {
        void finish(answersLeaving(form.current, at), skipping);
      }
      return;
    }
    // The skipped step is disabled once the form renders again, so its answers stay out of the
    // plan and Check your answers. The plan already leaves them out, so it is not worked out again.
    moveTo(next);
  };

  const previous = plan.filter((index) => index < at).at(-1);
  const goBack = () => {
    if (work.current) {
      return;
    }
    returning.current = false;
    if (previous !== undefined) {
      go(previous);
    }
  };
  // Change asks the question again, then comes back to Check your answers.
  const change = (row: FormStepsAnswer) => {
    // While the answers are sent, they cannot change.
    if (work.current) {
      return;
    }
    returning.current = true;
    setSent(false);
    go(row.step);
    if (row.id) {
      focusNext.current = `#${row.id}`;
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLFormElement>) => {
    if (!keyboardShortcut || event.key !== "Enter" || !(event.metaKey || event.ctrlKey)) {
      return;
    }
    event.preventDefault();
    event.currentTarget.requestSubmit();
  };

  const position = atReview ? plan.length : plan.indexOf(at);
  const settled = plan.filter((index) => answered.has(index) || skipped.has(index)).length;
  const last = !checkAnswers && plan.at(-1) === at;
  const label = atReview || last ? labels.submit : (step?.labels?.continue ?? labels.continue);
  const card = layout === "card";
  const replaced = sent && Boolean(doneContent);

  // What a card shows, which fades in as it changes. It is a step, the answers, or what takes
  // their place once they are sent. The step is the one asked for, not the one on show. Steps in
  // a wrapper register after the first render, which changes the step on show as the page loads,
  // and that must start no fade.
  let stage: number | "answers" | "done" = wanted;
  if (replaced) {
    stage = "done";
  } else if (sent || (ready && wanted >= count)) {
    stage = "answers";
  }
  // In a card, the step that was on show stays for a moment as it leaves, and fades out over what
  // takes its place.
  const timing = useMotionTiming();
  const [lastStage, setLastStage] = useState(stage);
  const [leaving, setLeaving] = useState<number | null>(null);
  const [moved, setMoved] = useState(false);
  if (lastStage !== stage) {
    setLastStage(stage);
    setMoved(true);
    const step = typeof lastStage === "number" && lastStage < count ? lastStage : null;
    setLeaving(card && !timing.reduced ? step : null);
  }
  // The step that leaves keeps the place it had. Every step is in the layout only while it is on
  // show, so the place is measured while it is, and given back as the step leaves.
  const stepPlace = useRef({ top: 0, left: 0, width: 0 });
  useLayoutEffect(() => {
    const going =
      leaving === null
        ? null
        : form.current?.querySelector<HTMLElement>(`[data-step="${leaving}"]`);
    if (!going) {
      setLeaving(null);
      return;
    }
    const { top, left, width } = stepPlace.current;
    Object.assign(going.style, { top: `${top}px`, left: `${left}px`, width: `${width}px` });
    const stop = fadeOut(going, () => setLeaving(null));
    return () => {
      stop();
      for (const side of ["top", "left", "width"]) {
        going.style.removeProperty(side);
      }
    };
  }, [leaving]);
  useLayoutEffect(() => {
    const shown = sent ? null : form.current?.querySelector<HTMLElement>(`[data-step="${at}"]`);
    if (shown && !shown.hasAttribute("data-leaving")) {
      stepPlace.current = {
        top: shown.offsetTop,
        left: shown.offsetLeft,
        width: shown.offsetWidth,
      };
    }
  });

  // The parts read the form through stable functions, so a FormStepsProvider is told of a change
  // only when the form changes.
  const latest = useLatest({ goBack, skip, change });
  const backNow = useCallback(() => latest.current.goBack(), []);
  const skipNow = useCallback(() => latest.current.skip(), []);
  const changeNow = useCallback((row: FormStepsAnswer) => latest.current.change(row), []);
  // Steps skipped or not asked are disabled, so the form leaves their answers out.
  const dataNow = useCallback(() => (form.current ? new FormData(form.current) : null), []);
  const canGoBack = !sent && previous !== undefined;
  const canSkip = Boolean(step?.optional) && !atReview && !sent;
  const listed = atReview || sent ? rows : noAnswers;
  const answeredSteps = useMemo(() => [...answered].sort((a, b) => a - b), [answered]);
  const skippedSteps = useMemo(() => [...skipped].sort((a, b) => a - b), [skipped]);
  const controls = useMemo<UseFormStepsResult>(
    () => ({
      step: at,
      count,
      position,
      total: plan.length,
      settled,
      answered: answeredSteps,
      skipped: skippedSteps,
      reviewing: atReview && !sent,
      sent,
      busy,
      back: canGoBack ? backNow : null,
      skip: canSkip ? skipNow : null,
      data: dataNow,
    }),
    [
      at,
      count,
      position,
      plan.length,
      settled,
      answeredSteps,
      skippedSteps,
      atReview,
      sent,
      busy,
      canGoBack,
      canSkip,
      backNow,
      skipNow,
      dataNow,
    ],
  );
  const answers = useMemo(() => ({ answers: listed, change: changeNow }), [listed, changeNow]);
  const shared = useMemo(
    () => ({ controls, labels, layout, replaced }),
    [controls, labels, layout, replaced],
  );
  // A FormStepsProvider around the form is told where it is, so parts outside it can show it.
  const provider = useContext(ProviderContext);
  const publish = provider?.publish;
  useLayoutEffect(() => publish?.(shared), [publish, shared]);
  useLayoutEffect(() => () => publish?.(null), [publish]);
  // Each part a service places takes the place of the form's own. A part among the form's
  // children is known as the server renders too, so the first HTML draws it once.
  const [ownPlaced, ownClaim] = useClaims();
  const placed = provider?.placed ?? ownPlaced;
  const claim = provider?.claim ?? ownClaim;
  const types = elements.map((child) => child.type);
  const drawBack = back && !placed.back && !types.includes(FormStepsBack);
  const drawProgress = progress && !placed.progress && !types.includes(FormStepsProgress);
  const drawSummary = !placed.summary && !types.includes(FormStepsSummary);

  const ring = 2 * Math.PI * 7;
  const progressRing = card && drawProgress && (
    <span
      className="x-govuk-ui-form-steps-ring"
      role="progressbar"
      aria-label={labels.progressRing}
      aria-valuemin={0}
      aria-valuemax={plan.length}
      aria-valuenow={sent ? plan.length : settled}
      aria-valuetext={
        sent || atReview ? labels.allAnswered : labels.progress(position + 1, plan.length)
      }
    >
      <svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">
        <circle className="x-govuk-ui-form-steps-ring-track" cx="9" cy="9" r="7" />
        <circle
          className="x-govuk-ui-form-steps-ring-fill"
          cx="9"
          cy="9"
          r="7"
          strokeDasharray={ring}
          strokeDashoffset={ring * (1 - (sent ? 1 : settled / Math.max(1, plan.length)))}
        />
      </svg>
    </span>
  );

  const backControl =
    drawBack && canGoBack ? (
      card ? (
        <PassingButton moved={moved} disabled={busy} onClick={goBack}>
          {labels.back}
        </PassingButton>
      ) : (
        <StepsBack />
      )
    ) : null;

  // The last press sends the answers, with the success sound once they are taken.
  const submit = ready && (
    <Button
      type="submit"
      size={card ? "small" : undefined}
      loading={busy}
      aria-keyshortcuts={keyboardShortcut ? "Meta+Enter Control+Enter" : undefined}
    >
      {label}
      {card && keyboardShortcut && (
        <Kbd aria-hidden="true" className="x-govuk-ui-form-steps-shortcut" shortcut="↵" />
      )}
    </Button>
  );
  const skipProps = { disabled: busy, onClick: skip, children: labels.skip };
  const skipButton = card ? (
    <PassingButton moved={moved} {...skipProps} />
  ) : (
    <Button variant="secondary" {...skipProps} />
  );
  const skipControl = canSkip ? skipButton : null;

  // Every step stays in the form, so answers are kept as users move back and forth. Steps
  // skipped or not asked are disabled while out of sight, so their answers are not sent. A step
  // whose place is not known yet stays out of sight until it registers.
  const host: StepsHost = {
    registry,
    indexOf: (id) => {
      const index = registered.findIndex((entry) => entry.id === id);
      return index < 0 ? null : index;
    },
    draw: (id, index, each, place) => {
      // The step's own options, which FormSteps reads, and the fieldset's props, which it draws.
      const {
        title: stepTitle,
        titleLevel = layout === "page" ? 1 : 3,
        hint,
        children: fields,
        validate: _validate,
        onContinue: _onContinue,
        when: _when,
        optional: _optional,
        labels: _labels,
        summary: _summary,
        ref: _ref,
        className = "",
        ...props
      } = each;
      const Title = `h${titleLevel}` as const;
      const going = index !== null && index === leaving;
      return (
        <fieldset
          role="presentation"
          {...props}
          ref={place}
          className={`x-govuk-ui-form-step ${className}`.trim()}
          data-step={index ?? undefined}
          hidden={(index !== at || sent) && !going}
          // A step that is leaving takes no input, and screen readers pass over it.
          data-leaving={going || undefined}
          inert={going || props.inert}
          disabled={index !== null && index !== at && (skipped.has(index) || !plan.includes(index))}
        >
          {layout === "page" && title && (
            <span className="x-govuk-ui-form-steps-caption">{title}</span>
          )}
          {stepTitle && <Title className="x-govuk-ui-form-step-title">{stepTitle}</Title>}
          {hint && <div className="x-govuk-ui-hint">{hint}</div>}
          <div className="x-govuk-ui-form-step-fields">
            <StepFields step={id} fields={stepFields} changed={fieldChanged}>
              {fields}
            </StepFields>
          </div>
        </fieldset>
      );
    },
  };

  const body = (
    // While a step's answers are saved or sent, the steps take no input, so the answers on show
    // are the answers sent. The keys that choose an answer pass over them too. The steps are not
    // disabled, because a disabled field leaves the form's data, and the answers are listed from
    // that data once they are sent. Skip and Back do nothing meanwhile, and the form's own
    // buttons for them are disabled.
    <div className="x-govuk-ui-form-steps-body" inert={busy}>
      {!card && drawProgress && <StepsProgress />}
      {/* On a page, once the answers are sent, a Panel above them says so, as GOV.UK's
          confirmation page does. */}
      {!card && sent && !replaced && <Panel title={doneLabel} />}
      <StepsContext value={host}>{numberSteps(children)}</StepsContext>
      {drawSummary && <StepsSummary />}
      {sent && doneContent && (
        <div className="x-govuk-ui-form-steps-done" tabIndex={-1}>
          {doneContent}
        </div>
      )}
    </div>
  );

  return (
    // The parts inside the form claim their places from it, or from a FormStepsProvider around it.
    // A FormSteps inside one of the steps answers to no FormStepsProvider of the form's.
    <ProviderContext value={null}>
      <ClaimContext value={claim}>
        <ControlsContext value={controls}>
          <AnswersContext value={answers}>
            <SharedContext value={shared}>
              <section
                className={`x-govuk-ui-form-steps ${className}`.trim()}
                style={style}
                data-layout={layout}
                data-done={sent || undefined}
                // SoundScope plays the success sound as the answers are taken.
                data-success={sent || undefined}
                aria-labelledby={card && title ? titleId : undefined}
              >
                {card && (
                  <header className="x-govuk-ui-form-steps-header">
                    {icon && <span className="x-govuk-ui-form-steps-icon">{icon}</span>}
                    <h3 id={titleId} className="x-govuk-ui-form-steps-title">
                      {title}
                    </h3>
                    {progressRing}
                  </header>
                )}
                {!card && backControl}
                <Form
                  {...formProps}
                  ref={formRef}
                  className="x-govuk-ui-form-steps-form"
                  // Pressing anywhere in it that is not a control puts focus in the form, so keys
                  // that work across it, such as Choices' letters, reach it.
                  tabIndex={-1}
                  errorSummary={errorSummary}
                  validate={(data) => (atReview || !step?.validate ? {} : step.validate(data))}
                  onSubmit={(data) => onSubmit(data)}
                  onKeyDown={chain(givenKeyDown, onKeyDown)}
                  // The steps that apply follow every change, whatever a service's own handlers
                  // do.
                  onInput={both(givenInput, replanSoon)}
                  onChange={both(givenChange, replanSoon)}
                  onClick={both(givenClick, replanSoon)}
                  onKeyUp={both(givenKeyUp, replanSoon)}
                >
                  {card ? <AutoHeight stage={stage}>{body}</AutoHeight> : body}
                  {card ? (
                    <div className="x-govuk-ui-form-steps-footer">
                      <AutoHeight stage={sent ? "sent" : "asking"}>
                        <AutoHeightStages
                          stage={sent ? "sent" : "asking"}
                          className="x-govuk-ui-form-steps-actions"
                        >
                          {sent ? (
                            <Tag colour="green">{doneLabel}</Tag>
                          ) : (
                            <>
                              {backControl}
                              <span className="x-govuk-ui-form-steps-gap" />
                              {actions}
                              {skipControl}
                              {submit}
                            </>
                          )}
                        </AutoHeightStages>
                      </AutoHeight>
                    </div>
                  ) : (
                    !sent && (
                      <ButtonGroup className="x-govuk-ui-form-steps-buttons">
                        {submit}
                        {skipControl}
                        {actions}
                      </ButtonGroup>
                    )
                  )}
                </Form>
              </section>
            </SharedContext>
          </AnswersContext>
        </ControlsContext>
      </ClaimContext>
    </ProviderContext>
  );
}

export type FormStepsProviderProps = {
  /** The FormSteps, and its parts placed outside it. */
  children: ReactNode;
};

/**
 * Lets FormStepsBack and FormStepsProgress sit outside the FormSteps inside it, such as a
 * FormStepsBack in a ServicePage's `back`, above the page's main content, where GOV.UK puts a Back
 * link. `useFormSteps` reads the form there too. Put it around one FormSteps and its parts. It
 * renders no element.
 *
 * The form tells it where it is once the page has loaded, so a part outside the form shows nothing
 * in the first HTML. Give ServicePage's `back` a FormStepsBack only while `useFormSteps().back` is
 * there, so the page keeps no empty place for it.
 */
export function FormStepsProvider({ children }: FormStepsProviderProps) {
  const [shared, publish] = useState<StepsShared | null>(null);
  const [placed, claim] = useClaims();
  const provider = useMemo(() => ({ publish, claim, placed }), [claim, placed]);
  return (
    <ProviderContext value={provider}>
      <ClaimContext value={claim}>
        <ControlsContext value={shared?.controls ?? null}>
          <SharedContext value={shared}>{children}</SharedContext>
        </ControlsContext>
      </ClaimContext>
    </ProviderContext>
  );
}

/**
 * Where the FormSteps around it is, and ways to move it on, for a part of your own, such as a
 * button beside Continue or a heading above the answers. It reads a FormStepsProvider too. Null
 * outside both.
 */
export function useFormSteps(): UseFormStepsResult | null {
  return useContext(ControlsContext);
}

/**
 * The answers Check your answers lists, and Change, for a list of your own, as FormStepsSummary
 * lists them. Null outside the form, as a FormStepsProvider does not carry them. Read it in the
 * part that lists them, not in one that draws the steps, which would list them again each time
 * without end.
 *
 * As the answers come, focus moves to the form's first `h1` on a page, or else to a heading with
 * the class `x-govuk-ui-form-steps-review-title`. Give your list one, or move focus to it yourself.
 * The words FormStepsSummary writes for an answer skipped or not given come from
 * `useLabels("formSteps", defaultFormStepsLabels)`.
 */
export function useFormStepsAnswers({
  summary = false,
}: UseFormStepsAnswersOptions = {}): UseFormStepsAnswersResult | null {
  const answers = useContext(AnswersContext);
  // Outside the form there are no answers, so a list there takes no place from the form's own.
  useClaim(summary && answers ? "summary" : null);
  return answers;
}

export type FormStepsBackProps = Omit<BackLinkProps, "href" | "render" | "children">;

/** The form's Back link, as FormSteps draws it. @internal */
function StepsBack({ className = "", onClick, ...props }: FormStepsBackProps) {
  const shared = useContext(SharedContext);
  const back = shared?.controls.back;
  if (!shared || !back) {
    return null;
  }
  return (
    <BackLink
      {...props}
      href="#"
      className={`x-govuk-ui-form-steps-back ${className}`.trim()}
      onClick={chain(onClick, (event) => {
        event.preventDefault();
        back();
      })}
    >
      {shared.labels.back}
    </BackLink>
  );
}

/**
 * The form's Back link, which goes back to the step before that applies. It shows from the second
 * step on, until the answers are sent. While one is in the form, or in a FormStepsProvider around
 * it, FormSteps draws no Back of its own.
 */
export function FormStepsBack(props: FormStepsBackProps) {
  useClaim("back");
  return <StepsBack {...props} />;
}

export type FormStepsProgressProps = Omit<ComponentPropsWithRef<"p">, "children">;

/** How far along the form is, as FormSteps draws it. @internal */
function StepsProgress({ className = "", ...props }: FormStepsProgressProps) {
  const shared = useContext(SharedContext);
  if (!shared) {
    return null;
  }
  const { position, total, reviewing, sent } = shared.controls;
  if (reviewing || sent || total < 2) {
    return null;
  }
  return (
    <p {...props} className={`x-govuk-ui-form-steps-progress ${className}`.trim()}>
      {shared.labels.progress(position + 1, total)}
    </p>
  );
}

/**
 * How far along the form is, such as "Question 2 of 5", among the steps that apply to the answers
 * so far. It shows while two steps or more apply, until Check your answers. While one is in the
 * form, FormSteps draws no progress of its own, neither these words nor a card's ring.
 */
export function FormStepsProgress(props: FormStepsProgressProps) {
  useClaim("progress");
  return <StepsProgress {...props} />;
}

export type FormStepsSummaryProps = Omit<ComponentPropsWithRef<"div">, "title"> & {
  /**
   * The heading above the answers. By default, on a page, its `checkAnswers` label, "Check your
   * answers", until the answers are sent. Give null for none, such as below a heading of your own.
   */
  title?: ReactNode;
  /**
   * The level of its heading. By default, 1 on a page, as the page's heading, and 3 in a card. A
   * section beneath a heading of your own takes 2.
   */
  titleLevel?: 1 | 2 | 3 | 4;
  /**
   * The steps whose answers it lists, by their places among the steps, from 0, such as a section
   * of the form. By default, every step that applies.
   */
  steps?: readonly number[];
  /** Rows of your own after the answers, as SummaryListRow parts. */
  children?: ReactNode;
};

/** The answers, as FormSteps lists them. @internal */
function StepsSummary({
  claims = false,
  title,
  titleLevel,
  steps: only,
  children,
  className = "",
  ...props
}: FormStepsSummaryProps & {
  /** Whether it takes the form's own list's place, as a FormStepsSummary does. */
  claims?: boolean;
}) {
  const shared = useContext(SharedContext);
  const listed = useFormStepsAnswers({ summary: claims });
  if (!shared || !listed) {
    return null;
  }
  const { controls, labels, layout, replaced } = shared;
  const { reviewing, sent } = controls;
  const { answers, change } = listed;
  if (!(reviewing || sent) || replaced) {
    return null;
  }
  const card = layout === "card";
  const rows = only ? answers.filter((answer) => only.includes(answer.step)) : answers;
  if (only && rows.length === 0 && !children) {
    return null;
  }
  // Check your answers heads the list on a page until the answers are sent, unless given a title.
  let heading = title;
  if (heading === undefined) {
    heading = card || sent ? null : labels.checkAnswers;
  }
  const Heading = `h${titleLevel ?? (card ? 3 : 1)}` as const;
  return (
    <div {...props} className={`x-govuk-ui-form-steps-review ${className}`.trim()}>
      {present(heading) && (
        <Heading className="x-govuk-ui-form-steps-review-title" tabIndex={-1}>
          {heading}
        </Heading>
      )}
      <SummaryList
        className="x-govuk-ui-form-steps-summary"
        tabIndex={card ? -1 : undefined}
        noBorder={card}
      >
        {rows.map((row, index) => {
          const muted = row.skipped || row.values.length === 0;
          let values = row.values;
          if (row.skipped) {
            values = [labels.skipped];
          } else if (values.length === 0) {
            values = [labels.notAnswered];
          }
          return (
            <SummaryListRow
              key={`${row.step}-${row.id || index}`}
              label={row.question}
              actions={
                <SummaryListAction
                  hiddenText={labels.changeAnswer(row.question)}
                  // biome-ignore lint/correctness/noChildrenProp: The words are its label.
                  children={labels.change}
                  onClick={() => change(row)}
                />
              }
            >
              {"summary" in row
                ? row.summary
                : values.map((value, place) => (
                    <span
                      // biome-ignore lint/suspicious/noArrayIndexKey: answers are listed in a fixed order.
                      key={place}
                      className="x-govuk-ui-form-steps-answer"
                      data-muted={muted || undefined}
                    >
                      {value}
                    </span>
                  ))}
            </SummaryListRow>
          );
        })}
        {children}
      </SummaryList>
    </div>
  );
}

/**
 * The answers as Check your answers lists them, each with Change, where you place it among the
 * form's steps. It shows on Check your answers, and stays once the answers are sent. Give each of
 * several a `title` and the `steps` of a section, as GOV.UK lists a long form's answers. While one
 * is in the form, FormSteps lists no answers of its own. Put it inside the form, because a
 * FormStepsProvider does not carry the answers.
 */
export function FormStepsSummary(props: FormStepsSummaryProps) {
  return <StepsSummary {...props} claims />;
}
