"use client";

import { OTPInput, REGEXP_ONLY_DIGITS } from "input-otp";
import { AnimatePresence, motion } from "motion/react";
import {
  type ComponentPropsWithRef,
  type CSSProperties,
  Fragment,
  type ReactNode,
  useId,
} from "react";
import {
  ErrorMessage,
  Field,
  Hint,
  Label,
  present,
  useControlProps,
  useFormDefault,
} from "./field";
import { duration, easeOut, springs, useMotionTiming } from "./motion";

/**
 * InputOTP's props. It takes no `style`, because input-otp sets the style of its
 * input and of the row of slots itself, so a style given here would never show. Style the row
 * through `containerClassName`.
 */
export type InputOTPProps = Omit<
  ComponentPropsWithRef<typeof OTPInput>,
  "render" | "children" | "maxLength" | "placeholder" | "style"
> & {
  label: ReactNode;
  hint?: ReactNode;
  /** Hides the label visually. Screen readers still announce it. */
  hideLabel?: boolean;
  /**
   * `small` suits a question among others. `large` suits a question that is the page's only one.
   */
  labelSize?: "small" | "medium" | "large";
  /** Puts the label in the page's `h1`, for a page that asks one question. */
  pageHeading?: boolean;
  errorMessage?: ReactNode;
  maxLength?: number;
  /** Characters shown faintly in empty slots, one per slot. */
  placeholder?: string;
  /** The service is checking the code. A wave passes along the digits, and they cannot change. */
  verifying?: boolean;
  /** The code was accepted. The digits hop in turn and settle with a green edge. */
  success?: boolean;
};

/**
 * GOV.UK's field for a one-time code, such as one sent by text. It is a row of slots, one for each
 * digit, grouped as codes are printed. One ring marks where the next digit goes, and glides between
 * the slots. Each digit plays a key sound, and a pasted code fills the slots. While the service
 * checks the code, a wave passes along the digits. Once the code is accepted, they hop in turn and
 * settle green. It is built on input-otp, so screen readers and password managers see one field.
 *
 * It is a bound Field with a Label, a Hint, an ErrorMessage and an InputOTPControl. Compose those
 * parts yourself to put something between them.
 */
export function InputOTP({
  label,
  hint,
  hideLabel = false,
  labelSize = "small",
  pageHeading = false,
  errorMessage,
  id,
  "aria-describedby": describedBy,
  ...props
}: InputOTPProps) {
  const generated = useId();
  return (
    <Field
      controlId={id ?? `field-${generated}`}
      name={props.name}
      hasHint={present(hint)}
      errorMessage={errorMessage}
      describedBy={describedBy}
    >
      <Label visuallyHidden={hideLabel} size={labelSize} pageHeading={pageHeading}>
        {label}
      </Label>
      <Hint>{hint}</Hint>
      <ErrorMessage />
      <InputOTPControl {...props} />
    </Field>
  );
}

export type InputOTPControlProps = Omit<
  InputOTPProps,
  "label" | "hint" | "hideLabel" | "labelSize" | "pageHeading" | "errorMessage"
>;

/**
 * InputOTP's control on its own, the row of slots, for a field composed from Field's parts. In a
 * bound Field, it takes its id, name and descriptions from the field.
 */
export function InputOTPControl(given: InputOTPControlProps) {
  const {
    maxLength = 6,
    placeholder = "",
    verifying = false,
    success = false,
    containerClassName = "",
    readOnly,
    defaultValue: givenDefault,
    ...props
  } = useControlProps(given);
  // A Form can give the code to start with, such as the code in a record being changed.
  const saved = useFormDefault(props.name)?.[0];
  const defaultValue = props.value === undefined ? (saved ?? givenDefault) : undefined;
  const timing = useMotionTiming();
  const generated = useId();
  const controlId = props.id ?? `otp-${generated}`;
  const invalid = props["aria-invalid"] === true || props["aria-invalid"] === "true";
  // Split even-length codes into two groups, as they are often printed.
  const groupAt = maxLength >= 4 && maxLength % 2 === 0 ? maxLength / 2 : -1;

  return (
    <OTPInput
      autoComplete="one-time-code"
      inputMode="numeric"
      pattern={REGEXP_ONLY_DIGITS}
      pasteTransformer={(value) => value.replace(/[\s-]/gu, "")}
      {...props}
      defaultValue={defaultValue}
      id={controlId}
      // The digits cannot change while the code is checked or once it is accepted.
      readOnly={readOnly || verifying || success}
      maxLength={maxLength}
      // SoundScope plays a key's sound as each digit is typed.
      data-sound-typing=""
      containerClassName={`x-govuk-ui-input-otp ${containerClassName}`.trim()}
      aria-busy={verifying || undefined}
      render={({ slots, isFocused }) => {
        const complete = slots.every((slot) => slot.char !== null);
        const active = slots.filter((slot) => slot.isActive).length;
        // One ring marks the caret and glides between slots. Once every slot is filled, the caret
        // rests after the last digit, so the ring shows again only when the user selects
        // digits.
        const caret = isFocused && active === 1 && !complete && !verifying && !success;
        return (
          <div
            className="x-govuk-ui-input-otp-slots"
            aria-hidden="true"
            dir="ltr"
            data-invalid={invalid || undefined}
            data-verifying={verifying || undefined}
            data-success={success || undefined}
            data-disabled={props.disabled || undefined}
            data-readonly={readOnly || undefined}
          >
            {slots.map((slot, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: Each OTP slot is identified by its fixed digit position.
              <Fragment key={index}>
                {index === groupAt && <span className="x-govuk-ui-input-otp-separator" />}
                <span
                  className="x-govuk-ui-input-otp-slot"
                  data-selected={(active > 1 && slot.isActive) || undefined}
                  data-filled={slot.char !== null || undefined}
                  style={{ "--x-govuk-ui-input-otp-index": index } as CSSProperties}
                >
                  {caret && slot.isActive && (
                    <motion.span
                      layoutId={`${controlId}-ring`}
                      className="x-govuk-ui-input-otp-ring"
                      transition={timing.spring(springs.hop)}
                    />
                  )}
                  <AnimatePresence initial={false}>
                    {slot.char === null ? (
                      placeholder[index] && (
                        <motion.span
                          key="placeholder"
                          className="x-govuk-ui-input-otp-placeholder"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          transition={timing.ease(duration.fast)}
                        >
                          {placeholder[index]}
                        </motion.span>
                      )
                    ) : (
                      <motion.span
                        key={`char-${slot.char}`}
                        className="x-govuk-ui-input-otp-char"
                        initial={{ opacity: 0, y: 10, scale: 0.8, filter: "blur(3px)" }}
                        animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
                        // Cleared together, the digits leave from the last back to the first,
                        // following the caret back to the start.
                        exit={{
                          opacity: 0,
                          y: -8,
                          scale: 0.9,
                          filter: "blur(2px)",
                          transition: timing.reduced
                            ? { duration: 0 }
                            : {
                                duration: duration.fast,
                                ease: easeOut,
                                delay: (maxLength - index) * 0.025,
                              },
                        }}
                        transition={timing.ease(duration.medium)}
                      >
                        {slot.char}
                      </motion.span>
                    )}
                  </AnimatePresence>
                </span>
              </Fragment>
            ))}
          </div>
        );
      }}
    />
  );
}
