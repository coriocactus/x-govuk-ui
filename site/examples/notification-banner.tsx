import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Button, NotificationBanner, NotificationBannerHeading, Stack } from "x-govuk-ui";

/** What each type of banner says. */
const messages = {
  important: (
    <>
      <NotificationBannerHeading>
        You have 7 days left to send your application.
      </NotificationBannerHeading>
      <a href="#application">View application</a>
    </>
  ),
  success: (
    <>
      <NotificationBannerHeading>Your contact details have been updated</NotificationBannerHeading>
      <p>We’ll use your new email address from now on.</p>
    </>
  ),
};

type Props = { type: keyof typeof messages; autoFocus?: boolean; dismissible?: boolean };

export default function NotificationBannerExample({
  type,
  autoFocus = false,
  dismissible = false,
}: Props) {
  // The page keeps whether the banner shows. Each save brings a new banner, as the page that the
  // service sends back would, so a success banner with autoFocus takes focus again as it arrives.
  const [open, setOpen] = useState(true);
  const [saves, setSaves] = useState(0);
  const show = () => {
    setOpen(true);
    setSaves((count) => count + 1);
  };
  // Under Important, the button that brings the banner back leaves the page, so focus moves to
  // the banner that comes back in its place. Only then can the banner take focus.
  const returned = useRef<HTMLDivElement>(null);
  const banner = (
    <NotificationBanner
      key={saves}
      ref={returned}
      tabIndex={saves > 0 ? -1 : undefined}
      type={type}
      autoFocus={autoFocus}
      dismissible={dismissible}
      open={open}
      onOpenChange={setOpen}
    >
      {messages[type]}
    </NotificationBanner>
  );
  if (type === "success") {
    // Once users dismiss the banner, the same button offers it again. It is one element, so it
    // keeps the focus that the banner gave it as it went.
    return (
      <Stack>
        {banner}
        <Button onClick={show}>{open ? "Save changes" : "Show the banner again"}</Button>
      </Stack>
    );
  }
  if (!dismissible) {
    return banner;
  }
  return (
    <Stack>
      {banner}
      <p>The page carries on beneath the banner.</p>
      {!open && (
        <Button
          variant="outline"
          size="small"
          onClick={() => {
            flushSync(show);
            returned.current?.focus();
          }}
        >
          Show the banner again
        </Button>
      )}
    </Stack>
  );
}
