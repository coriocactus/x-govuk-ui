"use client";

import { type ComponentPropsWithRef, type ReactNode, useState } from "react";
import { Button, type ButtonProps } from "./button";
import { useControllableState } from "./controllable-state";
import { chain } from "./events";
import { useLabels } from "./labels";
import { Tooltip } from "./tooltip";

export type MessageActionsProps = ComponentPropsWithRef<"div">;

/**
 * A row of tools for one message, such as `CopyButton`, `MessageRating` and `MessageRetry`, or
 * any `MessageAction`. Conversation's `ConversationActions` is one.
 */
export function MessageActions({ className = "", ...props }: MessageActionsProps) {
  return <div {...props} className={`x-govuk-ui-message-tools ${className}`.trim()} />;
}

export type MessageActionProps = Omit<ComponentPropsWithRef<"button">, "children"> & {
  /** Names the tool, for screen readers, and shows in its tooltip. */
  label: string;
  /** The tool's icon, about 16 pixels square. */
  icon: ReactNode;
};

/** One tool, as a quiet icon Button with its name in a Tooltip. */
export function MessageAction({ label, icon, className = "", ...props }: MessageActionProps) {
  return (
    <Tooltip content={label}>
      <Button
        {...props}
        variant="quiet"
        size="small-icon"
        aria-label={label}
        className={`x-govuk-ui-message-tool ${className}`.trim()}
      >
        {icon}
      </Button>
    </Tooltip>
  );
}

const icon = (path: ReactNode) => (
  <svg
    viewBox="0 0 24 24"
    width="16"
    height="16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {path}
  </svg>
);
// A raised thumb. Turned over, it is the thumb down.
const thumb = (
  <path d="M7 11v9H4v-9zM7 11l4-7c1.6 0 2.6 1.3 2.2 2.8L12.6 10H18a2 2 0 0 1 2 2.3l-1.1 6A2 2 0 0 1 16.9 20H7" />
);
// The thumb twice, one over the other. The second is the filled thumb, which the stylesheet
// shows once the thumb is chosen.
const thumbs = (
  <>
    {thumb}
    {thumb}
  </>
);

export type MessageRatingValue = "up" | "down";

export type MessageRatingProps = Omit<
  ComponentPropsWithRef<"span">,
  "defaultValue" | "onValueChange"
> & {
  /** The rating given. Leave it out to let the rating keep track. */
  value?: MessageRatingValue | null;
  defaultValue?: MessageRatingValue | null;
  onValueChange?: (value: MessageRatingValue | null) => void;
  /** Its words, in place of a LabelsProvider's or the defaults. */
  labels?: Partial<MessageRatingLabels>;
};

/** The words Message rating writes, which a LabelsProvider or its `labels` can change. */
export type MessageRatingLabels = {
  /** Names the thumb up. */
  up: string;
  /** Names the thumb down. */
  down: string;
};

export const defaultMessageRatingLabels: MessageRatingLabels = {
  up: "Helpful",
  down: "Not helpful",
};

/**
 * A thumb up and a thumb down, for saying whether a reply helped. The chosen thumb fills from its
 * middle, and pressing it again takes the rating back. Screen readers hear each as a pressed
 * button.
 */
export function MessageRating({
  value,
  defaultValue = null,
  onValueChange,
  labels: ownLabels,
  className = "",
  ...props
}: MessageRatingProps) {
  const labels = useLabels("messageRating", defaultMessageRatingLabels, ownLabels);
  const [rating, setRating] = useControllableState(value, defaultValue, onValueChange);
  const rate = (next: MessageRatingValue) => setRating(rating === next ? null : next);
  return (
    <span {...props} className={`x-govuk-ui-message-rating ${className}`.trim()}>
      <MessageAction
        label={labels.up}
        icon={icon(thumbs)}
        aria-pressed={rating === "up"}
        className="x-govuk-ui-message-rate"
        onClick={() => rate("up")}
      />
      <MessageAction
        label={labels.down}
        icon={icon(<g transform="rotate(180 12 12)">{thumbs}</g>)}
        aria-pressed={rating === "down"}
        className="x-govuk-ui-message-rate"
        onClick={() => rate("down")}
      />
    </span>
  );
}

export type MessageRetryProps = Omit<
  MessageActionProps,
  "label" | "icon" | "onClick" | "disabled"
> & {
  /** Asks for the reply again. */
  onRetry?: () => void;
  label?: string;
  disabled?: boolean;
  /**
   * Keeps the tool in its place but refuses a press, with the refusing sound and a shake, such as
   * for a reply too old to ask for again. Screen readers hear it as unavailable.
   */
  unavailable?: boolean;
};

/** The words Message actions writes, which a LabelsProvider can change. */
export type MessageActionsLabels = {
  /** Names the button that sends a message again. */
  retry: string;
  /** Names the list of suggested questions. */
  suggestions: string;
};

export const defaultMessageActionsLabels: MessageActionsLabels = {
  retry: "Try again",
  suggestions: "Suggested questions",
};

/**
 * Asks for the reply again. Its arrow turns once round as it is pressed. An unavailable button
 * shakes instead.
 */
export function MessageRetry({
  onRetry,
  label: ownLabel,
  disabled,
  unavailable = false,
  className = "",
  onPointerDown,
  onKeyDown,
  ...props
}: MessageRetryProps) {
  const words = useLabels("messageActions", defaultMessageActionsLabels);
  const label = ownLabel ?? words.retry;
  // Each press turns the arrow again, or shakes it. A new key restarts the animation from the
  // beginning.
  const [presses, setPresses] = useState(0);
  const refuse = () => setPresses((count) => count + 1);
  return (
    <MessageAction
      {...props}
      label={label}
      disabled={disabled}
      aria-disabled={unavailable || undefined}
      className={`x-govuk-ui-message-retry ${className}`.trim()}
      icon={
        <span
          key={presses}
          className="x-govuk-ui-message-retry-icon"
          data-turning={(!unavailable && presses > 0) || undefined}
          data-refused={(unavailable && presses > 0) || undefined}
        >
          {icon(<path d="M20 12a8 8 0 1 1-2.4-5.7M20 4v4h-4" />)}
        </span>
      }
      // An unavailable button is never pressed, so its refusal responds to the pointer and keys.
      onPointerDown={chain(onPointerDown, unavailable ? refuse : undefined)}
      onKeyDown={chain(
        onKeyDown,
        unavailable
          ? (event) => {
              if (event.key === "Enter" || event.key === " ") {
                refuse();
              }
            }
          : undefined,
      )}
      onClick={() => {
        setPresses((count) => count + 1);
        onRetry?.();
      }}
    />
  );
}

export type MessageSuggestionsProps = ComponentPropsWithRef<"ul"> & {
  /** Names the list for screen readers, such as "Suggested questions". */
  "aria-label"?: string;
  /** The suggestions, as `MessageSuggestion` parts. */
  children: ReactNode;
};

/**
 * Questions or replies the user might send next, as the latest reply's own offer of what to ask.
 * Put them after that reply, in its row of the log, so they sit on the replier's side. On the
 * user's side, they would read as messages already sent. Docked above the message box, they
 * would stay while the conversation moved past them, and take up its space. Leave them out while a
 * reply is on its way, and offer them again once it has arrived. Before anything is said, they can
 * sit in the empty log.
 */
export function MessageSuggestions({
  "aria-label": ownLabel,
  className = "",
  ...props
}: MessageSuggestionsProps) {
  const words = useLabels("messageActions", defaultMessageActionsLabels);
  const label = ownLabel ?? words.suggestions;
  return (
    <ul
      {...props}
      aria-label={label}
      className={`x-govuk-ui-message-suggestions ${className}`.trim()}
    />
  );
}

export type MessageSuggestionProps = Omit<ButtonProps, "variant" | "size">;

/**
 * One suggestion, as an outline Button with the usual corners, which sends its words when pressed.
 * A long suggestion wraps instead of being cut short.
 */
export function MessageSuggestion({ className = "", ...props }: MessageSuggestionProps) {
  return (
    <li className="x-govuk-ui-message-suggestion">
      <Button
        {...props}
        variant="outline"
        size="small"
        className={`x-govuk-ui-message-suggestion-button ${className}`.trim()}
      />
    </li>
  );
}
