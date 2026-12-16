import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../fixtures";

/** Lets time pass with the pointer held, so a drag is slow enough not to count as a flick. */
const hold = (page: Page, milliseconds: number) =>
  page.evaluate((time) => new Promise((done) => setTimeout(done, time)), milliseconds);

/** A banner's opacity, how far across it is, and whether its container clips it below. */
type ExitFrame = { opacity: number; across: number; cut: boolean };

/**
 * Notes an `ExitFrame` at each frame until the banner leaves the page, for `exitFrames`. It also
 * notes the opacity that the banner's fade to nothing starts from, as the fade starts.
 */
const watchExit = (banner: Locator) =>
  banner.evaluate((element) => {
    const frames: ExitFrame[] = [];
    (window as unknown as { exit: typeof frames }).exit = frames;
    element.addEventListener("transitionrun", (event) => {
      const fade = (
        element
          .getAnimations()
          .find((each) => each instanceof CSSTransition && each.transitionProperty === "opacity")
          ?.effect as KeyframeEffect | undefined
      )?.getKeyframes();
      if ((event as TransitionEvent).propertyName === "opacity" && fade?.at(-1)?.opacity === "0") {
        (window as unknown as { fadeFrom: number }).fadeFrom = Number(fade[0]?.opacity);
      }
    });
    const watch = () => {
      if (!element.isConnected) {
        return;
      }
      const look = getComputedStyle(element);
      frames.push({
        opacity: Number(look.opacity),
        across: look.transform === "none" ? 0 : new DOMMatrixReadOnly(look.transform).e,
        cut: getComputedStyle(element.parentElement!).overflowY !== "visible",
      });
      requestAnimationFrame(watch);
    };
    watch();
  });
const exitFrames = (page: Page) =>
  page.evaluate(() => (window as unknown as { exit: ExitFrame[] }).exit);
const fadeFrom = (page: Page) =>
  page.evaluate(() => (window as unknown as { fadeFrom?: number }).fadeFrom);

/** Presses a mouse at a point of a part, and moves it across by steps, held a moment at each. */
async function dragAcross(page: Page, from: Locator, across: number[]) {
  const box = (await from.boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + 10, y);
  await page.mouse.down();
  for (const step of across) {
    await page.mouse.move(box.x + 10 + step, y);
    await hold(page, 40);
  }
}

test("a success banner is an alert, and takes focus as it arrives only with autoFocus", async ({
  page,
  frame,
  open,
  playground,
}) => {
  await open("notification-banner");
  // autoFocus is for a success banner alone, so the playground offers it only for that type.
  await expect(playground.switch("autoFocus")).toBeDisabled();
  await playground.set("type", "Success");
  await expect(playground.switch("autoFocus")).toBeEnabled();
  // A success banner is an alert. Changing the type in the playground leaves focus where it was.
  const success = frame.getByRole("alert");
  const save = frame.getByRole("button", { name: "Save changes" });
  await expect(success).toContainText("Your contact details have been updated");
  await expect(success).not.toBeFocused();
  // Each save brings a new banner, as the page the service sends back would. Without autoFocus,
  // focus stays on the button.
  const first = await success.elementHandle();
  await save.focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => first!.evaluate((banner) => banner.isConnected)).toBe(false);
  await expect(success).toBeVisible();
  await expect(save).toBeFocused();
  // With autoFocus, the banner takes focus as it arrives, with GOV.UK's yellow ring.
  await playground.set("autoFocus", true);
  await expect(success).toBeFocused();
  await save.focus();
  await page.keyboard.press("Enter");
  await expect(success).toBeFocused();
  await expect(success).toHaveCSS("outline-style", "solid");
  await expect(success).toHaveCSS("outline-width", "3px");
});

test("a dismissible banner goes by its ×, the space it leaves closes up smoothly, and focus stays in place", async ({
  page,
  frame,
  open,
  playground,
}) => {
  await open("notification-banner");
  const banner = frame.getByRole("region", { name: "Important" });
  const close = frame.getByRole("button", { name: "Dismiss notification" });
  const after = frame.getByText("The page carries on beneath the banner.");
  const again = frame.getByRole("button", { name: "Show the banner again" });
  // By default, the banner has no × and no container, and takes no focus.
  await expect(banner).toBeVisible();
  await expect(banner).not.toHaveAttribute("tabindex");
  await expect(close).toHaveCount(0);
  await expect(frame.locator(".x-govuk-ui-notification-banner-container")).toHaveCount(0);
  await playground.set("dismissible", true);
  await expect(close).toBeVisible();
  // The × plays the close sound.
  await page.getByRole("button", { name: "Mute sounds" }).click();
  const voices = () => page.evaluate(() => (window as unknown as { voices: number }).voices);
  const before = await voices();
  // Each frame, until the banner has gone, notes where the paragraph after it is.
  const place = (await banner.boundingBox())!.y;
  const watching = after.evaluate(
    (paragraph) =>
      new Promise<{ top: number; banner: boolean }[]>((done) => {
        const frames: { top: number; banner: boolean }[] = [];
        const watch = () => {
          const banner = document.querySelector(".preview-frame .x-govuk-ui-notification-banner");
          frames.push({ top: paragraph.getBoundingClientRect().top, banner: banner !== null });
          if (frames.length > 3 && frames.slice(-3).every((each) => !each.banner)) {
            done(frames);
          } else {
            requestAnimationFrame(watch);
          }
        };
        requestAnimationFrame(watch);
      }),
  );
  // Enter on the × dismisses the banner, and the paragraph that takes its place takes focus.
  await close.focus();
  await page.keyboard.press("Enter");
  await expect(after).toBeFocused();
  await expect(after).toHaveAttribute("tabindex", "-1");
  await expect.poll(voices).toBeGreaterThan(before);
  const frames = await watching;
  await expect(banner).toHaveCount(0);
  // The paragraph rises into the banner's place, the gap before it too, with no jump as the
  // banner leaves the page.
  const gone = frames.findIndex((each) => !each.banner);
  expect(frames[gone]!.top).toBeCloseTo(frames[gone - 1]!.top, 0);
  expect(frames.at(-1)!.top).toBeCloseTo(place, 0);
  expect(frames.some((each) => each.top > place + 1 && each.top < frames[0]!.top - 1)).toBe(true);
  // The paragraph is no Tab stop once focus leaves it.
  await again.focus();
  await expect(after).not.toHaveAttribute("tabindex");
  // The example keeps `open`, so it heard the banner close, and can open it again. The button
  // pressed leaves the page, so the banner that comes back takes focus in its place.
  await again.click();
  await expect(banner).toBeFocused();
  await expect(again).toHaveCount(0);
  // A press on the × dismisses it too. With reduced motion, it has gone by the next frame.
  await page.emulateMedia({ reducedMotion: "reduce" });
  const left = await close.evaluate(async (button: HTMLElement) => {
    button.click();
    await new Promise(requestAnimationFrame);
    return document.querySelector(".preview-frame .x-govuk-ui-notification-banner-container");
  });
  expect(left).toBeNull();
  // Brought back by the keyboard, the banner takes focus with GOV.UK's yellow ring.
  await again.focus();
  await page.keyboard.press("Enter");
  await expect(banner).toBeFocused();
  await expect(banner).toHaveCSS("outline-style", "solid");
  await expect(banner).toHaveCSS("outline-width", "3px");
});

test("a dismissible banner follows a drag across, eases back from a short one, and goes past the threshold", async ({
  page,
  frame,
  open,
  playground,
}) => {
  await open("notification-banner");
  await playground.set("dismissible", true);
  // The sounds are on before the banner takes focus, so pressing the toolbar takes none from it.
  await page.getByRole("button", { name: "Mute sounds" }).click();
  const voices = () => page.evaluate(() => (window as unknown as { voices: number }).voices);
  const banner = frame.locator(".x-govuk-ui-notification-banner");
  const container = frame.locator(".x-govuk-ui-notification-banner-container");
  const bar = frame.locator(".x-govuk-ui-notification-banner-title");
  const message = frame.locator(".x-govuk-ui-notification-banner-heading");
  const save = frame.getByRole("button", { name: "Save changes" });
  const again = frame.getByRole("button", { name: "Show the banner again" });
  const offset = () => banner.evaluate((element) => element.style.transform);
  const across = () =>
    banner.evaluate((element) => new DOMMatrixReadOnly(getComputedStyle(element).transform).e);
  // A mouse drags it by its bar. It follows across, gives only a little up and down, and lifts
  // with a shadow, as a dragged toast does. This close to where it was, it is still solid.
  await expect(container).toBeVisible();
  await expect(banner).toHaveCSS("box-shadow", "none");
  const box = (await bar.boundingBox())!;
  await page.mouse.move(box.x + 10, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x + 30, box.y + 26);
  await expect(container).toHaveAttribute("data-dragging", "");
  expect(await offset()).toBe("translate(20px, 4px)");
  await expect(banner).toHaveCSS("opacity", "1");
  await expect(banner).not.toHaveCSS("box-shadow", "none");
  // It stays solid until letting go would dismiss it. Past that, it fades a little, more as it
  // goes further, and never below 0.4 while it is held.
  const held = () => banner.evaluate((element) => Number(element.style.opacity));
  await page.mouse.move(box.x + 50, box.y + 10);
  await expect.poll(across).toBe(40);
  expect(await held()).toBe(1);
  await page.mouse.move(box.x + 130, box.y + 10);
  await expect.poll(across).toBe(120);
  const at120 = await held();
  expect(at120).toBeLessThan(1);
  await page.mouse.move(box.x + 310, box.y + 10);
  await expect.poll(across).toBe(300);
  const at300 = await held();
  expect(at300).toBeLessThan(at120);
  await page.mouse.move(box.x + 710, box.y + 10);
  await expect.poll(across).toBe(700);
  expect(await held()).toBeCloseTo(0.4, 5);
  expect(at300).toBeGreaterThan(0.4);
  // Brought back short of the threshold and let go slowly, it eases back, solid and flat again.
  await page.mouse.move(box.x + 30, box.y + 10);
  await hold(page, 120);
  await page.mouse.up();
  await expect(container).not.toHaveAttribute("data-dragging");
  await expect(banner).toHaveCSS("transform", "none");
  await expect(banner).toHaveCSS("opacity", "1");
  await expect(banner).toHaveCSS("box-shadow", "none");
  await expect(container).not.toHaveAttribute("data-closing");
  // A mouse in the message selects its words, and moves nothing. A drag by the bar keeps them.
  const words = (await message.boundingBox())!;
  await page.mouse.move(words.x + 2, words.y + words.height / 2);
  await page.mouse.down();
  await page.mouse.move(words.x + 160, words.y + words.height / 2, { steps: 8 });
  expect(await offset()).toBe("");
  await page.mouse.up();
  const selected = await page.evaluate(() => getSelection()?.toString());
  expect(selected).toMatch(/^You have/u);
  await dragAcross(page, bar, [5, 10, 15]);
  await page.mouse.up();
  await expect(banner).toHaveCSS("transform", "none");
  expect(await page.evaluate(() => getSelection()?.toString())).toBe(selected);
  // A drag never starts on a control, such as the ×.
  await dragAcross(page, frame.getByRole("button", { name: "Dismiss notification" }), [-60]);
  expect(await offset()).toBe("");
  await page.mouse.up();
  await expect(container).not.toHaveAttribute("data-closing");
  // A success banner has focus as it appears. Dragged past the threshold and let go, it carries
  // on a short way as it fades out, plays the close sound, and gives focus to the button that
  // takes its place.
  await playground.set("type", "Success");
  await playground.set("autoFocus", true);
  const success = frame.getByRole("alert");
  await expect(success).toBeFocused();
  // A success banner arrives from a little above, so the drag waits for it to arrive.
  await expect.poll(() => banner.evaluate((element) => element.getAnimations().length)).toBe(0);
  const button = await save.elementHandle();
  const before = await voices();
  await dragAcross(page, bar, [-30, -60, -90]);
  // The browser hands each move to the page with the next frame, which is late on a busy machine.
  await expect.poll(across).toBe(-90);
  const release = await held();
  expect(release).toBeLessThan(1);
  await watchExit(banner);
  await page.mouse.up();
  await expect(container).toHaveAttribute("data-closing");
  // It carries on 80px past where it was let go, and fades out from the opacity it had then.
  expect(await offset()).toBe("translateX(-170px)");
  await expect.poll(() => fadeFrom(page)).toBeCloseTo(release, 2);
  // The button now offers the banner again. It is the same element, with new words, so it keeps
  // focus. A button put in its place would take focus with it as it left the page.
  await expect(again).toBeFocused();
  expect(await button!.evaluate((element) => element === document.activeElement)).toBe(true);
  await expect.poll(voices).toBeGreaterThan(before);
  await expect(banner).toHaveCount(0);
  const thrown = await exitFrames(page);
  expect(thrown[0]).toEqual({ opacity: expect.closeTo(release, 2), across: -90, cut: false });
  // It only fades, and its container clips below it only once it has faded, so its shadow fades
  // with it, uncut. A browser can fix when a transition started a frame late, which moves it back
  // by a hair, so the opacity may rise by less than any eye can see.
  for (const [index, each] of thrown.entries()) {
    expect(each.opacity).toBeLessThanOrEqual((thrown[index - 1]?.opacity ?? 1) + 0.005);
    if (each.cut) {
      expect(each.opacity).toBeLessThan(0.02);
    }
  }
  expect(thrown.at(-1)!.opacity).toBeLessThan(thrown[0]!.opacity);
  // Shown again, a new banner takes focus, and the button reads Save changes again. A quick
  // flick, shorter than the threshold, dismisses it, and it carries on the same short way. A flick
  // takes a few milliseconds, which Playwright's mouse cannot keep to on a busy machine, so the
  // mouse's pointer events are sent to the bar at once here.
  await again.click();
  await expect(success).toBeFocused();
  await expect(save).toBeVisible();
  await bar.evaluate((title) => {
    const { left, top } = title.getBoundingClientRect();
    for (const [type, x] of [
      ["pointerdown", 10],
      ["pointermove", 40],
      ["pointerup", 40],
    ] as const) {
      title.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          pointerType: "mouse",
          isPrimary: true,
          clientX: left + x,
          clientY: top + 10,
        }),
      );
    }
  });
  await expect(container).toHaveAttribute("data-closing");
  expect(await offset()).toBe("translateX(110px)");
  await expect(banner).toHaveCount(0);
  // A finger drags it by anywhere but a control, the message too. Playwright moves no finger in
  // Firefox or WebKit, so the touch's pointer events are sent to the message here.
  await again.click();
  await expect(success).toBeFocused();
  await frame
    .locator(".x-govuk-ui-notification-banner-content p")
    .last()
    .evaluate(
      async (target) =>
        new Promise<void>((done) => {
          const { left, top } = target.getBoundingClientRect();
          const send = (type: string, x: number) =>
            target.dispatchEvent(
              new PointerEvent(type, {
                bubbles: true,
                cancelable: true,
                pointerId: 7,
                pointerType: "touch",
                isPrimary: true,
                clientX: left + x,
                clientY: top + 5,
              }),
            );
          send("pointerdown", 10);
          let step = 0;
          const next = () => {
            step += 1;
            send("pointermove", 10 + step * 15);
            if (step < 6) {
              setTimeout(next, 30);
            } else {
              send("pointerup", 10 + step * 15);
              done();
            }
          };
          setTimeout(next, 30);
        }),
    );
  await expect(container).toHaveAttribute("data-closing");
  await expect(banner).toHaveCount(0);
});

test("a dragged banner's shadow is never cut, nothing beside it moves, and the page never widens", async ({
  page,
  frame,
  open,
  playground,
}) => {
  await open("notification-banner");
  await playground.set("dismissible", true);
  const banner = frame.locator(".x-govuk-ui-notification-banner");
  const container = frame.locator(".x-govuk-ui-notification-banner-container");
  const bar = frame.locator(".x-govuk-ui-notification-banner-title");
  const after = frame.getByText("The page carries on beneath the banner.");
  const place = (part: Locator) =>
    part.evaluate((element) => element.getBoundingClientRect().toJSON() as DOMRect);
  // How far the lifted banner's shadow reaches across, which is its blur.
  const reach = await page.evaluate(() =>
    Number.parseFloat(
      getComputedStyle(document.documentElement)
        .getPropertyValue("--x-govuk-ui-shadow-popup")
        .trim()
        .split(/\s+/u)[2]!,
    ),
  );
  expect(reach).toBeGreaterThan(0);
  const beneath = await place(after);
  // Dragged, the container clips the banner only past the reach of its shadow, and nothing
  // beneath it moves.
  await dragAcross(page, bar, [10, 20]);
  await expect(container).toHaveAttribute("data-dragging", "");
  const [clip, moved] = [await place(container), await place(banner)];
  expect(clip.left).toBeLessThanOrEqual(moved.left - reach);
  expect(clip.right).toBeGreaterThanOrEqual(moved.right + reach);
  expect(await place(after)).toEqual(beneath);
  // Let go slowly and settled back, the container is as it was at rest, and still nothing beneath
  // it has moved.
  await hold(page, 120);
  await page.mouse.up();
  await expect(banner).toHaveCSS("transform", "none");
  await expect(container).not.toHaveAttribute("style");
  expect(await place(after)).toEqual(beneath);
  // On a phone, the window's edge clips it, and the page never scrolls sideways, while it is
  // dragged or as it goes.
  await page.setViewportSize({ width: 320, height: 800 });
  await expect(banner).toBeVisible();
  await page.evaluate(() => {
    const page = document.documentElement;
    const widest = { across: 0 };
    (window as unknown as { widest: typeof widest }).widest = widest;
    const watch = () => {
      widest.across = Math.max(widest.across, page.scrollWidth - page.clientWidth);
      if (document.querySelector(".x-govuk-ui-notification-banner")) {
        requestAnimationFrame(watch);
      }
    };
    watch();
  });
  await dragAcross(page, bar, [50, 100, 200]);
  await page.mouse.up();
  await expect(banner).toHaveCount(0);
  expect(
    await page.evaluate(() => (window as unknown as { widest: { across: number } }).widest),
  ).toEqual({
    across: 0,
  });
});

test("a toast that times out shows its line, which stops while the stack is held", async ({
  page,
  frame,
  open,
}) => {
  await open("toast");
  await frame.getByRole("button", { name: "Message" }).first().click();
  const toastLine = page.locator(".x-govuk-ui-toast .x-govuk-ui-countdown").first();
  await expect(toastLine).toBeVisible();
  await page.locator(".x-govuk-ui-toast").first().hover();
  await expect
    .poll(() => toastLine.evaluate((element) => element.getAnimations()[0]?.playState))
    .toBe("paused");
});

test("progress completes in green", async ({ frame, open }) => {
  await open("progress");
  await frame.getByRole("button", { name: "Upload" }).click();
  const bar = frame.getByRole("progressbar", { name: "Uploading floor-plan.pdf" });
  await expect(bar).toHaveAttribute("aria-valuenow", "100", { timeout: 10_000 });
  await expect(frame.locator(".x-govuk-ui-progress")).toHaveAttribute("data-success", "true");
});

test("rich text shows a document from its HTML, or from its Markdown", async ({
  frame,
  open,
  playground,
}) => {
  await open("rich-text");
  const heading = frame.getByRole("heading", { name: "Who can apply" });
  await expect(heading).toBeVisible();
  // The playground lets only the source the example gives be changed.
  await expect(playground.text("markdown")).toBeDisabled();
  await playground.set("format", "Markdown");
  await expect(playground.text("html")).toBeDisabled();
  // The Markdown makes the same document.
  await expect(heading).toBeVisible();
  await expect(frame.getByRole("listitem")).toHaveText([
    "salmon and sea trout, or",
    "trout, coarse fish and eels",
  ]);
  await expect(frame.getByRole("link", { name: "byelaws for your region" })).toHaveAttribute(
    "href",
    "https://www.gov.uk/",
  );
  await playground.text("markdown").fill("## Before you fish\n\nCheck the **byelaws**.");
  await expect(frame.getByRole("heading", { name: "Before you fish" })).toBeVisible();
  await expect(frame.locator("strong")).toHaveText("byelaws");
});
