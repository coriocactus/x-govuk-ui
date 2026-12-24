import { expect, test } from "../fixtures";

test("carousel buttons move between slides and stop at either end", async ({ frame, open }) => {
  await open("carousel");
  const previous = frame.getByRole("button", { name: "Previous slide" });
  const next = frame.getByRole("button", { name: "Next slide" });
  await expect(previous).toBeDisabled();
  await next.click();
  await expect(frame.getByText("2 of 3")).toBeVisible();
  await next.click();
  await expect(frame.getByText("3 of 3")).toBeVisible();
  await expect(next).toBeDisabled();
});

test("a carousel's buttons count each press, however quickly they come", async ({
  frame,
  open,
}) => {
  await open("carousel");
  const position = frame.locator(".x-govuk-ui-carousel-position");
  const press = (name: string) =>
    frame.getByRole("button", { name }).evaluate(
      (button: HTMLButtonElement) =>
        new Promise<void>((done) => {
          button.click();
          requestAnimationFrame(() => done(button.click()));
        }),
    );
  await press("Next slide");
  await expect(position).toHaveText("3 of 3");
  await press("Previous slide");
  await expect(position).toHaveText("1 of 3");
});

test("a logo carousel lists each logo once, shows as many as have room, and pauses", async ({
  page,
  frame,
  open,
}) => {
  await open("logo-carousel");
  await expect(frame.getByRole("listitem").filter({ hasText: "Wales Office" })).toHaveCount(1);
  // A name without a logo is GOV.UK's organisation logo, in the regular weight, kept small enough
  // for a logo's place.
  const name = frame.locator(".x-govuk-ui-logo-carousel-name").first();
  await expect(name).toHaveCSS("font-weight", "400");
  await expect(name).toHaveCSS("font-size", "15px");
  // On a phone, fewer logos show, each with space for its name.
  const places = frame.locator(".x-govuk-ui-logo-carousel-place");
  const wide = await places.count();
  const wideView = page.viewportSize()!;
  await page.setViewportSize({ width: 375, height: 800 });
  await expect.poll(() => places.count()).toBeLessThan(wide);
  for (const place of await places.all()) {
    expect((await place.boundingBox())!.width).toBeGreaterThanOrEqual(9 * 16 - 1);
  }
  await page.setViewportSize(wideView);
  await frame.getByRole("button", { name: "Pause the logos" }).click();
  await expect(frame.getByRole("button", { name: "Play the logos" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("a logo carousel stays still while focus is in it, as the pointer comes and goes", async ({
  page,
  frame,
  open,
}) => {
  await page.clock.install();
  await open("logo-carousel");
  const wall = frame.locator(".x-govuk-ui-logo-carousel-wall");
  const pause = frame.getByRole("button", { name: "Pause the logos" });
  await pause.focus();
  const still = await wall.textContent();
  await wall.hover();
  await page.mouse.move(0, 0);
  await page.clock.runFor(10_000);
  expect(await wall.textContent()).toBe(still);
  // It turns again once focus has left too.
  await pause.blur();
  await page.clock.runFor(10_000);
  expect(await wall.textContent()).not.toBe(still);
  // Users who press Play are still on the button, which Chrome and Firefox leave with focus.
  await pause.click();
  const paused = await wall.textContent();
  await page.clock.runFor(10_000);
  expect(await wall.textContent()).toBe(paused);
  await frame.getByRole("button", { name: "Play the logos" }).click();
  await page.clock.runFor(10_000);
  expect(await wall.textContent()).not.toBe(paused);
});

test("an organisation's name is set as GOV.UK's organisation logo sets it, in the regular weight beside a thin bar, or small", async ({
  frame,
  open,
  playground,
}) => {
  await open("organisation-name");
  const name = frame.locator(".x-govuk-ui-organisation-name");
  const crest = () =>
    name.evaluate((element) => {
      const style = getComputedStyle(element, "::before");
      return [style.width, style.height];
    });
  await expect(name).toHaveCSS("font-weight", "400");
  await expect(name).toHaveCSS("font-size", "19px");
  await expect(name).toHaveCSS("border-left-width", "2px");
  await expect(name).toHaveCSS("border-left-color", "rgb(255, 67, 40)");
  expect(await crest()).toEqual(["33px", "27px"]);
  // Small, for a sidebar or a footer, the name and the Royal Arms are smaller.
  await playground.set("size", "Small");
  await expect(name).toHaveCSS("font-size", "15px");
  await expect.poll(crest).toEqual(["26px", "21px"]);
});

test("a QR code redraws for a new address", async ({ frame, open }) => {
  await open("qr-code");
  const code = frame.getByRole("img", { name: "QR code for the fishing licence service" });
  const dots = await code.locator("circle").count();
  await frame
    .getByRole("textbox", { name: "Web address" })
    .fill("https://www.gov.uk/fishing-licences/buy-a-fishing-licence");
  await expect.poll(() => code.locator("circle").count()).not.toBe(dots);
});

test("a lightbox opens, moves between photos with the keys and buttons, and returns focus", async ({
  page,
  frame,
  open,
}) => {
  await open("lightbox");
  await frame.getByRole("button", { name: /^The Elizabeth Tower/u }).click();
  const viewer = page.getByRole("dialog", { name: "Photos of London" });
  await expect(viewer.locator(".x-govuk-ui-lightbox-count")).toHaveText("2 of 20");
  // Focus is on Close as the viewer appears, so the arrow keys work at once.
  await page.keyboard.press("ArrowRight");
  await expect(viewer.locator(".x-govuk-ui-lightbox-count")).toHaveText("3 of 20");
  // The next photo slides in as the previous one slides away.
  await expect(
    viewer.getByRole("img", { name: "The London Eye on the South Bank of the Thames" }),
  ).toBeVisible();
  await expect(viewer.getByRole("img")).toHaveCount(1);
  await viewer.getByRole("button", { name: "Previous photo" }).click();
  await viewer.getByRole("button", { name: "Previous photo" }).click();
  await expect(viewer.locator(".x-govuk-ui-lightbox-count")).toHaveText("1 of 20");
  await page.keyboard.press("Escape");
  await expect(viewer).toBeHidden();
  await expect(frame.getByRole("button", { name: /^Tower Bridge over the Thames/u })).toBeFocused();
  // A press anywhere outside the photo closes the viewer too.
  await frame.getByRole("button", { name: /^Tower Bridge over the Thames/u }).click();
  await expect(viewer).toBeVisible();
  await page.mouse.click(40, 450);
  await expect(viewer).toBeHidden();
  // Moving to a photo whose place is out of sight brings the gallery behind to it, so the photo
  // has somewhere to go back to.
  await frame.getByRole("button", { name: /^Tower Bridge over the Thames/u }).click();
  // Opened again, the viewer has focus, and the arrow keys work.
  await expect(page.locator(".x-govuk-ui-lightbox-viewer:focus-within")).toHaveCount(1);
  await page.keyboard.press("ArrowLeft");
  await expect(viewer.locator(".x-govuk-ui-lightbox-count")).toHaveText("20 of 20");
  await page.keyboard.press("Escape");
  await expect(viewer).toBeHidden();
  const last = frame.getByRole("button", { name: /^Alexandra Palace/u });
  await expect(last).toBeFocused();
  await expect(last).toBeInViewport();
  // Closed while photos are still sliding, the photo showing still lands on its thumbnail. As its
  // way back ends, before the viewer goes, the page says how far the photo is from the thumbnail,
  // and how far out in height. The photo showing is the one with the thumbnail's address. In a
  // short window, each row of photos is a scroll away from the next.
  await page.setViewportSize({ width: 1280, height: 620 });
  await page.evaluate(() => {
    const landing = { apart: -1, taller: -1, faded: false };
    Object.assign(window, { landing });
    let followed: Element | undefined;
    const watch = () => {
      const viewer = document.querySelector(".x-govuk-ui-lightbox-viewer");
      const place = document.querySelector(".x-govuk-ui-lightbox-thumbnail[data-away]");
      const address = place?.querySelector("img")?.getAttribute("src");
      const photo = [...document.querySelectorAll(".x-govuk-ui-lightbox-photo")].find(
        (each) => each.getAttribute("src") === address,
      );
      landing.faded ||= Boolean(viewer?.hasAttribute("data-fading"));
      if (viewer?.hasAttribute("data-closing") && photo && place && followed !== photo) {
        followed = photo;
        // The last of the photo's movements is its way back. One before it can still be running,
        // such as its way out, if the viewer closes at once.
        const flight = photo
          .getAnimations()
          .filter((animation) =>
            (animation.effect as KeyframeEffect).getKeyframes().some((frame) => frame.transform),
          )
          .at(-1);
        void flight?.finished.then(() => {
          const [from, to] = [photo.getBoundingClientRect(), place.getBoundingClientRect()];
          landing.apart = Math.hypot(from.left - to.left, from.top - to.top);
          landing.taller = Math.abs(from.height - to.height);
        });
      }
      requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
  });
  // What the last close saw, which is then forgotten, so the next close is read afresh.
  const landing = () =>
    page.evaluate(() => {
      const seen = (
        window as unknown as { landing: { apart: number; taller: number; faded: boolean } }
      ).landing;
      const last = { ...seen };
      Object.assign(seen, { apart: -1, taller: -1, faded: false });
      return last;
    });
  // A photo has arrived once it has less than half its slide to go.
  const arrived = (name: string) =>
    viewer.getByRole("img", { name }).evaluate((photo) => {
      const { transform } = getComputedStyle(photo);
      return (
        transform === "none" || Math.abs(new DOMMatrixReadOnly(transform).m41) < innerWidth / 2
      );
    });
  // Moved on while it is still on its way out to its place, the photo that was opened slides
  // away at once. It is more than half way off by the time the next photo has arrived, and is
  // not held in its place while the next slides in over it.
  await frame.getByRole("button", { name: /^Tower Bridge over the Thames/u }).click();
  await expect(viewer).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect
    .poll(() => arrived("The Elizabeth Tower, which holds Big Ben, against a blue sky"))
    .toBe(true);
  expect(
    await viewer.getByRole("img", { name: /^Tower Bridge/u }).evaluateAll((photos) =>
      photos.every((photo) => {
        const box = photo.getBoundingClientRect();
        return box.left + box.width / 2 < innerWidth / 4;
      }),
    ),
  ).toBe(true);
  await page.keyboard.press("Escape");
  await expect(viewer).toBeHidden();
  await landing();
  // The gallery behind has only just followed the last of six photos. It must not carry the
  // thumbnail on after the photo has set off for it.
  await frame.getByRole("button", { name: /^Tower Bridge over the Thames/u }).click();
  await expect(viewer).toBeVisible();
  for (let press = 0; press < 6; press++) {
    await page.keyboard.press("ArrowRight");
  }
  await expect(viewer.locator(".x-govuk-ui-lightbox-count")).toHaveText("7 of 20");
  await expect
    .poll(() => arrived("The west front of Westminster Abbey, with its two towers"))
    .toBe(true);
  await page.keyboard.press("Escape");
  await expect(viewer).toBeHidden();
  const followed = await landing();
  expect(followed.faded).toBe(false);
  expect(followed.apart).toBeGreaterThanOrEqual(0);
  expect(followed.apart).toBeLessThan(1);
  // A photo that comes back while it is sliding away is the photo that goes home, not the one
  // that was arriving.
  await frame.getByRole("button", { name: /^Tower Bridge over the Thames/u }).click();
  await expect(viewer).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowLeft");
  await expect(viewer.locator(".x-govuk-ui-lightbox-count")).toHaveText("1 of 20");
  await expect
    .poll(() => arrived("Tower Bridge over the Thames at dawn, its towers lit against a pale sky"))
    .toBe(true);
  await page.keyboard.press("Escape");
  await expect(viewer).toBeHidden();
  const back = await landing();
  expect(back.apart).toBeGreaterThanOrEqual(0);
  expect(back.apart).toBeLessThan(1);
  expect(back.taller).toBeLessThan(1);
  // With the keys held down, the photo showing has not arrived when the viewer closes. It is not
  // sent across the page. The viewer fades away with its photos.
  await frame.getByRole("button", { name: /^Tower Bridge over the Thames/u }).click();
  await expect(viewer).toBeVisible();
  // The page sends the keys itself, each as soon as the last has been acted on. A photo would have
  // time to arrive between slower ones, as when the machine is busy.
  await expect(viewer.getByRole("button", { name: "Close" })).toBeFocused();
  await page.evaluate(async () => {
    for (const key of [...Array.from({ length: 12 }, () => "ArrowRight"), "Escape"]) {
      document.activeElement?.dispatchEvent(
        new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
      );
      await new Promise((acted) => setTimeout(acted));
    }
  });
  await expect(viewer).toBeHidden();
  expect((await landing()).faded).toBe(true);
});

test("a lightbox goes on to the photo before when the one showing is deleted, and closes with the last", async ({
  page,
  openCase,
}) => {
  await openCase("lightbox-deletes");
  const viewer = page.getByRole("dialog", { name: "Photos" });
  await page.getByRole("button", { name: "green" }).click();
  await expect(viewer).toContainText("2 of 2");
  const remove = viewer.getByRole("button", { name: "Delete this photo" });
  await remove.click();
  await expect(viewer).toContainText("1 of 1");
  await expect(viewer.getByRole("img", { name: "red" })).toBeVisible();
  await remove.click();
  await expect(viewer).toHaveCount(0);
  // A photo that comes later stays in the gallery until it is pressed.
  await page.getByRole("button", { name: "Add a photo" }).click();
  const blue = page.getByRole("button", { name: "blue" });
  await expect(blue).toBeVisible();
  await expect(viewer).toHaveCount(0);
  await blue.click();
  await expect(viewer).toContainText("1 of 1");
  await page.keyboard.press("Escape");
  await expect(viewer).toHaveCount(0);
  await expect(blue).toBeFocused();
});
