import type { HTMLAttributes, MouseEvent, ReactNode, Ref } from "react";
import { Anchor, type AnchorProps } from "./anchor";

/** @internal It renders a button or a link, so it takes the attributes they share. */
export type LinkActionProps = Omit<HTMLAttributes<HTMLElement>, "onClick"> & {
  /** The link or the button. */
  ref?: Ref<HTMLElement>;
  /** Makes the action a link. */
  href?: string;
  /** Runs on a press. */
  onClick?: (event: MouseEvent<HTMLElement>) => void;
  /** Follows the words, after a space, for screen readers alone. */
  hiddenText?: ReactNode;
  /** Makes the action a router's link. */
  render?: AnchorProps["render"];
};

/**
 * GOV.UK's link-style action, such as a row's Change. It is a link with `href` or `render`, and a
 * button without. Each component that draws one gives it the component's own class, so the
 * component's stylesheet styles it.
 * @internal
 */
export function LinkAction({
  href,
  onClick,
  children,
  hiddenText,
  render,
  className,
  ref,
  ...props
}: LinkActionProps) {
  const content = (
    <>
      {children}
      {hiddenText && <span className="x-govuk-ui-visually-hidden"> {hiddenText}</span>}
    </>
  );
  if (href === undefined && !render) {
    return (
      <button
        {...props}
        ref={ref as Ref<HTMLButtonElement>}
        type="button"
        className={className}
        onClick={onClick}
      >
        {content}
      </button>
    );
  }
  return (
    <Anchor
      {...props}
      ref={ref as Ref<HTMLAnchorElement>}
      render={render}
      href={href}
      onClick={onClick}
      className={className}
    >
      {content}
    </Anchor>
  );
}
