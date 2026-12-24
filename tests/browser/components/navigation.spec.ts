import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "../fixtures";

test("the skip link moves focus to the content", async ({ page, frame, open }) => {
  await open("skip-link");
  const skip = frame.getByRole("link", { name: "Skip to main content" });
  await skip.focus();
  await page.keyboard.press("Enter");
  await expect(frame.locator("#example-content")).toBeFocused();
});

test("a menubar moves between its menus with the arrow keys", async ({ page, frame, open }) => {
  await open("menubar");
  await frame.getByRole("menuitem", { name: "File" }).click();
  await expect(page.getByRole("menuitem", { name: /^Save/u })).toBeVisible();
  // The arrow key moves to the next menu. Chromium and WebKit open it at once, and Firefox opens it
  // on request, by Base UI's Menubar.
  await page.keyboard.press("ArrowRight");
  await expect(frame.getByRole("menuitem", { name: "Edit" })).toHaveAttribute(
    "aria-haspopup",
    "menu",
  );
  if (!(await page.getByRole("menuitem", { name: /^Undo/u }).isVisible())) {
    await page.keyboard.press("ArrowDown");
  }
  await expect(page.getByRole("menuitem", { name: /^Undo/u })).toBeVisible();
  await page.getByRole("menuitem", { name: /^Copy/u }).click();
  await expect(frame.getByRole("status")).toHaveText("You chose Copy.");
});

test("sidebar sub-items fold, and icons open the sidebar and the submenu together", async ({
  page,
  frame,
  open,
  playground,
}) => {
  await open("sidebar");
  // On a wide screen, the sidebar is a navigation landmark, named by its label.
  await expect(frame.getByRole("navigation", { name: "Account" })).toBeVisible();
  // One custom property sets the header and the page's bar to one height, padding included, so
  // their lower edges meet. The preview has no box-sizing reset, so the parts must size themselves.
  const layout = frame.locator(".x-govuk-ui-sidebar-layout");
  await layout.evaluate((element) => element.style.setProperty("--x-govuk-ui-bar-height", "64px"));
  for (const bar of [".x-govuk-ui-sidebar-header", ".x-govuk-ui-sidebar-page-bar"]) {
    await expect
      .poll(() => frame.locator(bar).evaluate((element) => element.getBoundingClientRect().height))
      .toBe(64);
  }
  await layout.evaluate((element) => element.style.removeProperty("--x-govuk-ui-bar-height"));
  // Its footer's words keep to one line while it narrows to its icons, and wrap otherwise.
  const footer = frame.locator(".x-govuk-ui-sidebar-footer");
  await expect(footer).toHaveCSS("white-space", "nowrap");
  const applications = frame.getByRole("button", { name: "Applications" });
  await expect(applications).toHaveAttribute("aria-expanded", "false");
  await applications.click();
  // The submenu opens before a sub-item is pressed, as a user waits for it to. It grows to its
  // height first. While it grows, Linux's WebKit can press a sub-item that is still on its way.
  await expect(applications).toHaveAttribute("aria-expanded", "true");
  const submenu = frame.locator(".x-govuk-ui-sidebar-group-panel", { hasText: "Submitted" });
  await expect
    .poll(() =>
      submenu.evaluate(
        (element) =>
          element.getAnimations().filter((animation) => animation.playState === "running").length,
      ),
    )
    .toBe(0);
  await frame.getByRole("button", { name: "Submitted" }).click();
  await expect(frame.getByRole("button", { name: "Submitted" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  // The field above the rows finds pages by their names, and a group with none leaves the list.
  const find = frame.getByRole("searchbox", { name: "Find a page" });
  await find.fill("pay");
  await expect(frame.getByRole("button", { name: "Payments", exact: true })).toBeVisible();
  await expect(frame.getByRole("button", { name: "Overview", exact: true })).toHaveCount(0);
  await expect(frame.getByRole("button", { name: "Security", exact: true })).toHaveCount(0);
  await find.fill("");
  await expect(frame.getByRole("button", { name: "Overview", exact: true })).toBeVisible();
  // The user's row opens their own menu from its action button. The menu opens over the page.
  await frame.getByRole("button", { name: "H. H. Asquith's options" }).click();
  const signOut = page.getByRole("menuitem", { name: "Sign out" });
  await expect(signOut).toBeVisible();
  await signOut.press("Escape");
  await expect(signOut).toHaveCount(0);
  await frame.getByRole("button", { name: "Collapse sidebar" }).click();
  await expect(frame.locator(".x-govuk-ui-sidebar")).toHaveAttribute("data-state", "collapsed");
  await applications.click();
  await expect(frame.locator(".x-govuk-ui-sidebar")).toHaveAttribute("data-state", "expanded");
  await expect(applications).toHaveAttribute("aria-expanded", "true");
  await playground.set("collapsible", "Off the screen");
  await expect(footer).toHaveCSS("white-space", "normal");
  // Beside an inset sidebar, the page is a raised panel.
  const inset = frame.locator(".x-govuk-ui-sidebar-inset");
  await expect(inset).toHaveCSS("border-top-left-radius", "0px");
  await playground.set("variant", "Inset");
  await expect(inset).toHaveCSS("border-top-left-radius", "8px");
});

test("words in a sidebar that narrows to its icons fit its open width at the foot of its rows and in its footer, keep it as it narrows, and give up their height", async ({
  frame,
  open,
  playground,
}) => {
  await open("sidebar");
  const footer = frame.locator(".x-govuk-ui-sidebar-footer");
  const rows = frame.locator(".x-govuk-ui-sidebar-content .x-govuk-ui-scroll-area-content");
  // The example's own words, at the foot of its rows, as a SidebarText.
  const atFoot = rows.locator(":scope > .x-govuk-ui-sidebar-text");
  await expect(atFoot).toHaveText("© Crown copyright");
  // Words in the footer too, in SidebarText's markup, with its words in an inner element that clips
  // them as the row eases. They are added again whenever the example draws the footer afresh.
  const inFooter = footer.locator(":scope > .x-govuk-ui-sidebar-text");
  const addToFooter = () =>
    footer.evaluate((element) => {
      if (element.querySelector(":scope > .x-govuk-ui-sidebar-text")) {
        return;
      }
      const words = document.createElement("p");
      words.className = "x-govuk-ui-sidebar-text";
      const inner = document.createElement("span");
      inner.className = "x-govuk-ui-sidebar-text-inner";
      inner.textContent = "Rod fishing licences, renewed online every year";
      words.append(inner);
      element.append(words);
    });
  // How wide the words are, and how far that is from the width their container gives them.
  const fit = async (container: typeof footer) => {
    await addToFooter();
    return container.evaluate((element) => {
      const style = getComputedStyle(element);
      const room =
        element.clientWidth -
        Number.parseFloat(style.paddingLeft) -
        Number.parseFloat(style.paddingRight);
      const width = element
        .querySelector(":scope > .x-govuk-ui-sidebar-text")!
        .getBoundingClientRect().width;
      return { width, off: Math.abs(width - room) };
    });
  };
  // Open, each variant sets the words at the width each container gives them, to the pixel.
  for (const variant of ["Floating", "Inset", "Sidebar"]) {
    await playground.set("variant", variant);
    for (const [where, container] of [
      ["rows", rows],
      ["footer", footer],
    ] as const) {
      await expect
        .poll(async () => `${variant}, ${where}: ${(await fit(container)).off < 1}`)
        .toBe(`${variant}, ${where}: true`);
    }
  }
  // Narrowed to its icons, the sidebar hides them, still at those widths, so they never reflow.
  const widths = [(await fit(rows)).width, (await fit(footer)).width];
  const height = (text: typeof footer) =>
    text.evaluate((element) => element.getBoundingClientRect().height);
  const tall = [await height(atFoot), await height(inFooter)];
  const sidebar = frame.locator(".x-govuk-ui-sidebar");
  await frame.getByRole("button", { name: "Collapse sidebar" }).click();
  await expect(sidebar).toHaveAttribute("data-state", "collapsed");
  await expect(atFoot).toHaveCSS("visibility", "hidden");
  await expect(inFooter).toHaveCSS("visibility", "hidden");
  expect((await fit(rows)).width).toBeCloseTo(widths[0]!, 1);
  expect((await fit(footer)).width).toBeCloseTo(widths[1]!, 1);
  // Their height eases away with the sidebar's width, on the same timing, so nothing jumps.
  const timing = await sidebar.evaluate((element) => {
    const style = getComputedStyle(element);
    return `${style.transitionDuration} ${style.transitionTimingFunction}`;
  });
  const easing = await atFoot.evaluate((element) => {
    const style = getComputedStyle(element);
    // Lists split at the commas between their items, not those inside cubic-bezier().
    const items = (list: string) => list.split(/,\s*(?![^(]*\))/u);
    const at = items(style.transitionProperty).indexOf("grid-template-rows");
    return `${items(style.transitionDuration)[at]} ${items(style.transitionTimingFunction)[at]}`;
  });
  expect(easing).toBe(timing);
  // Once narrow, the words take no space, so the footer's rows sit at its foot.
  await expect.poll(() => height(atFoot)).toBe(0);
  await expect.poll(() => height(inFooter)).toBe(0);
  const withWords = await footer.evaluate((element) => element.getBoundingClientRect().height);
  const withoutWords = await footer.evaluate((element) => {
    const words = element.querySelector(":scope > .x-govuk-ui-sidebar-text")!;
    words.remove();
    const room = element.getBoundingClientRect().height;
    element.append(words);
    return room;
  });
  expect(withWords).toBe(withoutWords);
  // Open again, they take their height back, and stop clipping, so a link's focus style shows in
  // full.
  await frame.getByRole("button", { name: "Expand sidebar" }).click();
  await expect.poll(() => height(atFoot)).toBeCloseTo(tall[0]!, 1);
  await expect.poll(() => height(inFooter)).toBeCloseTo(tall[1]!, 1);
  await expect(atFoot.locator(".x-govuk-ui-sidebar-text-inner")).toHaveCSS("overflow", "visible");
});

test("a sidebar's header on GOV.UK's black, an inverse part of the page, keeps its contrast in either theme", async ({
  page,
  frame,
  open,
  playground,
}) => {
  await open("sidebar");
  await playground.set("inverse", true);
  const head = frame.locator(".x-govuk-ui-sidebar-header");
  await expect(head).toHaveCSS("background-color", "rgb(11, 12, 12)");
  for (const theme of ["light", "dark"]) {
    await page.evaluate((chosen) => {
      document.documentElement.dataset.theme = chosen;
    }, theme);
    const { violations } = await new AxeBuilder({ page })
      .include(".preview-frame .x-govuk-ui-sidebar-header")
      .withRules(["color-contrast"])
      .analyze();
    expect(`${theme}: ${violations.length}`).toBe(`${theme}: 0`);
  }
});

test("tabs keep their places as another opens", async ({ frame, open }) => {
  await open("tabs");
  const places = () =>
    frame
      .getByRole("tab")
      .evaluateAll((tabs) => tabs.map((tab) => tab.getBoundingClientRect().toJSON()));
  const before = await places();
  await frame.getByRole("tab", { name: "Past month" }).click();
  await expect(frame.getByRole("tab", { name: "Past month" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  expect(await places()).toEqual(before);
});

test("pagination changes page in place, fits a narrow page in one row of one width, and block pagination keeps its title still as Previous appears", async ({
  page,
  frame,
  open,
  playground,
}) => {
  await open("pagination");
  const pagination = frame.locator(".x-govuk-ui-pagination");
  await expect(pagination).toHaveAttribute("data-fit", "words");
  // Screen readers hear each of Previous and Next by its whole name, once.
  await expect(frame.getByRole("link", { name: "Previous page", exact: true })).toHaveCount(1);
  await expect(frame.getByRole("link", { name: "Next page", exact: true })).toHaveCount(1);
  await frame.getByRole("link", { name: "Page 6" }).click();
  await expect(frame.locator('[aria-current="page"]')).toHaveText("6");
  await frame.getByRole("link", { name: "Previous page" }).click();
  await expect(frame.locator('[aria-current="page"]')).toHaveText("5");
  // On a phone, it keeps to one row. Previous and Next become arrows, still named for screen
  // readers, and seven slots become five. It keeps one width from page to page.
  const wide = page.viewportSize()!;
  await page.setViewportSize({ width: 375, height: 800 });
  await expect(pagination).toHaveAttribute("data-fit", "few");
  await expect(pagination.locator("li")).toHaveCount(5);
  const parts = () =>
    pagination.evaluate((nav) =>
      [...nav.querySelectorAll(":scope > div, :scope > ul")].map((part) => {
        const box = part.getBoundingClientRect();
        return { left: box.left, right: box.right, top: box.top, bottom: box.bottom };
      }),
    );
  const span = async () => {
    const all = await parts();
    // One row, so every part overlaps the first.
    expect(all.every((part) => part.top < all[0]!.bottom && part.bottom > all[0]!.top)).toBe(true);
    return Math.round(all.at(-1)!.right - all[0]!.left);
  };
  const across = await span();
  await pagination.getByRole("link", { name: "Page 10" }).click();
  await expect(frame.locator('[aria-current="page"]')).toHaveText("10");
  expect(await span()).toBe(across);
  // On the last page, Next keeps its name, disabled. As arrows, both keep their names.
  await expect(pagination.getByRole("link", { name: "Next page", exact: true })).toBeDisabled();
  await pagination.getByRole("link", { name: "Previous page", exact: true }).click();
  await expect(frame.locator('[aria-current="page"]')).toHaveText("9");
  await page.setViewportSize(wide);
  // Block pagination keeps its page's title still as Previous appears.
  await playground.set("block", true);
  while (await frame.getByRole("link", { name: /^Previous/u }).count()) {
    await frame.getByRole("link", { name: /^Previous/u }).click();
  }
  const title = frame.getByText("Overview", { exact: true });
  const titled = (await title.boundingBox())!.y;
  await frame.getByRole("link", { name: /^Next/u }).click();
  await expect(frame.getByRole("link", { name: /^Previous/u })).toBeVisible();
  // In block mode, each page's title follows the link's name.
  await expect(
    frame.getByRole("link", { name: "Previous page Overview", exact: true }),
  ).toHaveCount(1);
  await expect(
    frame.getByRole("link", { name: "Next page How to apply", exact: true }),
  ).toHaveCount(1);
  expect(
    Math.abs((await frame.getByText("Eligibility", { exact: true }).boundingBox())!.y - titled),
  ).toBeLessThan(1);
});

test("command menu groups commands, opens pages and goes back", async ({ page, frame, open }) => {
  await open("command-menu");
  const trigger = frame.getByRole("button", { name: "Open command menu" });
  const popup = page.getByRole("dialog");
  // Closed before its Recent group has loaded, it opens again with the group's command once.
  await trigger.click();
  await expect(popup).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(popup).toHaveCount(0);
  await trigger.click();
  const search = popup.getByRole("combobox");
  await expect(popup.getByRole("group", { name: "Your application" })).toBeVisible();
  // A group that loads its commands once the menu opens shows them as they come.
  await expect(popup.getByRole("option", { name: /Renew your fishing licence/u })).toHaveCount(1);
  await expect(popup.getByRole("option", { name: /Renew your fishing licence/u })).toBeVisible();
  await search.fill("lang");
  await expect(popup.getByRole("group", { name: "Your application" })).toBeHidden();
  // The first match is highlighted as the search narrows, so Enter chooses it.
  await expect(popup.getByRole("option", { name: /Change language/u })).toHaveAttribute(
    "data-highlighted",
  );
  await search.press("Enter");
  await expect(popup.getByRole("option")).toHaveText(["English", "Cymraeg"]);
  await expect(search).toHaveAttribute("placeholder", "Search languages…");
  await search.press("Backspace");
  await expect(popup.getByRole("option", { name: /Change language/u })).toBeVisible();
  // The example's own empty state says what was searched for, and offers a way on.
  await search.fill("zzz");
  await expect(popup.getByText("No commands match “zzz”.")).toBeVisible();
  await popup.getByRole("button", { name: "Look for help" }).click();
  await expect(search).toHaveValue("help");
  await expect(popup.getByRole("option", { name: /Get help/u })).toBeVisible();
  // A command named as typed shows first, among the best matches, and only there.
  await search.fill("get");
  await expect(popup.getByRole("group", { name: "Best matches" })).toBeVisible();
  await expect(popup.getByRole("option").first()).toHaveText(/^Get help/u);
  await expect(popup.getByRole("option", { name: /Get help/u })).toHaveCount(1);
  await search.fill("save");
  await expect(popup.getByRole("option", { name: /Save your progress/u })).toHaveAttribute(
    "data-highlighted",
  );
  await search.press("Enter");
  await expect(popup).toBeHidden();
  await expect(frame.getByRole("status")).toContainText("Simulated save complete");
});

test("a command menu opened again as it closes starts at its top level", async ({
  page,
  frame,
  open,
}) => {
  await open("command-menu");
  const trigger = frame.getByRole("button", { name: "Open command menu" });
  const popup = page.getByRole("dialog");
  const search = popup.getByRole("combobox");
  await trigger.click();
  await popup.getByRole("option", { name: /Change language/u }).click();
  await expect(popup.getByRole("option")).toHaveText(["English", "Cymraeg"]);
  await search.fill("cym");
  // It opens again before it has faded out.
  await popup.evaluate((element) => {
    element.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
  await expect(popup).toHaveAttribute("data-closed");
  await trigger.evaluate((button: HTMLButtonElement) => button.click());
  await expect(popup).toHaveAttribute("data-open");
  await expect(search).toHaveValue("");
  await expect(popup.getByRole("option", { name: /Change language/u })).toBeVisible();
  await expect(popup.getByRole("option", { name: "Cymraeg" })).toHaveCount(0);
});

test("a command menu's best matches come first, keep each command's context, and rank as a service asks", async ({
  page,
  frame,
  open,
  playground,
}) => {
  await open("command-menu");
  await frame.getByRole("button", { name: "Open command menu" }).click();
  const popup = page.getByRole("dialog");
  const search = popup.getByRole("combobox");
  const best = popup.getByRole("group", { name: "Best matches" });
  // A command whose name starts with the search shows among the best matches, once, still with
  // the language its own context gives it, and Enter chooses it.
  await search.fill("change");
  await expect(best.getByRole("option")).toHaveText([
    "Change language, now EnglishEnglish or Welsh.",
  ]);
  await expect(popup.getByRole("option", { name: /Change language/u })).toHaveCount(1);
  await search.press("Enter");
  await popup.getByRole("option", { name: "Cymraeg" }).click();
  await expect(frame.getByRole("status")).toContainText("You chose Cymraeg.");
  await frame.getByRole("button", { name: "Open command menu" }).click();
  await search.fill("change");
  await expect(best.getByRole("option")).toHaveText([/now Cymraeg/u]);
  // By default, a description is no best match. A ranking of the service's own can make it one.
  await search.fill("check");
  await expect(best).toBeHidden();
  await page.keyboard.press("Escape");
  await playground.set("ownRank", true);
  await frame.getByRole("button", { name: "Open command menu" }).click();
  await search.fill("check");
  await expect(best.getByRole("option")).toHaveText([/^Review your details/u]);
  await expect(popup.getByRole("option").first()).toHaveAttribute("data-highlighted");
});

test("a command menu's list, once it scrolls, is a region named for its commands, which keyboards can scroll", async ({
  page,
  frame,
  open,
}) => {
  // A short window leaves the list too little space for every command, so it scrolls.
  await page.setViewportSize({ width: 1024, height: 480 });
  await open("command-menu");
  await frame.getByRole("button", { name: "Open command menu" }).click();
  const list = page.getByRole("region", { name: "Commands" });
  await expect(list).toBeVisible();
  const { violations } = await new AxeBuilder({ page })
    .include(".x-govuk-ui-command-menu-popup")
    .withRules(["scrollable-region-focusable"])
    .analyze();
  expect(violations).toEqual([]);
});

test("a navigation menu opens a panel of links from its trigger, and Escape closes it", async ({
  page,
  frame,
  open,
}) => {
  await open("navigation-menu");
  const services = frame.getByRole("button", { name: "Services" });
  await expect(services).toHaveAttribute("aria-expanded", "false");
  await services.click();
  await expect(services).toHaveAttribute("aria-expanded", "true");
  const benefits = page.getByRole("link", { name: /Benefits/u });
  await expect(benefits).toBeVisible();
  await expect(benefits).toContainText("Find out what support you can get.");
  const menu = page.locator(".x-govuk-ui-navigation-menu-content");
  await expect(menu).toHaveCSS("opacity", "1");
  // Between menus, the old links fade out over the new ones, and take no input as they go. The
  // panel does not go empty between them. It lasts a few frames, so each frame is counted.
  await page.evaluate(() => {
    const frames = { both: 0, empty: 0, live: 0 };
    Object.assign(window, { menuFrames: frames });
    const watch = () => {
      const menus = [
        ...document.querySelectorAll<HTMLElement>(".x-govuk-ui-navigation-menu-content"),
      ].filter((menu) => menu.getClientRects().length > 0);
      const seen = menus.map((menu) => Number(getComputedStyle(menu).opacity));
      frames.both += menus.length > 1 ? 1 : 0;
      frames.empty += menus.length > 0 && Math.max(...seen) < 0.2 ? 1 : 0;
      frames.live += menus.filter((menu) => !menu.inert).length > 1 ? 1 : 0;
      requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
  });
  // The pointer opens the next menu as it comes over its trigger.
  const account = (await frame.getByRole("button", { name: "Your account" }).boundingBox())!;
  await page.mouse.move(account.x + account.width / 2, account.y + account.height / 2, {
    steps: 5,
  });
  await expect(page.getByRole("link", { name: /Sign in/u })).toBeVisible();
  await expect(menu).toHaveCount(1);
  await expect(menu).toHaveCSS("opacity", "1");
  const frames = await page.evaluate(
    () => (window as unknown as { menuFrames: Record<string, number> }).menuFrames,
  );
  expect(frames.both).toBeGreaterThan(0);
  expect(frames.live).toBe(0);
  // Base UI starts the new links a frame after the old ones start to leave. On a busy machine that
  // frame is long, and the old links can be faint by then.
  expect(frames.empty).toBeLessThanOrEqual(2);
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  // Opened and closed from the keyboard, focus goes back to the trigger.
  await page.mouse.move(0, 0);
  await services.focus();
  await page.keyboard.press("Enter");
  await expect(benefits).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(benefits).toBeHidden();
  await expect(services).toHaveAttribute("aria-expanded", "false");
  await expect(services).toBeFocused();
});
