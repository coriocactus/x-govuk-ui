import { expect, test } from "../fixtures";

test("a page's skip link comes first and goes to the main content, which lines up with the logo", async ({
  page,
  frame,
  open,
  browserName,
}) => {
  await open("page");
  await page.locator(".preview-stage").focus();
  // Safari's Tab skips links unless "Press Tab to highlight each item" is on. Option-Tab does not.
  await page.keyboard.press(browserName === "webkit" ? "Alt+Tab" : "Tab");
  const skip = frame.getByRole("link", { name: "Skip to main content" });
  await expect(skip).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(frame.getByRole("main")).toBeFocused();
  // The content lines up with the header's logo, and the footer closes the page. In the workbench,
  // the page sits inside the workbench's own main, so its footer is not the page's contentinfo.
  const logo = await frame.getByRole("link", { name: "GOV.UK" }).boundingBox();
  const heading = await frame.getByRole("heading", { level: 1 }).boundingBox();
  expect(Math.abs((logo?.x ?? 0) - (heading?.x ?? 1))).toBeLessThan(1);
  await expect(frame.locator("footer")).toContainText("© Crown copyright");
});

test("the cookie banner confirms and hides", async ({ frame, open }) => {
  await open("cookie-banner");
  // The example offers the banner again only once users have chosen.
  await expect(frame.getByRole("button", { name: "Show the banner again" })).toHaveCount(0);
  await frame.getByRole("button", { name: "Reject analytics cookies" }).click();
  const confirmation = frame.getByRole("alert");
  await expect(confirmation).toContainText("You've rejected analytics cookies.");
  await expect(confirmation).toBeFocused();
  await frame.getByRole("button", { name: "Hide cookie message" }).click();
  await expect(frame.getByRole("region", { name: "Cookies on Apply for a licence" })).toHaveCount(
    0,
  );
});

test("feedback folds into its form and into thanks, Cancel brings the question back, and on a phone the report button goes beneath", async ({
  page,
  frame,
  open,
}) => {
  await open("feedback");
  // The band clips the form from the frame the form comes, and the field that takes focus scrolls
  // nothing. Either fault shows for a frame or two, so each frame is counted. A frame spills when
  // the content is taller than a band that does not clip. The frames in which the question is
  // still leaving, and those in which the form is still fading in, are counted too. The example
  // makes a new band each time it asks again, so each frame looks for the band.
  const band = frame.locator(".x-govuk-ui-feedback > .x-govuk-ui-auto-height");
  await page.evaluate(() => {
    const frames = { spilled: 0, scrolled: 0, leaving: 0, fading: 0 };
    Object.assign(window, { bandFrames: frames });
    const watch = () => {
      const box = document.querySelector<HTMLElement>(
        ".x-govuk-ui-feedback > .x-govuk-ui-auto-height",
      );
      const content = box?.firstElementChild as HTMLElement | null;
      if (box && content) {
        if (
          content.offsetHeight > box.offsetHeight &&
          getComputedStyle(box).overflowY === "visible"
        ) {
          frames.spilled++;
        }
        if (box.scrollTop > 0 || (box.parentElement?.scrollTop ?? 0) > 0) {
          frames.scrolled++;
        }
        if (content.querySelector("[data-leaving]")) {
          frames.leaving++;
        }
        const stage = content.querySelector(":scope > :not([data-leaving])");
        if (stage && getComputedStyle(stage).opacity !== "1") {
          frames.fading++;
        }
      }
      requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
  });
  const bandFrames = () =>
    page.evaluate(() => (window as unknown as { bandFrames: Record<string, number> }).bandFrames);
  // Once answered, the question gives way to the form, and Cancel brings it back.
  const notUseful = frame.getByRole("button", { name: "No this page is not useful" });
  await notUseful.click();
  await expect(frame.getByRole("textbox", { name: "What were you doing?" })).toBeFocused();
  await expect(frame.getByText("Is this page useful?")).toHaveCount(0);
  // The counts are read once the band is as tall as the form.
  await expect
    .poll(() =>
      band.evaluate(
        (box: HTMLElement) =>
          box.offsetHeight === (box.firstElementChild as HTMLElement).offsetHeight,
      ),
    )
    .toBe(true);
  const frames = await bandFrames();
  expect(frames).toMatchObject({ spilled: 0, scrolled: 0 });
  // The form took focus at once, above. It fades in as the question fades out over it.
  expect(frames.leaving).toBeGreaterThan(0);
  expect(frames.fading).toBeGreaterThan(0);
  await frame.getByRole("button", { name: "Cancel" }).click();
  await expect(notUseful).toBeFocused();
  await notUseful.click();
  await expect(frame.getByRole("textbox", { name: "What were you doing?" })).toBeFocused();
  // The form keeps to a readable measure, as GOV.UK's does, however wide its band.
  expect(
    (await frame.getByRole("textbox", { name: "What were you doing?" }).boundingBox())!.width,
  ).toBeLessThanOrEqual(640);
  await frame.getByRole("textbox", { name: "What went wrong?" }).fill("The fee was missing");
  await frame.getByRole("button", { name: "Send" }).click();
  await expect(frame.getByText("Thank you for your feedback")).toBeFocused();
  await frame.getByRole("button", { name: "Ask again" }).click();
  await expect(frame.getByRole("button", { name: "Yes this page is useful" })).toBeVisible();
  // On a wide page the thanks are as tall as the question, so the band keeps its height. The
  // thanks start below their place as they fade in, and they take focus. The band must not scroll
  // to them. It would show them above their place, and drop them back as the fade ends.
  await page.setViewportSize({ width: 1600, height: 800 });
  await frame.getByRole("button", { name: "Yes this page is useful" }).click();
  await expect(frame.getByText("Thank you for your feedback")).toBeFocused();
  await expect
    .poll(() => band.evaluate((box) => box.getAnimations({ subtree: true }).length))
    .toBe(0);
  expect(await bandFrames()).toMatchObject({ spilled: 0, scrolled: 0 });
  await frame.getByRole("button", { name: "Ask again" }).click();
  // On a phone, as GOV.UK's does, Yes and No sit on one row, with the report button across the band
  // beneath them.
  await page.setViewportSize({ width: 375, height: 800 });
  const yes = frame.getByRole("button", { name: "Yes this page is useful" });
  const no = frame.getByRole("button", { name: "No this page is not useful" });
  const report = frame.getByRole("button", { name: "Report a problem with this page" });
  await expect
    .poll(async () => {
      const [a, b, r, band] = await Promise.all([
        yes.boundingBox(),
        no.boundingBox(),
        report.boundingBox(),
        frame.locator(".x-govuk-ui-feedback-row").boundingBox(),
      ]);
      return Math.abs(a!.y - b!.y) < 1 && r!.y > a!.y + a!.height && r!.width > band!.width - 40;
    })
    .toBe(true);
  // Its form's buttons take the form's width, one above the other, as GOV.UK's do.
  await no.click();
  const field = frame.getByRole("textbox", { name: "What were you doing?" });
  await expect(field).toBeFocused();
  const across = (await field.boundingBox())!.width;
  for (const name of ["Send", "Cancel"]) {
    expect((await frame.getByRole("button", { name }).boundingBox())!.width).toBeCloseTo(across, 0);
  }
});
