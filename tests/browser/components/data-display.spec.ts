import { expect, test } from "../fixtures";

test("table headings sort the rows both ways", async ({ frame, open }) => {
  await open("table");
  const wait = frame.getByRole("columnheader", { name: "Wait in days" });
  await expect(wait).toHaveAttribute("aria-sort", "none");
  await wait.getByRole("button").click();
  await expect(wait).toHaveAttribute("aria-sort", "ascending");
  await expect(frame.getByRole("rowheader").first()).toHaveText("South West");
  await wait.getByRole("button").click();
  await expect(wait).toHaveAttribute("aria-sort", "descending");
  await expect(frame.getByRole("rowheader").first()).toHaveText("London");
  // The table fits, so its box is not a Tab stop and needs no name.
  await expect(frame.getByRole("region")).toHaveCount(0);
});

test("a sortable heading keeps its arrows beside its label, on one line or wrapped", async ({
  page,
  frame,
  open,
}) => {
  await open("table");
  const table = frame.locator(".x-govuk-ui-table");
  /**
   * Each sortable heading's lines, with the line its arrows sit on, the space between them and the
   * label, and how far they sit from the middle of the line.
   */
  const headings = () =>
    table.evaluate((element) =>
      [...element.querySelectorAll<HTMLElement>(".x-govuk-ui-table-sort")].map((button) => {
        const arrows = button.querySelector("svg")!.getBoundingClientRect();
        const numeric = button.closest("[data-numeric]") !== null;
        const lines: { left: number; right: number; top: number; bottom: number }[] = [];
        const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
        for (let text = walker.nextNode(); text; text = walker.nextNode()) {
          if (text.parentElement?.closest("[aria-hidden]")) {
            continue;
          }
          const range = document.createRange();
          range.selectNodeContents(text);
          for (const rect of range.getClientRects()) {
            const line = lines.find((each) => Math.abs(each.top - rect.top) < 1);
            if (line) {
              line.left = Math.min(line.left, rect.left);
              line.right = Math.max(line.right, rect.right);
            } else {
              lines.push({
                left: rect.left,
                right: rect.right,
                top: rect.top,
                bottom: rect.bottom,
              });
            }
          }
        }
        const middle = arrows.top + arrows.height / 2;
        const at = lines.findIndex((line) => middle >= line.top && middle <= line.bottom);
        const line = lines[at] ?? lines[0]!;
        return {
          numeric,
          lines: lines.length,
          at,
          gap: numeric ? line.left - arrows.right : arrows.left - line.right,
          offset: middle - (line.top + line.bottom) / 2,
        };
      }),
    );
  /** A numeric heading's arrows come before its first line, and any other's after its last. */
  const beside = async () => {
    const all = await headings();
    expect(all).toHaveLength(4);
    for (const heading of all) {
      expect(heading.at).toBe(heading.numeric ? 0 : heading.lines - 1);
      expect(heading.gap).toBeCloseTo(6, 1);
      expect(Math.abs(heading.offset)).toBeLessThan(1);
    }
  };
  const sort = (name: string) =>
    frame.getByRole("columnheader", { name }).getByRole("button").click();

  // On one line, unsorted, then sorted by a numeric heading and by the left-aligned one.
  expect((await headings()).map((heading) => heading.lines)).toEqual([1, 1, 1, 1]);
  await beside();
  await sort("Received");
  await beside();
  await sort("Region");
  await beside();

  // On a phone, the table is as narrow as its words, so Wait in days wraps. The example's
  // left-aligned heading is one word, so it is given more, to wrap too.
  const wide = page.viewportSize()!;
  await page.setViewportSize({ width: 320, height: 700 });
  await table.evaluate((element) => {
    const label = element.querySelector(".x-govuk-ui-table-sort")!.firstChild!;
    label.textContent = "Region of England";
  });
  await expect
    .poll(async () => (await headings()).map((heading) => heading.lines > 1))
    .toEqual([true, false, false, true]);
  await beside();
  await sort("Wait in days");
  await beside();
  await page.setViewportSize(wide);
});

test("a table's row actions keep the row's height and line, in any typeface and on a phone", async ({
  page,
  frame,
  open,
  playground,
}) => {
  await open("table");
  const table = frame.locator(".x-govuk-ui-table");
  /**
   * Each row's height and how many lines its heading takes, with where the text of its first
   * figure and of each action sits, and each action's box.
   */
  const rows = () =>
    table.evaluate((element) => {
      // Where the text in a node sits, line by line. A sortable heading's arrows are left out.
      const text = (node: Node) => {
        const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
        const nodes: Node[] = node.nodeType === Node.TEXT_NODE ? [node] : [];
        for (let each = walker.nextNode(); each; each = walker.nextNode()) {
          if (!each.parentElement?.closest("[aria-hidden]")) {
            nodes.push(each);
          }
        }
        const rects = nodes.flatMap((each) => {
          const range = document.createRange();
          range.selectNodeContents(each);
          return [...range.getClientRects()];
        });
        return {
          top: rects[0]!.top,
          bottom: rects[0]!.bottom,
          width: rects[0]!.width,
          lines: new Set(rects.map((rect) => Math.round(rect.top))).size,
        };
      };
      return [...element.querySelectorAll<HTMLTableRowElement>("tr")].map((row) => ({
        height: row.getBoundingClientRect().height,
        lines: text(row.cells[0]!).lines,
        figure: text(row.cells[1]!),
        line: Number.parseFloat(getComputedStyle(row.cells[1]!).lineHeight),
        actions: [...row.querySelectorAll(".x-govuk-ui-table-action")].map((action) => {
          const box = action.getBoundingClientRect();
          return { text: text(action.firstChild!), box: box.toJSON() as DOMRect };
        }),
      }));
    });
  /**
   * Checks the table with actions. Given the same table without, every row, the headings' too, keeps
   * its lines and is exactly as tall, so the actions take only room the table has to spare. Each
   * action is one line of text, on the line of the row's text.
   */
  const check = async (without?: Awaited<ReturnType<typeof rows>>) => {
    const withActions = await rows();
    for (const [index, row] of without ? withActions.entries() : []) {
      expect(row.lines).toBe(without![index]!.lines);
      // Firefox reports a row's height with float noise, far below its 1/60 pixel unit.
      expect(row.height).toBeCloseTo(without![index]!.height, 3);
    }
    const body = withActions.filter((row) => row.actions.length > 0);
    expect(body).toHaveLength(7);
    for (const row of body) {
      expect(row.actions).toHaveLength(2);
      for (const action of row.actions) {
        expect(action.text.lines).toBe(1);
        expect(action.box.height).toBeCloseTo(row.line, 1);
        expect(action.text.top).toBeCloseTo(row.figure.top, 1);
        expect(action.text.bottom).toBeCloseTo(row.figure.bottom, 1);
      }
      // Both actions share the line, each as wide as its words.
      expect(row.actions[1]!.box.top).toBe(row.actions[0]!.box.top);
      expect(row.actions[0]!.box.width).toBeLessThan(60);
    }
    // The total, which has no actions, is as tall as a row of one line that has them.
    const total = withActions.at(-1)!;
    for (const row of body.filter((each) => each.lines === total.lines)) {
      expect(row.height).toBeCloseTo(total.height, 3);
    }
  };

  /**
   * How many actions a press reaches at their middle, and how many of those it also reaches at each
   * corner of a 24 pixel square around them. A line of text is shorter, so the corners are outside
   * the action's own box.
   */
  const targets = () =>
    table.evaluate((element) => {
      const reaches = (action: Element, dx: number, dy: number) => {
        const box = action.getBoundingClientRect();
        const [x, y] = [box.left + box.width / 2 + dx, box.top + box.height / 2 + dy];
        return document.elementFromPoint(x, y)?.closest(".x-govuk-ui-table-action") === action;
      };
      const shown = [...element.querySelectorAll(".x-govuk-ui-table-action")].filter((action) =>
        reaches(action, 0, 0),
      );
      const reached = shown.filter((action) =>
        [-11.95, 11.95].every((dx) => [-11.95, 11.95].every((dy) => reaches(action, dx, dy))),
      );
      return { shown: shown.length, reached: reached.length };
    });

  // In the site's typeface. Each target is at least 24 pixels square, as WCAG 2.2 asks.
  const plain = await rows();
  await playground.set("actions", true);
  await check(plain);
  expect(await targets()).toEqual({ shown: 14, reached: 14 });

  // In a wider typeface, set before the actions show, the table has less room to spare, and a
  // heading wraps. A row of figures with actions is still as tall as the total without.
  await playground.set("actions", false);
  const serifFace = await page.addStyleTag({
    content: ':root { --x-govuk-ui-font: Georgia, "DejaVu Serif", serif !important; }',
  });
  const serif = await rows();
  // The first row of figures, after the headings, sets its text in the other typeface. Its width
  // shows this, not its height. Where neither serif face is installed, Firefox may fall back to a
  // face whose text is exactly as tall as the site's.
  expect(serif[1]!.figure.width).not.toBeCloseTo(plain[1]!.figure.width, 1);
  await playground.set("actions", true);
  await check();
  await serifFace.evaluate((element) => (element as HTMLStyleElement).remove());

  // On a phone, the table is as narrow as its words, and scrolls sideways. The actions keep to one
  // line, as wide as their words, and the other columns wrap. The playground is a sheet there, so
  // the actions are chosen on the wider screen.
  const wide = page.viewportSize()!;
  const viewport = frame.locator(".x-govuk-ui-table-scroll > .x-govuk-ui-scroll-area-viewport");
  const narrow = async () => {
    await page.setViewportSize({ width: 320, height: 700 });
    await expect.poll(() => viewport.evaluate((element) => element.clientWidth)).toBeLessThan(320);
  };
  await playground.set("actions", false);
  await narrow();
  const phone = await rows();
  await page.setViewportSize(wide);
  await playground.set("actions", true);
  await narrow();
  await check(phone);
  // The table scrolls sideways, and an action out of sight comes into view as it takes focus.
  const flag = frame.getByRole("button", { name: "Flag North East" });
  await flag.focus();
  const [shown, view] = await Promise.all([flag.boundingBox(), viewport.boundingBox()]);
  expect(shown!.x + shown!.width).toBeLessThanOrEqual(view!.x + view!.width + 0.5);
  const { shown: count, reached } = await targets();
  expect(count).toBeGreaterThanOrEqual(2);
  expect(reached).toBe(count);
  await page.setViewportSize(wide);
});

test("a table's row actions are a link and a button, each named by its row", async ({
  page,
  frame,
  open,
  playground,
  browserName,
}) => {
  await open("table");
  await playground.set("actions", true);
  await expect(frame.getByRole("link", { name: /^View /u })).toHaveCount(7);
  await expect(frame.getByRole("button", { name: /^Flag /u })).toHaveCount(7);
  const view = frame.getByRole("link", { name: "View North East" });
  const flag = frame.getByRole("button", { name: "Flag North East" });
  await expect(view).toHaveAttribute("href", "#north-east");
  await expect(flag).toHaveAttribute("type", "button");
  // The keys reach the actions after the headings, in the row's order, with GOV.UK's focus.
  // Safari's Tab skips links and buttons unless "Press Tab to highlight each item" is on.
  // Option-Tab does not.
  const tab = browserName === "webkit" ? "Alt+Tab" : "Tab";
  await frame.getByRole("columnheader", { name: "Wait in days" }).getByRole("button").focus();
  await page.keyboard.press(tab);
  await expect(view).toBeFocused();
  await expect(view).toHaveCSS("background-color", "rgb(255, 221, 0)");
  await page.keyboard.press(tab);
  await expect(flag).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(frame.getByRole("status")).toHaveText(
    "This is an example, so North East was not flagged.",
  );
  await expect(flag).toBeFocused();
  await page.keyboard.press(`Shift+${tab}`);
  await expect(view).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#north-east$/u);
  // A press on the button works as the keys do.
  await frame.getByRole("button", { name: "Flag London" }).click();
  await expect(frame.getByRole("status")).toHaveText(
    "This is an example, so London was not flagged.",
  );
});

test("a summary list edits in a dialog and gives focus back to Change", async ({
  page,
  frame,
  open,
}) => {
  await open("summary-list");
  await frame.getByRole("button", { name: "Change phone number" }).click();
  const dialog = page.getByRole("dialog", { name: "Change phone number" });
  await dialog.getByRole("textbox", { name: "Phone number" }).fill("07700 900982");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(frame.locator(".x-govuk-ui-summary-list-value").nth(2)).toHaveText("07700 900982");
  await expect(frame.getByRole("button", { name: "Change phone number" })).toBeFocused();
});

test("a data table sorts, chooses rows, resizes its columns and sums a column", async ({
  page,
  frame,
  open,
}) => {
  await open("data-table");
  const first = frame.locator("tbody tr").first().locator("th");
  const funding = frame.getByRole("button", { name: "Funding", exact: true });
  // The example keeps the sort itself, so each press sorts through `sort` and `onSortChange`.
  await funding.click();
  await expect(frame.locator('th[aria-sort="ascending"]')).toHaveCount(1);
  await expect(first).toContainText("Lowfield Arts Council");
  await funding.click();
  await expect(frame.locator('th[aria-sort="descending"]')).toHaveCount(1);
  await expect(first).toContainText("Northfield Borough Council");
  // Rows are chosen one at a time, or all at once.
  const every = frame.getByRole("checkbox", { name: "Select every row" });
  await frame.getByRole("checkbox", { name: "Select Harbour Water" }).check();
  await expect(every).not.toBeChecked();
  await every.check();
  await expect(frame.getByRole("checkbox", { name: "Select Moorland Fire Service" })).toBeChecked();
  // Each column's edge resizes it, and the foot gives a column's figure on request.
  const edge = frame.getByRole("separator", { name: "Width of Organisation" });
  await edge.focus();
  await page.keyboard.press("ArrowRight");
  await expect(edge).toHaveAttribute("aria-valuenow", "250");
  await frame.getByRole("button", { name: "Show the sum of Funding" }).click();
  await expect(frame.getByRole("button", { name: "Sum of Funding, hide" })).toContainText(
    "£5,852,570",
  );
});

test("a data table's columns share the room their widths leave, and a resized column keeps its own", async ({
  page,
  frame,
  open,
}) => {
  // In a window this wide, the columns' widths leave room over.
  await page.setViewportSize({ width: 1920, height: 1000 });
  await open("data-table");
  const viewport = frame.locator(
    ".x-govuk-ui-data-table-scroll > .x-govuk-ui-scroll-area-viewport",
  );
  const table = frame.locator(".x-govuk-ui-data-table-table");
  // The columns fill the table's width, so none is left empty at the side, and nothing scrolls.
  const fills = () =>
    Promise.all([
      viewport.evaluate((element) => element.clientWidth),
      table.evaluate((element) => Math.round(element.getBoundingClientRect().width)),
      viewport.evaluate((element) => element.scrollWidth - element.clientWidth),
    ]);
  await expect
    .poll(async () => {
      const [room, width, over] = await fills();
      return width === room && over === 0;
    })
    .toBe(true);
  // Each column has a share, in proportion to its width, so Organisation is wider than it starts.
  const edge = frame.getByRole("separator", { name: "Width of Organisation" });
  const shown = Number(await edge.getAttribute("aria-valuenow"));
  expect(shown).toBeGreaterThan(240);
  // Resized, it keeps the width given, and the others share what is left, so the table still fills.
  await edge.focus();
  await page.keyboard.press("ArrowRight");
  await expect(edge).toHaveAttribute("aria-valuenow", String(shown + 10));
  await expect
    .poll(async () => {
      const [room, width, over] = await fills();
      return width === room && over === 0;
    })
    .toBe(true);
  // Double-clicked, it takes its share again.
  await edge.dblclick();
  await expect(edge).toHaveAttribute("aria-valuenow", String(shown));
});

test("a data table's rows scroll between its headings and its foot, with the scrollbar beside them", async ({
  page,
  frame,
  open,
  playground,
  browserName,
}) => {
  await open("data-table");
  const scroll = frame.locator(".x-govuk-ui-data-table-scroll");
  const viewport = scroll.locator("> .x-govuk-ui-scroll-area-viewport");
  // Eight rows of data show, under the headings and above the foot, each 44 pixels tall.
  const height = () => viewport.evaluate((element) => element.clientHeight);
  expect(await height()).toBe((8 + 2) * 44);
  // The scrollbar runs from the foot of the headings to the top of the foot.
  const edges = await scroll.evaluate((element) => {
    const bar = element
      .querySelector('.x-govuk-ui-scroll-area-scrollbar[data-orientation="vertical"]')!
      .getBoundingClientRect();
    // The cells stick, not their rows, so the cells say where the headings and the foot show.
    const head = element.querySelector("thead th")!.getBoundingClientRect();
    const foot = element.querySelector("tfoot td")!.getBoundingClientRect();
    return [Math.round(bar.top - head.bottom), Math.round(foot.top - bar.bottom)];
  });
  expect(edges).toEqual([0, 0]);
  // The rows stop at either end without a bounce, which would move the headings and the foot.
  expect(await viewport.evaluate((element) => getComputedStyle(element).overscrollBehaviorY)).toBe(
    "none",
  );
  // A row that takes focus from the keyboard scrolls clear of the foot, and back up, clear of the
  // headings, never resting beneath either. The ninth row starts under the foot.
  const tab = browserName === "webkit" ? "Alt+Tab" : "Tab";
  const rows = viewport.locator("tbody tr");
  const clear = () =>
    page.evaluate(() => {
      const focused = document.activeElement!.closest("tr")!.getBoundingClientRect();
      const head = document.querySelector(".x-govuk-ui-data-table thead th")!;
      const foot = document.querySelector(".x-govuk-ui-data-table tfoot td")!;
      return (
        focused.top >= head.getBoundingClientRect().bottom - 1 &&
        focused.bottom <= foot.getBoundingClientRect().top + 1
      );
    });
  await rows.nth(7).getByRole("checkbox").focus();
  await page.keyboard.press(tab);
  await expect(rows.nth(8).getByRole("checkbox")).toBeFocused();
  await expect.poll(clear).toBe(true);
  for (let step = 0; step < 8; step++) {
    await page.keyboard.press(`Shift+${tab}`);
  }
  await expect(rows.nth(0).getByRole("checkbox")).toBeFocused();
  await expect.poll(clear).toBe(true);
  // A thousand rows scroll in the same box.
  await playground.set("long", true);
  await expect(frame.getByText("1008 organisations")).toBeVisible();
  expect(await height()).toBe((8 + 2) * 44);
  await viewport.evaluate((element) => element.scrollBy(0, 20_000));
  expect(await viewport.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
});

test("a grouped table folds its bands, and gives way step by step as it narrows", async ({
  page,
  frame,
  open,
}) => {
  await open("grouped-table");
  // The first band heads the columns, each heading over its column.
  const headings = () =>
    frame
      .locator(".x-govuk-ui-grouped-table-heading")
      .evaluateAll((all) => all.map((heading) => Math.round(heading.getBoundingClientRect().left)));
  await expect(frame.locator(".x-govuk-ui-grouped-table")).toHaveAttribute("data-step", "full");
  const placed = await headings();
  expect(placed.length).toBeGreaterThan(1);
  // To do starts folded, and a band folds its rows away.
  await expect(frame.getByRole("button", { name: /To do/u })).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  const band = frame.getByRole("button", { name: /In review/u });
  await band.click();
  await expect(band).toHaveAttribute("aria-expanded", "false");
  await expect(frame.getByText("Show the licence price before payment")).toBeHidden();
  await band.click();
  await expect(frame.getByText("Show the licence price before payment")).toBeVisible();
  // Narrowed with every band folded, then widened, a band opens with its columns lined up again.
  const narrow = frame.getByRole("separator", { name: "Width of the table" });
  const bands = [/In review/u, /In progress/u, /To do/u].map((name) =>
    frame.getByRole("button", { name }),
  );
  await narrow.focus();
  await page.keyboard.press("Home");
  await expect(frame.locator(".x-govuk-ui-grouped-table")).toHaveAttribute("data-step", "tight");
  for (const each of bands.slice(0, 2)) {
    await each.click();
  }
  await expect(frame.locator(".x-govuk-ui-grouped-table-row")).toHaveCount(0);
  await narrow.focus();
  await page.keyboard.press("End");
  await expect(frame.locator(".x-govuk-ui-grouped-table")).toHaveAttribute("data-step", "full");
  // With nothing to measure, the headings still stand over their columns, as they did at the start.
  await expect.poll(headings).toEqual(placed);
  await bands[0]!.click();
  const row = frame.locator(".x-govuk-ui-grouped-table-row").first();
  await expect
    .poll(() =>
      row.evaluate((element) => {
        const title = element.querySelector<HTMLElement>(".x-govuk-ui-grouped-table-title")!;
        const cell = element.querySelector('[data-place="track"]')!.getBoundingClientRect();
        const box = title.getBoundingClientRect();
        // The title is shown in full, and ends before the first cell.
        return title.scrollWidth <= title.clientWidth + 1 && box.right <= cell.left + 1;
      }),
    )
    .toBe(true);
  for (const each of bands.slice(1)) {
    await each.click();
  }
  // Narrowing the table leaves the area out, then the changes join each title, the dates join the
  // people, and past the last step the groups scroll. No title is ever cut short or wrapped.
  const table = frame.locator(".x-govuk-ui-grouped-table");
  await expect(frame.getByText("Payments", { exact: true })).toBeVisible();
  await expect(table).toHaveAttribute("data-step", "full");
  const handle = frame.getByRole("separator", { name: "Width of the table" });
  await handle.focus();
  for (let press = 0; press < 2; press++) {
    await page.keyboard.press("Shift+ArrowLeft");
  }
  await expect(table).toHaveAttribute("data-step", "drop");
  await expect(frame.getByText("Payments", { exact: true })).toHaveCount(0);
  for (let press = 0; press < 6; press++) {
    await page.keyboard.press("Shift+ArrowLeft");
  }
  await expect(table).toHaveAttribute("data-step", "tight");
  await expect(
    frame.locator('.x-govuk-ui-grouped-table-cell[data-place="inline"]').first(),
  ).toBeVisible();
  // Once the step has settled, no title is cut short or wrapped.
  await expect
    .poll(() =>
      table.evaluate(
        (element) =>
          [...element.querySelectorAll<HTMLElement>(".x-govuk-ui-grouped-table-title")].filter(
            (title) => title.scrollWidth > title.clientWidth + 1 || title.offsetHeight > 30,
          ).length,
      ),
    )
    .toBe(0);
  await page.keyboard.press("End");
  await expect(table).toHaveAttribute("data-step", "full");
  // Dragging the handle through every step reports no resize loop to the page.
  const loops = await page.evaluate(() => {
    const seen: string[] = [];
    window.addEventListener("error", (event) => seen.push(event.message));
    (window as unknown as { loops: string[] }).loops = seen;
    return seen.length;
  });
  const grip = (await handle.boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  for (let step = 1; step <= 30; step++) {
    await page.mouse.move(grip.x + grip.width / 2 - step * 12, grip.y + grip.height / 2);
  }
  await page.mouse.up();
  await expect(table).toHaveAttribute("data-step", "tight");
  expect(await page.evaluate(() => (window as unknown as { loops: string[] }).loops.length)).toBe(
    loops,
  );
});

test("an editable code block colours what is typed, keeps the text on its colours, and lets Tab go", async ({
  page,
  frame,
  open,
  playground,
}) => {
  await open("code-block");
  await playground.set("editable", true);
  const input = frame.getByRole("textbox", { name: "national-insurance.tsx" });
  const code = frame.locator(".x-govuk-ui-code-block-code");
  await expect(code).toHaveAttribute("aria-hidden", "true");
  // The region is not a Tab stop of its own. The text box is.
  await expect(frame.getByRole("region")).toHaveCount(0);
  await input.focus();
  await input.evaluate((element: HTMLTextAreaElement) => element.setSelectionRange(0, 0));
  await page.keyboard.type("const service = 'Apply';\n");
  await expect(code.locator(".x-govuk-ui-code-line").first()).toContainText("const service");
  await expect(code.locator(".x-govuk-ui-code-keyword").first()).toHaveText("const");
  await expect(code.locator(".x-govuk-ui-code-line-number")).toHaveCount(
    (await input.inputValue()).split("\n").length,
  );
  // The text box is exactly as big as the code, and never scrolls by itself, even when typing at
  // the end of the longest line, past the region's edge.
  const end = await input.evaluate((element: HTMLTextAreaElement) => {
    const at = element.value.indexOf(' name="nino"');
    element.setSelectionRange(at, at);
    return at;
  });
  expect(end).toBeGreaterThan(0);
  await page.keyboard.type(' autoComplete="off" spellCheck={false}');
  const sizes = await input.evaluate((element) => {
    const pre = element.previousElementSibling!.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    return {
      scrolled: element.scrollLeft + element.scrollTop,
      overflows:
        element.scrollWidth > element.clientWidth || element.scrollHeight > element.clientHeight,
      width: Math.abs(pre.width - box.width),
      height: Math.abs(pre.height - box.height),
    };
  });
  expect(sizes).toEqual({ scrolled: 0, overflows: false, width: 0, height: 0 });
  // Tab moves on to the next control, as it does from any text box.
  await page.keyboard.press("Tab");
  await expect(input).not.toBeFocused();
  // Read-only again, the block shows the code as it was typed.
  await playground.set("editable", false);
  await expect(code).not.toHaveAttribute("aria-hidden");
  await expect(code).toContainText("spellCheck={false}");
});

test("a code block wraps its lines where its text box does, and scrolls inside at its most rows", async ({
  page,
  frame,
  open,
  playground,
}) => {
  await open("code-block");
  await playground.set("language", "HTML");
  await playground.set("editable", true);
  await playground.set("wrap", true);
  const input = frame.getByRole("textbox", { name: "national-insurance.html" });
  const viewport = frame.locator(".x-govuk-ui-code-block .x-govuk-ui-scroll-area-viewport");
  // The lines the text box breaks its text into are the lines of coloured code. Its text is as
  // tall as the code, whatever is typed, even a word too long for a line.
  // The text box's height is a whole number of pixels, so the two may differ by less than one. A
  // line broken in another place would make them differ by a line, 23 pixels.
  const lines = () =>
    input.evaluate((element: HTMLTextAreaElement) => {
      const code = element.previousElementSibling!.getBoundingClientRect().height;
      element.style.height = "0px";
      const text = element.scrollHeight;
      element.style.height = "";
      return { apart: Math.abs(text - code) < 1.5, code };
    });
  const wrapped = await lines();
  expect(wrapped.apart).toBe(true);
  await input.evaluate((element: HTMLTextAreaElement) => {
    const at = element.value.indexOf("spellcheck");
    element.setSelectionRange(at, at);
    element.focus();
  });
  await page.keyboard.type(`${"x".repeat(130)} `);
  const typed = await lines();
  expect(typed.apart).toBe(true);
  expect(typed.code).toBeGreaterThan(wrapped.code);
  // Nothing runs past the side, so the block never scrolls sideways.
  expect(await viewport.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
  // With as many rows as its most rows, the block is that many lines tall, and scrolls inside.
  await playground.set("long", true);
  await playground.set("rows", 10);
  await playground.set("maxRows", 10);
  await expect
    .poll(() => viewport.evaluate((element) => Math.round(element.clientHeight)))
    .toBe(Math.round(10 * 13 * 1.75 + 30));
  await viewport.evaluate((element) => element.scrollBy(0, 4000));
  expect(await viewport.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
});

test("a file diff wraps its lines at its width, and scrolls inside at its most rows", async ({
  frame,
  open,
  playground,
}) => {
  await open("file-diff");
  // Narrower than its longest line in any typeface, so it runs past the side until it wraps. At
  // the frame's width, Linux's monospace font fits every line.
  await frame.locator(".x-govuk-ui-file-diff").evaluate((element: HTMLElement) => {
    element.style.width = "320px";
  });
  const viewport = frame.locator(".x-govuk-ui-file-diff .x-govuk-ui-scroll-area-viewport");
  const beyond = () => viewport.evaluate((element) => element.scrollWidth - element.clientWidth);
  expect(await beyond()).toBeGreaterThan(0);
  await playground.set("wrap", true);
  await expect.poll(beyond).toBe(0);
  // A wrapped line's code starts beside its numbers and sign on every line it takes.
  const code = frame.locator(".x-govuk-ui-diff-line[data-kind='add'] .x-govuk-ui-diff-code");
  const rects = await code
    .first()
    .evaluate((element) => [...element.getClientRects()].map((rect) => Math.round(rect.left)));
  expect(new Set(rects).size).toBe(1);
  await playground.set("long", true);
  await playground.set("maxRows", 12);
  await expect
    .poll(() => viewport.evaluate((element) => Math.round(element.clientHeight)))
    .toBe(Math.round(12 * 13 * 1.75 + 12));
  await viewport.evaluate((element) => element.scrollBy(0, 4000));
  expect(await viewport.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
});

test("a timeline highlights a run of events, loads earlier ones beneath and takes new ones above", async ({
  page,
  frame,
  open,
}) => {
  await open("timeline");
  const items = frame.locator(".x-govuk-ui-timeline-item");
  /**
   * For each event, whether it is highlighted, and the colours of the rail above and below its
   * tick. Also how long its dashes are, and how long the way is to the next tick.
   */
  const rail = () =>
    items.evaluateAll((all) =>
      all.map((item) => {
        const event = item.querySelector(".x-govuk-ui-timeline-event");
        const dashes = event && getComputedStyle(event, "::before");
        // Without dashes, the event's `::before` has no content. Engines write that as none or normal.
        const drawn = dashes && !/^(?:none|normal)$/u.test(dashes.content);
        const length = drawn ? Number.parseFloat(dashes.height) : 0;
        return {
          highlighted: item.hasAttribute("data-highlighted"),
          above: getComputedStyle(item, "::before").backgroundColor,
          aboveDashed: getComputedStyle(item, "::before").backgroundImage.includes("gradient"),
          below: getComputedStyle(item, "::after").backgroundColor,
          dashes: length,
          way: item.getBoundingClientRect().height,
        };
      }),
    );
  // The two events since users last looked are highlighted, and screen readers hear that they are
  // new. The rail is blue between them. Below them, blue dashes run over the grey the whole way to
  // the next tick: the highlighted event draws them from its tick to its foot, and the 13 pixels
  // of rail above the next tick draw the rest.
  const [first, second, third] = await rail();
  expect([first?.highlighted, second?.highlighted, third?.highlighted]).toEqual([
    true,
    true,
    false,
  ]);
  expect(second?.above).toBe(first?.below);
  expect(second?.below).not.toBe(second?.above);
  expect(third?.above).toBe(second?.below);
  expect([first?.dashes, third?.dashes]).toEqual([0, 0]);
  expect(Math.abs((second?.dashes ?? 0) + 13 - (second?.way ?? 0))).toBeLessThanOrEqual(1);
  expect([first?.aboveDashed, second?.aboveDashed, third?.aboveDashed]).toEqual([
    false,
    false,
    true,
  ]);
  await expect(frame.getByRole("heading", { level: 3 }).first()).toHaveAccessibleName(
    "New: Application approved",
  );
  // The button keeps focus while the earlier events load. Focus then moves to the first of them,
  // with the button still beneath for more. They open quietly, as history users asked for.
  const more = frame.getByRole("button", { name: "Show earlier events" });
  await more.focus();
  await page.keyboard.press("Enter");
  await expect(more).toHaveAttribute("aria-busy", "true");
  await expect(more).toBeFocused();
  await expect(frame.getByRole("heading", { name: "Documents posted" })).toBeFocused();
  await expect(items).toHaveCount(6);
  await expect(frame.locator("[data-sound-enter]")).toHaveCount(0);
  // The last earlier event takes the button away, and focus still moves to it.
  await more.focus();
  await page.keyboard.press("Enter");
  await expect(frame.getByRole("heading", { name: "Eligibility checked" })).toBeFocused();
  await expect(items).toHaveCount(7);
  await expect(more).toHaveCount(0);
  // A new event arrives above the others, highlighted with them, and plays its sound.
  await frame.getByRole("button", { name: "Add the next update" }).click();
  await expect(frame.getByRole("heading", { level: 3 }).first()).toHaveAccessibleName(
    "New: Passport sent",
  );
  await expect(frame.locator("time").first()).toHaveText("14 March 2026 at 9am");
  await expect(items.first()).toHaveAttribute("data-sound-enter", "notification");
  const [arrived, latest] = await rail();
  expect(arrived?.highlighted).toBe(true);
  expect(arrived?.below).toBe(latest?.above);
  expect(latest?.above).toBe(first?.below);
  // Above a highlighted event beneath a plain one, the dashes count down from the plain tick, the
  // whole way to the foot of the plain event. The rail above the highlighted tick is blue, and the
  // last dash runs into it. The test highlights the fifth event alone, as a service may.
  await items.evaluateAll((all) => {
    for (const [index, item] of all.entries()) {
      item.toggleAttribute("data-highlighted", index === 4);
    }
  });
  const join = await items.evaluateAll((all) => {
    const [plain, highlighted] = [all[3], all[4]];
    const event = plain?.querySelector(".x-govuk-ui-timeline-event");
    const dashes = event && getComputedStyle(event, "::before");
    const above = highlighted && getComputedStyle(highlighted, "::before");
    const rail = highlighted && getComputedStyle(highlighted, "::after");
    return {
      dashes: Number.parseFloat(dashes?.height ?? "0"),
      top: dashes?.top,
      way: plain?.getBoundingClientRect().height ?? 0,
      above: above && [above.backgroundColor, above.backgroundImage],
      tick:
        highlighted &&
        getComputedStyle(highlighted.querySelector(".x-govuk-ui-timeline-event")!, "::after")
          .backgroundColor,
      rail: rail?.backgroundColor,
    };
  });
  expect(join.top).toBe("13px");
  expect(Math.abs(join.dashes + 13 - join.way)).toBeLessThanOrEqual(1);
  expect(join.above).toEqual([join.tick, "none"]);
  expect(join.above?.[0]).not.toBe(join.rail);
  // Starting again takes the added events away from the top, and the earlier ones from the foot.
  // They fade as they close, and at once the first event that stays has no rail above its tick,
  // which would reach into the space the leaving events give up.
  await frame.getByRole("button", { name: "Add the next update" }).click();
  await frame.getByRole("button", { name: "Start again" }).click();
  const leaving = frame.locator(".x-govuk-ui-timeline-item[data-leaving]");
  await expect(leaving).toHaveCount(6);
  const stays = frame.locator(".x-govuk-ui-timeline-item:not([data-leaving])").first();
  await expect(stays).toContainText("Application approved");
  expect(await stays.evaluate((item) => getComputedStyle(item, "::before").display)).toBe("none");
  await expect(leaving).toHaveCount(0);
  await expect(items).toHaveCount(3);
});

test("a relative time writes the time from now and keeps itself up to date", async ({
  page,
  frame,
  open,
}) => {
  await page.clock.install();
  await open("relative-time");
  const times = frame.locator("time");
  await expect(times).toHaveText(["3 hours ago", "1 week ago", "in 5 days"]);
  await expect(times.first()).toHaveAttribute("title", / at \d/u);
  // An hour on, the clock has ticked, and the first time has moved on with it.
  await page.clock.runFor("01:00:00");
  await expect(times.first()).toHaveText("4 hours ago");
});

test("chips link to their pages, named once, and the count of the rest is not a stop", async ({
  page,
  frame,
  open,
  browserName,
}) => {
  // WebKit on a Mac reaches links with Alt and Tab, as Safari does.
  const tab = browserName === "webkit" ? "Alt+Tab" : "Tab";
  await open("record-chip");
  const company = frame.getByRole("link", { name: "Tamar Valley Foundry", exact: true });
  await expect(company).toHaveAttribute("href", "#tamar-valley-foundry");
  const contacts = frame.getByRole("list", { name: "Contacts at Tamar Valley Foundry" });
  await expect(contacts.getByRole("listitem")).toHaveCount(4);
  await expect(contacts.getByRole("listitem").last()).toHaveText(/^\+2\s*and 2 more$/u);
  // Tab goes from the company through each contact, and past the count, which is not a link.
  await company.focus();
  await expect(company).toHaveCSS("outline-style", "solid");
  for (const name of ["Henry Campbell-Bannerman", "Arthur Balfour", "Lord Salisbury"]) {
    await page.keyboard.press(tab);
    await expect(frame.getByRole("link", { name, exact: true })).toBeFocused();
  }
  await page.keyboard.press(tab);
  await expect(contacts.locator(":focus")).toHaveCount(0);
});

test("a selection bar floats over a table's rows, which make room for it, and gives focus back", async ({
  page,
  frame,
  open,
  browserName,
}) => {
  await open("selection-bar");
  const table = frame.locator(".x-govuk-ui-data-table");
  const viewport = table.locator(".x-govuk-ui-scroll-area-viewport");
  const bar = frame.getByRole("region", { name: "Selection" });
  await expect(bar).toContainText("1 selected");
  // The bar floats over the rows, 8px above the foot, whose count stays in view. The table keeps
  // its height as the bar comes and goes, so nothing moves.
  const box = await table.boundingBox();
  await bar.evaluate((element) =>
    Promise.all(element.getAnimations().map((each) => each.finished)),
  );
  const [barBox, footBox] = await Promise.all([
    bar.boundingBox(),
    table.locator("tfoot td").first().boundingBox(),
  ]);
  expect(barBox!.y + barBox!.height).toBeCloseTo(footBox!.y - 8, 0);
  await expect(table.locator("tfoot")).toContainText("8 applications");
  // A row that takes focus from the keyboard scrolls clear of the bar. RF-2045, the fifth of the
  // five rows in view, is beneath it until then. It is chosen from the keyboard, because WebKit
  // on a Mac does not focus a checkbox that is clicked, as Safari does not.
  const fifth = frame.getByRole("checkbox", { name: "Select RF-2045" });
  const clear = async (row: string) => {
    const [rowBox, above] = await Promise.all([
      frame.getByRole("row", { name: new RegExp(row, "u") }).boundingBox(),
      bar.boundingBox(),
    ]);
    return rowBox!.y + rowBox!.height <= above!.y;
  };
  expect(await clear("RF-2045")).toBe(false);
  await frame.getByRole("checkbox", { name: "Select RF-2044" }).focus();
  await page.keyboard.press(browserName === "webkit" ? "Alt+Tab" : "Tab");
  await expect(fifth).toBeFocused();
  await expect.poll(() => clear("RF-2045")).toBe(true);
  // Choosing it counts it, for screen readers too.
  await page.keyboard.press("Space");
  await expect(frame.getByRole("status").filter({ hasText: "selected" })).toHaveText("2 selected");
  // The last row scrolls clear of the bar too, into the room the rows leave beneath them.
  await viewport.evaluate((element) => element.scrollTo({ top: element.scrollHeight }));
  await expect.poll(() => clear("RF-2048")).toBe(true);
  // An action that clears the selection takes the bar away, and focus goes back to the row. The
  // table is as it was.
  await bar.getByRole("button", { name: "Approve" }).focus();
  await page.keyboard.press("Enter");
  await expect(bar).toBeHidden();
  await expect(fifth).toBeFocused();
  await expect(frame.getByRole("row", { name: /RF-2045/u })).toContainText("Approved");
  expect(await table.boundingBox()).toEqual(box);
  await expect(table.locator(".x-govuk-ui-data-table-room")).toHaveCount(0);
  // The × clears it too.
  await page.keyboard.press("Space");
  await expect(bar).toBeVisible();
  expect(await table.boundingBox()).toEqual(box);
  await bar.getByRole("button", { name: "Clear selection" }).focus();
  await page.keyboard.press("Enter");
  await expect(bar).toBeHidden();
  await expect(fifth).toBeFocused();
  await expect(fifth).not.toBeChecked();
  // An action from the bar's menu takes the bar away too, and focus still goes back to the row,
  // not to the page, as the menu gives it back to its button, which has gone from view.
  await page.keyboard.press("Space");
  await bar.getByRole("button", { name: "More" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Ask for evidence" })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(bar).toBeHidden();
  await expect(frame.getByRole("row", { name: /RF-2045/u })).toContainText("Evidence asked for");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(fifth).toBeFocused();
});

test("a board's card moves up, down or to another stage from its menu, keeps focus, and says where", async ({
  page,
  frame,
  open,
}) => {
  await open("board");
  const meeting = frame.getByRole("group", { name: /^Meeting held/u });
  const agreement = frame.getByRole("group", { name: /^Agreement drafted/u });
  await expect(meeting.getByRole("listitem")).toHaveCount(2);
  // From the keyboard, the card's menu moves it down its stage, as the first, or to another.
  const menu = meeting.getByRole("button", { name: "Move Tamar Valley Foundry" });
  await menu.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem")).toHaveText([
    "Move down",
    "Move to Introduced",
    "Move to Checks done",
    "Move to Agreement drafted",
    "Move to Live",
  ]);
  await page.getByRole("menuitem", { name: "Move down" }).click();
  // Moved down, it is second, its menu keeps focus, and screen readers hear its place.
  await expect(meeting.locator(".x-govuk-ui-board-card strong")).toHaveText([
    "Cotswold Glassworks",
    "Tamar Valley Foundry",
  ]);
  await expect(menu).toBeFocused();
  await expect(frame.getByRole("status")).toHaveText(
    "Tamar Valley Foundry moved to Meeting held, 2 of 2",
  );
  // As the last, it moves up, and not down.
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem").first()).toHaveText("Move up");
  await expect(page.getByRole("menuitem", { name: "Move down" })).toHaveCount(0);
  await page.getByRole("menuitem", { name: "Move to Agreement drafted" }).click();
  // In another stage, it goes to the foot, its menu has focus, and screen readers hear where.
  await expect(meeting.getByRole("listitem")).toHaveCount(1);
  await expect(agreement.locator(".x-govuk-ui-board-card strong")).toHaveText([
    "Pennine Oat Mills",
    "Tamar Valley Foundry",
  ]);
  await expect(agreement.getByRole("button", { name: "Move Tamar Valley Foundry" })).toBeFocused();
  await expect(frame.getByRole("status")).toHaveText(
    "Tamar Valley Foundry moved to Agreement drafted, 2 of 2",
  );
  // A stage's name says how many cards it has.
  await expect(agreement).toHaveAccessibleName("Agreement drafted 2 cards");
  // The stages scroll sideways in a Scroll area, and a card's menu that takes focus comes into
  // view.
  const viewport = frame.locator(".x-govuk-ui-board-scroll > .x-govuk-ui-scroll-area-viewport");
  expect(await viewport.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(
    true,
  );
  await frame.getByRole("button", { name: "Move Mersey Tool Hire" }).focus();
  await expect.poll(() => viewport.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
});

test("a card that a service moves late takes focus only from no one, and a refused move is never said", async ({
  page,
  openCase,
}) => {
  await openCase("board-answers");
  const answer = page.getByRole("button", { name: "Service answers" });
  const said = page.locator(".x-govuk-ui-board > [role=status]");
  const checked = page.getByRole("group", { name: /^Checked/u });
  const move = async (card: string, to: string) => {
    await page.getByRole("button", { name: `Move ${card}` }).click();
    await page.getByRole("menuitem", { name: `Move to ${to}` }).click();
    await expect(page.getByRole("menu")).toHaveCount(0);
  };
  // Focus waits at the card, and goes with it.
  await move("First", "Checked");
  await expect(said).toBeEmpty();
  await answer.click();
  await expect(said).toHaveText("First moved to Checked, 2 of 2");
  await expect(checked.getByRole("button", { name: "Move First" })).toBeFocused();
  // Users who go on with something else meanwhile are left there.
  await move("Third", "Checked");
  const search = page.getByRole("textbox", { name: "Search" });
  await search.fill("lic");
  await answer.click();
  await expect(said).toHaveText("Third moved to Checked, 3 of 3");
  await expect(search).toBeFocused();
  // The service does not make this move. A colleague's, of the card before it, is not taken for it.
  await move("Third", "Sent");
  const colleague = page.getByRole("button", { name: "A colleague moves Second" });
  await colleague.press("Enter");
  await expect(checked.getByRole("listitem")).toHaveText(["Fourth", "First", "Third", "Second"]);
  await expect(said).toHaveText("Third moved to Checked, 3 of 3");
  await expect(colleague).toBeFocused();
});

test("a card picked up again as it glides back drags as at first", async ({
  page,
  frame,
  open,
}) => {
  await open("board");
  const board = frame.locator(".x-govuk-ui-board");
  const card = frame.locator(".x-govuk-ui-board-card", { hasText: "Fenland Seed Company" });
  const ghost = page.locator(".x-govuk-ui-board-ghost");
  const box = (await card.locator("strong").boundingBox())!;
  const pickUp = async () => {
    await page.mouse.move(box.x + 10, box.y + 5);
    await page.mouse.down();
    await page.mouse.move(box.x + 20, box.y + 9, { steps: 3 });
  };
  await pickUp();
  await page.mouse.move(box.x + 300, box.y + 60, { steps: 3 });
  // Put back with Escape, it glides to its place. It is picked up again part of the way.
  await page.keyboard.press("Escape");
  await page.mouse.up();
  // A press that drags nothing comes between, and changes nothing.
  await page.mouse.click(box.x + 10, box.y + 5);
  await pickUp();
  await expect(ghost).toHaveCount(1);
  // The first drag would have ended within 400ms.
  await page.evaluate(() => new Promise((done) => setTimeout(done, 450)));
  await expect(card).toHaveAttribute("data-dragging", "");
  await expect(board).toHaveAttribute("data-sorting", "");
  await expect(ghost).toHaveCount(1);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(ghost).toHaveCount(0);
  await expect(card).not.toHaveAttribute("data-dragging");
  await expect(board).not.toHaveAttribute("data-sorting");
});

test("a board fills the preview, and its cards drag between others, in a stage or another, back with Escape, and past its edge", async ({
  page,
  frame,
  open,
}) => {
  await open("board");
  const board = frame.locator(".x-govuk-ui-board");
  const viewport = frame.locator(".x-govuk-ui-board-scroll > .x-govuk-ui-scroll-area-viewport");
  const introduced = frame.getByRole("group", { name: /^Introduced/u });
  const meeting = frame.getByRole("group", { name: /^Meeting held/u });
  const checks = frame.getByRole("group", { name: /^Checks done/u });
  // Given the preview's height, the stages reach the board's foot, whatever their cards.
  const foot = async (locator: typeof board) =>
    locator.evaluate((element) => Math.round(element.getBoundingClientRect().bottom));
  expect((await foot(board)) - (await foot(meeting))).toBeLessThan(24);
  expect(await foot(introduced)).toBe(await foot(meeting));
  const centre = async (locator: typeof board) => {
    const box = (await locator.boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const grab = async (name: string) => {
    // A card drags by its words, not its menu.
    const words = frame.locator(".x-govuk-ui-board-card", { hasText: name }).locator("strong");
    const from = await centre(words);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 10, from.y + 4, { steps: 3 });
  };
  // The copy is above the page, outside the preview.
  const ghost = page.locator(".x-govuk-ui-board-ghost");
  // How far each card of a stage is moving aside, by the transform it glides to, to a tenth of a
  // pixel, as engines lay out to fractions of one.
  const aside = (stage: typeof board) =>
    stage.locator(".x-govuk-ui-board-card").evaluateAll((all) =>
      all.map((each) => {
        const { transform } = (each as HTMLElement).style;
        return transform ? Math.round(new DOMMatrix(transform).f * 10) / 10 : 0;
      }),
    );
  const names = (stage: typeof board) => stage.locator(".x-govuk-ui-board-card strong");
  // Dragged, a copy follows the pointer. Over another stage, between two cards, the stage is
  // outlined, the card below makes way, and in the stage it left, the cards after it close its
  // space. Dropped there, it takes that place, and screen readers hear where it went, with focus
  // left where the pointer had it. The cards are then at rest.
  await grab("Kittiwake Software");
  const card = introduced.locator(".x-govuk-ui-board-card", { hasText: "Kittiwake Software" });
  await expect(card).toHaveAttribute("data-dragging", "");
  await expect(ghost).toHaveCount(1);
  const tamar = (await meeting.locator(".x-govuk-ui-board-card").first().boundingBox())!;
  await page.mouse.move(tamar.x + tamar.width / 2, tamar.y + tamar.height - 4, { steps: 8 });
  await expect(meeting).toHaveAttribute("data-over", "");
  await expect.poll(() => aside(meeting)).toEqual([0, expect.any(Number)]);
  const [, room] = await aside(meeting);
  expect(room).toBeGreaterThan(40);
  await expect.poll(() => aside(introduced)).toEqual([0, -room!, -room!]);
  await page.mouse.up();
  await expect(names(meeting)).toHaveText([
    "Tamar Valley Foundry",
    "Kittiwake Software",
    "Cotswold Glassworks",
  ]);
  await expect(ghost).toHaveCount(0);
  await expect(meeting).not.toHaveAttribute("data-over");
  await expect(frame.getByRole("status")).toHaveText(
    "Kittiwake Software moved to Meeting held, 2 of 3",
  );
  await expect(meeting.getByRole("button", { name: "Move Kittiwake Software" })).not.toBeFocused();
  expect([...(await aside(meeting)), ...(await aside(introduced))]).toEqual([0, 0, 0, 0, 0]);
  // In its own stage, the faded card goes to the place it would take, as the cards it passes
  // make way. Dropped, it takes that place.
  await grab("Cotswold Glassworks");
  const top = (await meeting.locator(".x-govuk-ui-board-card").first().boundingBox())!;
  await page.mouse.move(top.x + top.width / 2, top.y + 6, { steps: 8 });
  await expect(meeting).not.toHaveAttribute("data-over");
  await expect
    .poll(async () =>
      (await aside(meeting)).map((each, index) => each - [1, 1, -2][index]! * room!),
    )
    .toEqual([0, 0, expect.closeTo(0, 0)]);
  await page.mouse.up();
  await expect(names(meeting)).toHaveText([
    "Cotswold Glassworks",
    "Tamar Valley Foundry",
    "Kittiwake Software",
  ]);
  await expect(frame.getByRole("status")).toHaveText(
    "Cotswold Glassworks moved to Meeting held, 1 of 3",
  );
  // Where a card would drop follows the card, not the pointer. Held by its foot, it passes the
  // card below once it is more than half over it, and goes back once it is less, as it would
  // held anywhere.
  const held = (await meeting.locator(".x-govuk-ui-board-card").first().boundingBox())!;
  const by = { x: held.x + held.width / 3, y: held.y + held.height - 6 };
  await page.mouse.move(by.x, by.y);
  await page.mouse.down();
  await page.mouse.move(by.x, by.y + 6, { steps: 3 });
  await page.mouse.move(by.x, by.y + room! * 0.4, { steps: 4 });
  await expect.poll(() => aside(meeting)).toEqual([0, 0, 0]);
  await page.mouse.move(by.x, by.y + room! * 0.6, { steps: 4 });
  await expect.poll(() => aside(meeting)).toEqual([room, -room!, 0]);
  await page.mouse.move(by.x, by.y + room! * 0.4, { steps: 4 });
  await expect.poll(() => aside(meeting)).toEqual([0, 0, 0]);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  // Escape puts a dragged card back, as the cards that made way go back, and the drop that
  // follows moves nothing.
  await grab("Fenland Seed Company");
  const over = await centre(checks);
  await page.mouse.move(over.x, over.y, { steps: 8 });
  await expect(checks).toHaveAttribute("data-over", "");
  await page.keyboard.press("Escape");
  await expect(checks).not.toHaveAttribute("data-over");
  await expect(ghost).toHaveCount(0);
  await page.mouse.up();
  await expect(introduced).toContainText("Fenland Seed Company");
  await expect(checks.getByRole("listitem")).toHaveCount(2);
  await expect
    .poll(async () => [...(await aside(introduced)), ...(await aside(checks))])
    .toEqual([0, 0, 0, 0]);
  // Held near the board's right edge, a card scrolls the stages to the last, and drops there.
  await grab("Solway Wind Services");
  const area = (await viewport.boundingBox())!;
  await page.mouse.move(area.x + area.width - 8, area.y + area.height / 2, { steps: 10 });
  await expect
    .poll(() =>
      viewport.evaluate(
        (element) => element.scrollLeft + element.clientWidth >= element.scrollWidth - 1,
      ),
    )
    .toBe(true);
  const live = frame.getByRole("group", { name: /^Live/u });
  await expect(live).toHaveAttribute("data-over", "");
  await page.mouse.up();
  await expect(live).toContainText("Solway Wind Services");
});

test("a row of stats that is not full keeps its keyline across the whole grid", async ({
  page,
  frame,
  open,
}) => {
  // At this width the four stats sit three across, so the fourth is alone in its row.
  await page.setViewportSize({ width: 1280, height: 900 });
  await open("stat");
  const stats = frame.locator(".x-govuk-ui-stats-row > .x-govuk-ui-stat");
  await expect(stats).toHaveCount(4);
  const last = await stats.last().evaluate((stat) => {
    const others = [...(stat.parentElement?.children ?? [])].slice(0, -1);
    const box = stat.getBoundingClientRect();
    const grid = stat.closest(".x-govuk-ui-stats-grid")!.getBoundingClientRect();
    const line = getComputedStyle(stat, "::after");
    return {
      alone: others.every((other) => other.getBoundingClientRect().top < box.top),
      own: box.right < grid.right,
      reaches: box.right + Number.parseFloat(line.width) >= grid.right,
      matches: line.borderTop === getComputedStyle(stat).borderTop,
    };
  });
  expect(last).toEqual({ alone: true, own: true, reaches: true, matches: true });
  // The first column lines up with the headline and has no keyline beside it, whichever way the
  // page reads. The keyline is at the side where reading starts, which the grid's box clips.
  for (const direction of ["ltr", "rtl"]) {
    const first = await stats.last().evaluate((stat, dir) => {
      const figure = stat.closest<HTMLElement>(".x-govuk-ui-stats")!;
      figure.dir = dir;
      const start = (box: DOMRect) => (dir === "rtl" ? -box.right : box.left);
      const grid = stat.closest(".x-govuk-ui-stats-grid")!.getBoundingClientRect();
      const style = getComputedStyle(stat);
      return {
        words: start(stat.querySelector("dl")!.getBoundingClientRect()) - start(grid),
        clipped: start(stat.getBoundingClientRect()) < start(grid),
        inside: dir === "rtl" ? style.borderLeftWidth : style.borderRightWidth,
      };
    }, direction);
    expect(first.words).toBeCloseTo(0, 0);
    expect(first).toMatchObject({ clipped: true, inside: "0px" });
  }
  // The part of the line beyond the grid is clipped, so the preview does not scroll sideways.
  expect(
    await frame
      .locator(".x-govuk-ui-scroll-area-viewport")
      .first()
      .evaluate((view) => view.scrollWidth - view.clientWidth),
  ).toBe(0);
});

test("an avatar group lifts the avatar under the pointer most, and its neighbours less", async ({
  page,
  frame,
  open,
}) => {
  await open("avatar");
  const avatars = frame.locator(".x-govuk-ui-avatar-group > .x-govuk-ui-avatar");
  await avatars.nth(1).hover();
  const lifts = () =>
    avatars.evaluateAll((elements) =>
      elements.map((element) => {
        const matrix = new DOMMatrix(getComputedStyle(element).transform);
        return { y: Math.round(matrix.f * 100) / 100, scale: Math.round(matrix.a * 100) / 100 };
      }),
    );
  await expect.poll(lifts).toEqual([
    { y: -1.8, scale: 1 },
    { y: -4, scale: 1.05 },
    { y: -1.8, scale: 1 },
    { y: -0.81, scale: 1 },
    { y: -0.36, scale: 1 },
  ]);
  // As the pointer leaves, they settle back into line.
  await page.mouse.move(0, 0);
  await expect
    .poll(async () => (await lifts()).every(({ y, scale }) => y === 0 && scale === 1))
    .toBe(true);
});
