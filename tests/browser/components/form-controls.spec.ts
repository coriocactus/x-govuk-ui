import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { confirmComposition, expect, test } from "../fixtures";

test("an input shows its error, keeps focus with the keyboard and sends", async ({
  page,
  frame,
  open,
  browserName,
}) => {
  await open("input");
  const input = frame.getByRole("textbox", { name: "Email address" });
  await input.fill("wrong");
  await frame.getByRole("button", { name: "Continue" }).click();
  await expect(frame.getByRole("alert")).toContainText(
    "Enter an email address in the correct format.",
  );
  await expect(input).toBeFocused();
  await expect(input).toHaveAttribute("aria-describedby", "email-hint email-error");
  await input.fill("alex@example.com");
  // Safari's Tab skips buttons unless "Press Tab to highlight each item" is on, so WebKit
  // focuses the button directly.
  if (browserName === "webkit") {
    await frame.getByRole("button", { name: "Continue" }).focus();
  } else {
    await input.press("Tab");
  }
  await expect(frame.getByRole("button", { name: "Continue" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(frame.getByRole("status")).toContainText("No information was sent.");
});

test("a password input shows and hides its password, with its strength beneath", async ({
  frame,
  open,
  playground,
}) => {
  await open("input");
  await playground.set("password", "Password with strength");
  const field = frame.getByLabel("Create a password");
  await field.fill("Tr4velling-light");
  await expect(field).toHaveAttribute("type", "password");
  await frame.getByRole("button", { name: "Show password" }).click();
  await expect(field).toHaveAttribute("type", "text");
  await expect(frame.getByText("Password strength: Strong")).toBeVisible();
  await frame.getByRole("button", { name: "Hide password" }).click();
  await expect(field).toHaveAttribute("type", "password");
});

test("a textarea counts its characters", async ({ frame, open }) => {
  await open("textarea");
  await frame.getByRole("textbox").fill("x".repeat(205));
  await expect(frame.locator(".x-govuk-ui-character-count")).toHaveText(
    "You have 5 characters too many",
  );
});

/**
 * A frame, for the browser to tell the editor about a selection just set. WebKit reports it at its
 * next frame, and a key pressed before then would go to the previous selection.
 */
const settled = (document: Locator) =>
  document.evaluate(
    () => new Promise<void>((done) => requestAnimationFrame(() => setTimeout(done, 0))),
  );

/** Selects a run of text inside an element of the document, as a user dragging would. */
async function selectText(document: Locator, selector: string, from: number, to: number, nth = 0) {
  await document.evaluate(
    (element, [selector, from, to, nth]) => {
      const host = element.querySelectorAll(selector as string)[nth as number]!;
      const text = window.document.createTreeWalker(host, NodeFilter.SHOW_TEXT).nextNode()!;
      const range = window.document.createRange();
      range.setStart(text, from as number);
      range.setEnd(text, to as number);
      const selection = window.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
    },
    [selector, from, to, nth] as const,
  );
  await settled(document);
}

/**
 * Clicks a choice that closes a popup. In the first frame after the popup has gone, it then selects
 * a run of text inside an element of the document. The editor reads a new selection a moment after
 * the browser makes it. Anything else that runs in that frame therefore finds the old selection.
 */
async function chooseThenSelect(
  document: Locator,
  popup: Locator,
  choice: Locator,
  selector: string,
  from: number,
  to: number,
) {
  const popupElement = await popup.elementHandle();
  await Promise.all([
    document.evaluate(
      (element, [popupElement, selector, from, to]) =>
        new Promise<void>((done) => {
          // Each check runs first in its frame, because it was asked for a frame ahead.
          const check = () =>
            requestAnimationFrame(() => {
              if ((popupElement as Element).isConnected) {
                check();
                return;
              }
              const host = element.querySelector(selector as string)!;
              const text = window.document.createTreeWalker(host, NodeFilter.SHOW_TEXT).nextNode()!;
              window.getSelection()!.setBaseAndExtent(text, from as number, text, to as number);
              requestAnimationFrame(() => setTimeout(done, 0));
            });
          check();
        }),
      [popupElement, selector, from, to] as const,
    ),
    choice.click(),
  ]);
}

/** Selects the whole text of an element of the document, across its formatting. */
async function selectWhole(document: Locator, selector: string, nth = 0) {
  await document.evaluate(
    (element, [selector, nth]) => {
      const host = element.querySelectorAll(selector as string)[nth as number]!;
      const walker = window.document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
      const first = walker.nextNode()!;
      let last = first;
      for (let next = walker.nextNode(); next; next = walker.nextNode()) {
        last = next;
      }
      const range = window.document.createRange();
      range.setStart(first, 0);
      range.setEnd(last, last.textContent?.length ?? 0);
      const selection = window.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
    },
    [selector, nth] as const,
  );
  await settled(document);
}

/** Puts the caret at the end of an element of the document. */
async function caretAtEnd(document: Locator, selector: string, nth = 0) {
  await document.evaluate(
    (element, [selector, nth]) => {
      const range = window.document.createRange();
      range.selectNodeContents(element.querySelectorAll(selector as string)[nth as number]!);
      range.collapse(false);
      const selection = window.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
      (element as HTMLElement).focus();
    },
    [selector, nth] as const,
  );
  await settled(document);
}

/**
 * Pastes into the document. Firefox gives a paste event made by a script an empty clipboard. In
 * Firefox, the data is therefore written to the clipboard, and pasted from there.
 */
async function paste(document: Locator, data: Record<string, string>) {
  const page = document.page();
  if (page.context().browser()?.browserType().name() === "firefox") {
    await page.evaluate(async (data) => {
      const parts = Object.entries(data).map(([type, text]) => [type, new Blob([text], { type })]);
      await navigator.clipboard.write([new ClipboardItem(Object.fromEntries(parts))]);
    }, data);
    await page.keyboard.press("ControlOrMeta+v");
    return;
  }
  await document.evaluate((element, data) => {
    const transfer = new DataTransfer();
    for (const [type, text] of Object.entries(data)) {
      transfer.setData(type, text);
    }
    element.dispatchEvent(
      new ClipboardEvent("paste", { clipboardData: transfer, bubbles: true, cancelable: true }),
    );
  }, data);
}

/** A file to drop, with its content as base64. */
type DroppedFile = { name: string; type: string; base64: string };

/**
 * Drops data, and any files, at the end of an element of the document. The editor takes files, and
 * Lexical takes a drag from an editor, as they are dropped. The browser puts anything else in, such
 * as HTML from another page, with an `insertFromDrop` at the drop point. It sends none after a drop
 * made by a script, so here the caret goes to the drop point, and the `insertFromDrop` is sent as
 * the browser would send it.
 */
async function drop(
  document: Locator,
  data: Record<string, string>,
  selector: string,
  nth = 0,
  files: DroppedFile[] = [],
) {
  const taken = await document.evaluate(
    (element, [data, selector, nth, files]) => {
      const host = element.querySelectorAll(selector as string)[nth as number]!;
      const walker = window.document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
      let text = walker.nextNode() as Text;
      for (let next = walker.nextNode(); next; next = walker.nextNode()) {
        text = next as Text;
      }
      const range = window.document.createRange();
      range.setStart(text, text.length - 1);
      range.setEnd(text, text.length);
      const { right, top, height } = range.getBoundingClientRect();
      const transfer = new DataTransfer();
      for (const [type, value] of Object.entries(data as Record<string, string>)) {
        transfer.setData(type, value);
      }
      for (const { name, type, base64 } of files as DroppedFile[]) {
        const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
        transfer.items.add(new File([bytes], name, { type }));
      }
      const event = new DragEvent("drop", {
        dataTransfer: transfer,
        clientX: right - 1,
        clientY: top + height / 2,
        bubbles: true,
        cancelable: true,
      });
      text.parentElement!.dispatchEvent(event);
      return event.defaultPrevented;
    },
    [data, selector, nth, files] as const,
  );
  if (taken) {
    return;
  }
  await caretAtEnd(document, selector, nth);
  await document.evaluate((element, data) => {
    const transfer = new DataTransfer();
    for (const [type, value] of Object.entries(data)) {
      transfer.setData(type, value);
    }
    const event = new InputEvent("beforeinput", {
      inputType: "insertFromDrop",
      bubbles: true,
      cancelable: true,
    });
    // WebKit leaves out a dataTransfer given to the InputEvent, so it is set on the event.
    Object.defineProperty(event, "dataTransfer", { value: transfer });
    element.dispatchEvent(event);
  }, data);
}

/**
 * Replaces the editor's document with HTML, written in its source as a user would write it. Closing
 * the source gives focus back to the document a frame later, with the editor's own selection. On
 * Linux, WebKit leaves focus on the Source button when a script sets a selection, so a selection
 * set before then would give way to the editor's.
 */
async function writeSource(frame: Locator, html: string) {
  const toolbar = frame.getByRole("toolbar", { name: "Formatting" });
  await toolbar.getByRole("button", { name: "Source" }).click();
  await frame
    .getByRole("textbox", { name: "Notes for the caseworker The document's source" })
    .fill(html);
  await toolbar.getByRole("button", { name: "Source" }).click();
  await expect(frame.getByRole("textbox", { name: "Notes for the caseworker" })).toBeFocused();
}

test("the editor formats as Lexxy's toolbar and Markdown shortcuts say, and writes HTML", async ({
  page,
  frame,
  open,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const toolbar = frame.getByRole("toolbar", { name: "Formatting" });
  const written = frame.locator('input[name="notes"]');
  await expect(toolbar.getByRole("button", { name: "Undo" })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  // Bold from the toolbar, which returns the caret to the document, and a bullet from Markdown.
  await caretAtEnd(document, "p", 1);
  await toolbar.getByRole("button", { name: "Bold" }).click();
  await expect(toolbar.getByRole("button", { name: "Bold" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(document).toBeFocused();
  await page.keyboard.type(" Urgent.");
  await expect(written).toHaveValue(/by Friday\.<(?:b|strong)> Urgent\.<\/(?:b|strong)><\/p>$/u);
  // What was typed is its own step to undo and redo, and the selection's moves are not part of it.
  await page.keyboard.press("ControlOrMeta+z");
  await expect(written).toHaveValue(/by Friday\.<\/p>$/u);
  await expect(toolbar.getByRole("button", { name: "Redo" })).toBeEnabled();
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(written).toHaveValue(/by Friday\.<(?:b|strong)> Urgent\.<\/(?:b|strong)><\/p>$/u);
  await expect(toolbar.getByRole("button", { name: "Redo" })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await toolbar.getByRole("button", { name: "Bold" }).click();
  await page.keyboard.press("Enter");
  await page.keyboard.type("- A bullet");
  await expect(written).toHaveValue(/<ul><li>A bullet<\/li><\/ul>$/u);
  await expect(toolbar.getByRole("button", { name: "Bulleted list" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(toolbar.getByRole("button", { name: "Undo" })).toBeEnabled();
  // The toolbar is one Tab stop, with the arrow keys moving along it.
  await toolbar.getByRole("button", { name: "Bold" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(toolbar.getByRole("button", { name: "Italic" })).toBeFocused();
  // Bold text made italic too is drawn as both, though Lexical draws it as one strong element.
  await selectText(document, "strong", 0, 9);
  await page.keyboard.press("ControlOrMeta+i");
  await expect(document.locator("strong").first()).toHaveCSS("font-style", "italic");
  await expect(written).toHaveValue(/<i><strong>confirmed<\/strong><\/i>/u);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(written).toHaveValue(/applicant <strong>confirmed<\/strong>/u);
  // The formatting menu makes the line one of the editor's headings, and returns the caret.
  await caretAtEnd(document, "p", 0);
  await toolbar.getByRole("button", { name: "Text formatting" }).click();
  await page.getByRole("menuitemradio", { name: "Medium heading" }).click();
  await expect(written).toHaveValue(/<h3>The applicant <strong>confirmed<\/strong>/u);
  await expect(document).toBeFocused();
  await toolbar.getByRole("button", { name: "Text formatting" }).click();
  await expect(page.getByRole("menuitemradio", { name: "Medium heading" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await page.getByRole("menuitemradio", { name: "Normal" }).click();
  await expect(written).toHaveValue(/<p>The applicant <strong>confirmed<\/strong>/u);
  // Colour from GOV.UK's palette, on a mark, written as the hex it was chosen as.
  await selectText(document, "strong", 0, 9);
  await toolbar.getByRole("button", { name: "Colour" }).click();
  await page
    .getByRole("group", { name: "Text colour" })
    .getByRole("button", { name: "Red", exact: true })
    .click();
  await expect(written).toHaveValue(
    /<mark style="color: #ca3535"><strong>confirmed<\/strong><\/mark>/u,
  );
  // Code around words on one line is inline, and a quotation wraps the line the caret is in.
  await selectText(document, "li", 0, 3, 0);
  await toolbar.getByRole("button", { name: "Code", exact: true }).click();
  await expect(written).toHaveValue(/<li><code>the<\/code> <a/u);
  await caretAtEnd(document, "p", 1);
  await toolbar.getByRole("button", { name: "Quotation" }).click();
  await expect(written).toHaveValue(/<blockquote><p>In order to process/u);
  await expect(toolbar.getByRole("button", { name: "Quotation" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  // Markdown closed around words as it is typed formats them. It is typed after the list, because a
  // line after the quotation would carry on the bold of its last words.
  await caretAtEnd(document, "li", 2);
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Say **this** and `that` ");
  await expect(written).toHaveValue(
    /<p>Say <(?:b|strong)>this<\/(?:b|strong)> and <code>that<\/code> <\/p>/u,
  );
});

test("the editor makes and changes links in a popover, and shows a link's address and tools under it", async ({
  page,
  frame,
  open,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const toolbar = frame.getByRole("toolbar", { name: "Formatting" });
  const written = frame.locator('input[name="notes"]');
  // A link takes its address in a popover, and a bare domain is taken as a web page's address.
  await selectText(document, "li", 0, 4, 1);
  await toolbar.getByRole("button", { name: "Link", exact: true }).click();
  await page.getByRole("textbox", { name: "Web address" }).fill("www.gov.uk/notes");
  await page.keyboard.press("Enter");
  await expect(written).toHaveValue(/<a href="https:\/\/www\.gov\.uk\/notes"[^>]*>when<\/a>/u);
  // With the caret at the end of a link, Mod K changes that link, though Lexical puts the caret at
  // the start of the words after it.
  await caretAtEnd(document, 'a[href="https://www.gov.uk/notes"]');
  await page.keyboard.press("ControlOrMeta+k");
  const address = page.getByRole("textbox", { name: "Web address" });
  await expect(address).toHaveValue("https://www.gov.uk/notes");
  await address.fill("www.gov.uk/visits");
  await page.keyboard.press("Enter");
  await expect(written).toHaveValue(
    /<li><a href="https:\/\/www\.gov\.uk\/visits"[^>]*>when<\/a> a decision will come<\/li>/u,
  );
  // A link shows its address and tools under it while the pointer rests on it, or while the caret
  // is in it, where Alt F10 reaches them.
  const linkTools = frame.getByRole("toolbar", { name: "Link", exact: true });
  await document.locator('a[href="https://www.gov.uk/visits"]').hover();
  await expect(linkTools.getByRole("link")).toHaveText("www.gov.uk/visits (opens in new tab)");
  await linkTools.getByRole("button", { name: "Unlink" }).click();
  await expect(written).toHaveValue(/<li>when a decision will come<\/li>/u);
  await expect(linkTools).toHaveCount(0);
  await caretAtEnd(document, "a", 0);
  await expect(linkTools.getByRole("link")).toHaveText("www.gov.uk (opens in new tab)");
  await page.keyboard.press("Alt+F10");
  await expect(linkTools.getByRole("link")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(document).toBeFocused();
});

test("the editor types plain text in the empty line that Enter leaves above formatted text", async ({
  page,
  frame,
  open,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const toolbar = frame.getByRole("toolbar", { name: "Formatting" });
  const written = frame.locator('input[name="notes"]');
  // Enter at the start of text formatted from the toolbar moves the text down. Typing straight
  // after keeps its format. Typing in the empty paragraph above, reached by Up or a press, takes
  // neither the text's format nor its colour.
  await writeSource(frame, "<p>Formatted</p>");
  await selectWhole(document, "p");
  await toolbar.getByRole("button", { name: "Bold" }).click();
  await selectText(document, "p", 0, 0);
  await page.keyboard.press("Enter");
  await page.keyboard.type("More ");
  await expect(written).toHaveValue("<p><br></p><p><strong>More Formatted</strong></p>");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.type("Plain");
  await expect(written).toHaveValue("<p>Plain</p><p><strong>More Formatted</strong></p>");
  await writeSource(frame, "<p>Formatted</p>");
  await selectWhole(document, "p");
  await toolbar.getByRole("button", { name: "Colour" }).click();
  await page
    .getByRole("group", { name: "Text colour" })
    .getByRole("button", { name: "Red", exact: true })
    .click();
  await selectText(document, "p", 0, 0);
  await page.keyboard.press("Enter");
  await document.locator("p").first().click();
  await page.keyboard.type("Plain");
  await expect(written).toHaveValue(
    '<p>Plain</p><p><mark style="color: #ca3535">Formatted</mark></p>',
  );
});

test("the editor writes strikethrough and underline inside a colour's mark, so their lines take its colour", async ({
  frame,
  open,
}) => {
  await open("editor");
  const written = frame.locator('input[name="notes"]');
  // Strikethrough and underline are written inside a colour's mark, so their lines take its colour,
  // as they do in the editor. A line is drawn in the colour of the element that declares it.
  await writeSource(
    frame,
    '<p><u><s><i><mark style="color: #ca3535"><strong>Done</strong></mark></i></s></u> <u><s>Plain</s></u></p>',
  );
  await expect(written).toHaveValue(
    '<p><i><mark style="color: #ca3535"><u><s><strong>Done</strong></s></u></mark></i> <u><s>Plain</s></u></p>',
  );
});

test("the editor joins words linked from inside a link to that link, when they share its address", async ({
  page,
  frame,
  open,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const toolbar = frame.getByRole("toolbar", { name: "Formatting" });
  const written = frame.locator('input[name="notes"]');
  // Words linked from inside a link to the link's own address join it, as one link. Linked to
  // another address, they leave the rest of the link at its own.
  for (const [address, expected] of [
    [
      "www.gov.uk/visits",
      '<p>Say <a href="https://www.gov.uk/visits">hello to all of you</a> today</p>',
    ],
    [
      "www.gov.uk/notes",
      '<p>Say <a href="https://www.gov.uk/visits">hello </a><a href="https://www.gov.uk/notes">to all of you</a> today</p>',
    ],
  ]) {
    await writeSource(
      frame,
      '<p>Say <a href="https://www.gov.uk/visits">hello to all</a> of you today</p>',
    );
    await selectText(document, "a", 6, 6);
    for (const _ of "to all of you") {
      await page.keyboard.press("Shift+ArrowRight");
    }
    await toolbar.getByRole("button", { name: "Link", exact: true }).click();
    await page.getByRole("textbox", { name: "Web address" }).fill(address!);
    await page.keyboard.press("Enter");
    await expect(written).toHaveValue(expected!);
  }
});

test("the editor keeps words typed over a link's first or last words in the link", async ({
  page,
  frame,
  open,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const written = frame.locator('input[name="notes"]');
  const link = (words: string) => `<a href="https://www.gov.uk/visits">${words}</a>`;
  await writeSource(frame, `<p>Say ${link("hello to all")} today</p>`);
  // A caret placed at a link's end types after the link, as in Lexical.
  await selectText(document, "a", 12, 12);
  await page.keyboard.type(",");
  await expect(written).toHaveValue(`<p>Say ${link("hello to all")}, today</p>`);
  // Words typed over the link's first or last word go in the link, as over a middle word.
  await selectText(document, "a", 0, 5);
  await page.keyboard.type("greetings");
  await expect(written).toHaveValue(`<p>Say ${link("greetings to all")}, today</p>`);
  await selectText(document, "a", 13, 16);
  await page.keyboard.type("everyone");
  await expect(written).toHaveValue(`<p>Say ${link("greetings to everyone")}, today</p>`);
  // Once the caret moves away and back to the link's end, it types after the link again.
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.type("!");
  await expect(written).toHaveValue(`<p>Say ${link("greetings to everyone")}!, today</p>`);
});

test("the editor keeps a link whose words are its address going to the address its words show", async ({
  page,
  frame,
  open,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const written = frame.locator('input[name="notes"]');
  await writeSource(
    frame,
    '<p>See <a href="https://www.gov.uk/visits">www.gov.uk/visits</a> or <a href="https://www.gov.uk/visits">the visits</a></p>',
  );
  // Words typed over an address in a link's words, at its end or in its middle, change the address.
  await selectText(document, "a", 11, 17);
  await page.keyboard.type("notes");
  await expect(written).toHaveValue(
    /<a href="https:\/\/www\.gov\.uk\/notes">www\.gov\.uk\/notes<\/a>/u,
  );
  await selectText(document, "a", 8, 10);
  await page.keyboard.type("co.uk");
  await expect(written).toHaveValue(
    /<a href="https:\/\/www\.gov\.co\.uk\/notes">www\.gov\.co\.uk\/notes<\/a>/u,
  );
  // Words that no longer read as an address leave the link at the address it had. A link whose
  // words were never its address keeps its address.
  await selectText(document, "a", 19, 19);
  await page.keyboard.press("Shift+ArrowLeft");
  await page.keyboard.type("s page");
  await expect(written).toHaveValue(
    /<a href="https:\/\/www\.gov\.co\.uk\/notes">www\.gov\.co\.uk\/notes page<\/a>/u,
  );
  await selectText(document, "a", 4, 10, 1);
  await page.keyboard.type("notes");
  await expect(written).toHaveValue(
    /<a href="https:\/\/www\.gov\.uk\/visits">the notes<\/a><\/p>$/u,
  );
});

test("the editor keeps the address of links that join, though their words are that address", async ({
  page,
  frame,
  open,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const written = frame.locator('input[name="notes"]');
  const link = (words: string) => `<a href="https://www.gov.uk/visits">${words}</a>`;
  const address = "www.gov.uk/visits";
  const joined = `<p>See ${link(address + address)} today</p>`;
  // A join is no change to the words, so links whose words are their address keep the address
  // as they join. They join as they are read, as what is between them goes, and as one is pasted.
  await writeSource(frame, `<p>See ${link(address)}${link(address)} today</p>`);
  await expect(written).toHaveValue(joined);
  await writeSource(frame, `<p>See ${link(address)} ${link(address)} today</p>`);
  await selectText(document, "a", 0, 0, 1);
  await page.keyboard.press("Backspace");
  await expect(written).toHaveValue(joined);
  await writeSource(frame, `<p>See ${link(address)} today</p>`);
  await selectText(document, "a", address.length, address.length);
  await paste(document, { "text/html": link(address), "text/plain": address });
  await expect(written).toHaveValue(joined);
});

test("the editor keeps plain text pasted over a link's first or last words in the link", async ({
  frame,
  open,
  playground,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const written = frame.locator('input[name="notes"]');
  const link = (words: string) => `<a href="https://www.gov.uk/visits">${words}</a>`;
  await writeSource(frame, `<p>Say ${link("hello to all")} today</p>`);
  // Pasted over the first or last word, plain text goes in the link, as typed text does.
  await selectText(document, "a", 9, 12);
  await paste(document, { "text/plain": "everyone" });
  await expect(written).toHaveValue(`<p>Say ${link("hello to everyone")} today</p>`);
  await selectText(document, "a", 0, 5);
  await paste(document, { "text/plain": "greetings" });
  await expect(written).toHaveValue(`<p>Say ${link("greetings to everyone")} today</p>`);
  // A pasted link is a link of its own, beside the words it replaced, as a link cannot hold one.
  await selectText(document, "a", 13, 21);
  await paste(document, {
    "text/html": '<a href="https://www.gov.uk/notes">you</a>',
    "text/plain": "you",
  });
  await expect(written).toHaveValue(
    `<p>Say ${link("greetings to ")}<a href="https://www.gov.uk/notes">you</a> today</p>`,
  );
  // With markdown off, plain text goes in the link too.
  await playground.set("markdown", false);
  await writeSource(frame, `<p>Say ${link("hello to all")} today</p>`);
  await selectText(document, "a", 9, 12);
  await paste(document, { "text/plain": "everyone" });
  await expect(written).toHaveValue(`<p>Say ${link("hello to everyone")} today</p>`);
});

test("the editor joins links to one address where they meet, and the caret and selection stay put", async ({
  page,
  frame,
  open,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const toolbar = frame.getByRole("toolbar", { name: "Formatting" });
  const written = frame.locator('input[name="notes"]');
  const link = (words: string) => `<a href="https://www.gov.uk/visits">${words}</a>`;
  const apart = `<p>Say ${link("hello")} ${link("there")} today</p>`;
  const joined = (words: string) => `<p>Say ${link(words)} today</p>`;
  // Deleting the space between two links joins them. The second link goes, but the caret stays
  // between their words, so what is typed next goes there, inside the link.
  await writeSource(frame, apart);
  await selectText(document, "a", 0, 0, 1);
  await page.keyboard.press("Backspace");
  await page.keyboard.type("-");
  await expect(written).toHaveValue(joined("hello-there"));
  await writeSource(frame, apart);
  await selectText(document, "a", 5, 5);
  await page.keyboard.press("Delete");
  await page.keyboard.type("-");
  await expect(written).toHaveValue(joined("hello-there"));
  // Undo parts them again, and Redo joins them, with the caret still between their words.
  await writeSource(frame, apart);
  await selectText(document, "a", 0, 0, 1);
  await page.keyboard.press("Backspace");
  await expect(written).toHaveValue(joined("hellothere"));
  await page.keyboard.press("ControlOrMeta+z");
  await expect(written).toHaveValue(apart);
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(written).toHaveValue(joined("hellothere"));
  await page.keyboard.type("-");
  await expect(written).toHaveValue(joined("hello-there"));
  // A mention can start the second link, so no word of that link is there to hold the caret. The
  // caret stays before the mention.
  const mention = '<span data-mention="person" data-value="law">Bonar Law</span>';
  await writeSource(frame, `<p>Say ${link("hello")} ${link(mention)} today</p>`);
  await selectText(document, "a", 5, 5);
  await page.keyboard.press("Delete");
  await page.keyboard.type("-");
  await expect(written).toHaveValue(joined(`hello-${mention}`));
  // A link pasted before a link to its address joins it, with the caret after the pasted words.
  await writeSource(frame, `<p>Say ${link("there")} today</p>`);
  await selectText(document, "a", 0, 0);
  await paste(document, { "text/html": link("hello"), "text/plain": "hello" });
  await page.keyboard.type("-");
  await expect(written).toHaveValue(joined("hello-there"));
  // A link typed as Markdown at the end of a link to its address joins it, with the caret after
  // the joined link, where typing goes outside it.
  await writeSource(frame, `<p>Say ${link("hello")} today</p>`);
  await selectText(document, "a", 5, 5);
  await page.keyboard.type("[there](https://www.gov.uk/visits)");
  await page.keyboard.type("-");
  await expect(written).toHaveValue(`<p>Say ${link("hellothere")}- today</p>`);
  // Words in the middle of a link, unlinked and linked again to its address, join both its parts,
  // and stay selected.
  await writeSource(frame, joined("hello to all"));
  await selectText(document, "a", 6, 8);
  await toolbar.getByRole("button", { name: "Link", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Unlink" }).click();
  await expect(written).toHaveValue(`<p>Say ${link("hello ")}to${link(" all")} today</p>`);
  await toolbar.getByRole("button", { name: "Link", exact: true }).click();
  await page.getByRole("textbox", { name: "Web address" }).fill("www.gov.uk/visits");
  await page.keyboard.press("Enter");
  await expect(written).toHaveValue(joined("hello to all"));
  await expect(document).toBeFocused();
  await page.keyboard.type("two");
  await expect(written).toHaveValue(joined("hello two all"));
});

test("the editor holds tables, code coloured by its syntax and dividers, each with its own keys", async ({
  page,
  frame,
  open,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const toolbar = frame.getByRole("toolbar", { name: "Formatting" });
  const written = frame.locator('input[name="notes"]');
  // A table of three rows and columns, with a header row, and its tools over it.
  await caretAtEnd(document, "p", 1);
  await toolbar.getByRole("button", { name: "Insert a table" }).click();
  await expect(document.locator("table tr")).toHaveCount(3);
  await page.keyboard.type("Name");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Role");
  // Enter goes down the column, and from the last row makes a new one.
  await page.keyboard.press("Enter");
  await page.keyboard.type("Caseworker");
  await expect(written).toHaveValue(
    /<table><tbody><tr><th><p>Name<\/p><\/th><th><p>Role<\/p><\/th><th>[\s\S]*<\/tr><tr><td>[^<]*(?:<p><br><\/p>)?<\/td><td><p>Caseworker<\/p><\/td>/u,
  );
  const tools = frame.getByRole("toolbar", { name: "Table" });
  await expect(tools.getByRole("button", { name: "3 rows" })).toBeVisible();
  await tools.getByRole("button", { name: "Add row" }).click();
  await expect(document.locator("table tr")).toHaveCount(4);
  await expect(tools.getByRole("button", { name: "4 rows" })).toBeVisible();
  await tools.getByRole("button", { name: "3 columns" }).click();
  await page.getByRole("menuitem", { name: "Remove column" }).click();
  await expect(document.locator("table tr").first().locator("th, td")).toHaveCount(2);
  // The header row's item tells screen readers whether the caret's row is a header row, as a
  // checked item. The caret is in a row of the table's body.
  await tools.getByRole("button", { name: "4 rows" }).click();
  await expect(page.getByRole("menuitemcheckbox", { name: "Header row" })).toHaveAttribute(
    "aria-checked",
    "false",
  );
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menuitemcheckbox", { name: "Header row" })).toHaveCount(0);
  // Deleting the table from the keyboard returns focus to the document, as its tool disappears.
  const remove = tools.getByRole("button", { name: "Delete table" });
  await remove.focus();
  await expect(remove).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(document.locator("table")).toHaveCount(0);
  await expect(document).toBeFocused();
  // Three backticks and a language start a code block, coloured as Code block colours code,
  // with its language in a list at its corner.
  await caretAtEnd(document, "p", 0);
  await page.keyboard.press("Enter");
  await page.keyboard.type("```ts ");
  await page.keyboard.type('const fee = "free";');
  await expect(document.locator(".x-govuk-ui-code-keyword")).toHaveText("const");
  await expect(written).toHaveValue(/<pre data-language="ts">const fee = "free";<\/pre>/u);
  const language = frame.getByRole("combobox", { name: "Language" });
  await expect(language).toHaveValue("typescript");
  // Enter on an empty last line leaves the block.
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("After the code");
  await expect(written).toHaveValue(/<\/pre><p>After the code<\/p>/u);
  await expect(language).toHaveCount(0);
  // Three dashes make a divider, and the divider control makes another.
  await page.keyboard.press("Enter");
  await page.keyboard.type("--- ");
  await expect(written).toHaveValue(/<p>After the code<\/p><hr>/u);
  await toolbar.getByRole("button", { name: "Insert a divider" }).click();
  await expect(document.locator("hr")).toHaveCount(2);
  // A pressed divider is selected, and typing with it selected types after it. One Undo removes all
  // that was typed.
  const rule = document.locator("hr").last();
  await rule.click();
  await expect(rule).toContainClass("x-govuk-ui-editor-selected");
  await page.keyboard.type("Next");
  await expect(written).toHaveValue(/<hr><p>Next<\/p>/u);
  await expect(rule).not.toContainClass("x-govuk-ui-editor-selected");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(written).not.toHaveValue(/Next/u);
  // A list item in a nested list lifts with Shift Tab, and the caret indents with Tab.
  await caretAtEnd(document, "li", 1);
  await page.keyboard.press("Tab");
  await expect(written).toHaveValue(
    /eligibility rules<\/a><ul><li>when a decision will come<\/li><\/ul><\/li><\/ul>/u,
  );
  await page.keyboard.press("Shift+Tab");
  await expect(written).toHaveValue(/<li>when a decision will come<\/li><\/ul>/u);
});

test("the editor selects each table cell a drag passes over, both during the drag and after it", async ({
  page,
  frame,
  open,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const toolbar = frame.getByRole("toolbar", { name: "Formatting" });
  await caretAtEnd(document, "p", 1);
  await toolbar.getByRole("button", { name: "Insert a table" }).click();
  // A drag from the first cell across the header row selects every cell it passes over, as it
  // goes and once the button is let go. Linux's WebKit puts a caret in each cell the pointer
  // enters, which must not move the drag's start.
  const headers = document.locator("th");
  const middle = async (nth: number) => {
    const box = (await headers.nth(nth).boundingBox())!;
    return [box.x + box.width / 2, box.y + box.height / 2] as const;
  };
  await page.mouse.move(...(await middle(0)));
  await page.mouse.down();
  await page.mouse.move(...(await middle(1)), { steps: 8 });
  await page.mouse.move(...(await middle(2)), { steps: 8 });
  await expect(document.locator(".x-govuk-ui-editor-selected-cell")).toHaveCount(3);
  await page.mouse.up();
  await expect(document.locator(".x-govuk-ui-editor-selected-cell")).toHaveCount(3);
});

test("the editor leaves the caret above a table or divider inserted from the keyboard, so Down reaches it", async ({
  page,
  frame,
  open,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const toolbar = frame.getByRole("toolbar", { name: "Formatting" });
  const written = frame.locator('input[name="notes"]');
  // A table or a divider inserted from the keyboard leaves the caret on the line above it, as
  // focus stays in the toolbar. After Tab back to the document, Down goes to the table's header
  // row, or selects the divider, as it would from that line.
  const insertByKey = async (name: string) => {
    await toolbar.getByRole("button", { name }).focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await expect(document).toBeFocused();
    await page.keyboard.press("ArrowDown");
  };
  await writeSource(frame, "<p>Before the table</p>");
  await caretAtEnd(document, "p");
  await insertByKey("Insert a table");
  await page.keyboard.type("Name");
  await expect(document.locator("th").first()).toHaveText("Name");
  await writeSource(frame, "<p>Before the divider</p><p>After</p>");
  await caretAtEnd(document, "p");
  await insertByKey("Insert a divider");
  await page.keyboard.type("Next");
  await expect(written).toHaveValue("<p>Before the divider</p><hr><p>Next</p><p>After</p>");
});

test("the editor's scrolling body is no Tab stop of its own, so Tab goes straight to the document", async ({
  browserName,
  page,
  frame,
  open,
  playground,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const toolbar = frame.getByRole("toolbar", { name: "Formatting" });
  // A document taller than its box scrolls to the caret, so Tab goes from the toolbar straight to
  // the document, and Shift Tab straight back. Firefox would stop at the box's scrolling body too.
  const body = frame.locator(".x-govuk-ui-editor-body");
  const lines = Array.from({ length: 30 }, (_, line) => `<p>Line ${line + 1}</p>`);
  await writeSource(frame, lines.join(""));
  expect(await body.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true);
  await toolbar.getByRole("button", { name: "Bold" }).focus();
  await page.keyboard.press("Tab");
  await expect(document).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(toolbar.getByRole("button", { name: "Bold" })).toBeFocused();
  // A read-only or disabled document is no Tab stop, so the body stays one where the browser makes
  // it one, as Chromium and Firefox do, and the keys scroll it.
  for (const setting of ["readOnly", "disabled"]) {
    await playground.set(setting, true);
    await expect(document).toHaveAttribute("contenteditable", "false");
    await expect(body).not.toHaveAttribute("tabindex");
    if (browserName !== "webkit") {
      await body.evaluate((element) => element.scrollTo(0, 0));
      await toolbar.getByRole("button", { name: "Bold" }).focus();
      await page.keyboard.press("Tab");
      await expect(body).toBeFocused();
      await page.keyboard.press("PageDown");
      await expect.poll(() => body.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
    }
    await playground.set(setting, false);
  }
});

test("the editor keeps dividers, tables and lists whole as blocks change around them", async ({
  page,
  frame,
  open,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const toolbar = frame.getByRole("toolbar", { name: "Formatting" });
  const written = frame.locator('input[name="notes"]');
  const code = toolbar.getByRole("button", { name: "Code", exact: true });
  // Code and a quotation made across a divider leave the divider where it was, with the lines on
  // each side in blocks of their own.
  await writeSource(frame, "<p>Above</p><hr><p>Below</p>");
  await document.locator("p").first().click();
  await page.keyboard.press("ControlOrMeta+a");
  await code.click();
  await expect(written).toHaveValue("<pre>Above</pre><hr><pre>Below</pre>");
  await page.keyboard.press("ControlOrMeta+a");
  await code.click();
  await expect(written).toHaveValue("<p>Above</p><hr><p>Below</p>");
  await page.keyboard.press("ControlOrMeta+a");
  await toolbar.getByRole("button", { name: "Quotation" }).click();
  await expect(written).toHaveValue(
    "<blockquote><p>Above</p></blockquote><hr><blockquote><p>Below</p></blockquote>",
  );
  // Enter or Backspace in a table's only row, when the row is empty, removes the table. Enter goes
  // on to the paragraph after it, and Backspace leaves a paragraph in its place.
  const table =
    "<p>Before</p><table><tbody><tr><td><p><br></p></td><td><p><br></p></td></tr></tbody></table><p>After</p>";
  await writeSource(frame, table);
  await caretAtEnd(document, "td p");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Then ");
  await expect(written).toHaveValue("<p>Before</p><p>Then After</p>");
  await writeSource(frame, table);
  await caretAtEnd(document, "td p");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("Instead");
  await expect(written).toHaveValue("<p>Before</p><p>Instead</p><p>After</p>");
  // A triple press in a table cell selects the pressed line, as it does outside a table. WebKit
  // selects nothing on a triple press that comes into a table from outside it, so the caret is put
  // in the table first.
  await writeSource(
    frame,
    "<table><tbody><tr><td><p>First cell</p></td><td><ul><li>Alpha beta</li><li>Gamma</li></ul></td></tr></tbody></table><p>After</p>",
  );
  const selected = () => page.evaluate(() => window.getSelection()?.toString().trim());
  await document.locator("td li").last().click();
  await settled(document);
  await document.locator("td p").first().click({ clickCount: 3 });
  await expect.poll(selected).toBe("First cell");
  await document.locator("td li").first().click({ clickCount: 3 });
  await expect.poll(selected).toBe("Alpha beta");
  // An item of a nested list made a paragraph is drawn flush with the text, as the value writes it.
  await writeSource(frame, "<ul><li>One<ul><li>Nested</li></ul></li></ul>");
  await caretAtEnd(document, "li li");
  await toolbar.getByRole("button", { name: "Bulleted list" }).click();
  await expect(written).toHaveValue("<ul><li>One</li></ul><p>Nested</p>");
  await expect(document.locator("p")).toHaveCSS("padding-inline-start", "0px");
});

test("the editor's Backspace removes an empty list item, and joins an item to the line above it as Lexxy's does", async ({
  page,
  frame,
  open,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const written = frame.locator('input[name="notes"]');
  // Backspace in an empty list item between others removes the item, and the caret goes to the end
  // of the item before.
  await writeSource(frame, "<ul><li>One</li><li>Two</li><li>Three</li></ul>");
  await caretAtEnd(document, "li", 1);
  for (let press = 0; press < 4; press++) {
    await page.keyboard.press("Backspace");
  }
  await page.keyboard.type("!");
  await expect(written).toHaveValue("<ul><li>One!</li><li>Three</li></ul>");
  // Backspace at the start of an item after another joins it to the end of the item before, as
  // Lexxy's does. Lexical would make the item a paragraph between two lists.
  await writeSource(frame, "<ul><li>One</li><li>Two</li><li>Three</li></ul>");
  await selectText(document, "li", 0, 0, 1);
  await page.keyboard.press("Backspace");
  await page.keyboard.type("!");
  await expect(written).toHaveValue("<ul><li>One!Two</li><li>Three</li></ul>");
  // Backspace in an empty last item removes it, and the caret goes to the end of the item before.
  await caretAtEnd(document, "li", 1);
  for (let press = 0; press < 6; press++) {
    await page.keyboard.press("Backspace");
  }
  await page.keyboard.type("?");
  await expect(written).toHaveValue("<ul><li>One!Two?</li></ul>");
  // An item after a nested list joins the nested list's last item, the line above it. An item of a
  // nested list is lifted out of it instead.
  await writeSource(
    frame,
    "<ul><li>One<ul><li>Nested</li><li>Lifted</li></ul></li><li>Two</li></ul>",
  );
  await selectText(document, ":scope > ul > li:last-child", 0, 0);
  await page.keyboard.press("Backspace");
  await page.keyboard.type("!");
  await expect(written).toHaveValue(
    "<ul><li>One<ul><li>Nested</li><li>Lifted!Two</li></ul></li></ul>",
  );
  await selectText(document, "li li", 0, 0, 1);
  await page.keyboard.press("Backspace");
  await expect(written).toHaveValue(
    "<ul><li>One<ul><li>Nested</li></ul></li><li>Lifted!Two</li></ul>",
  );
});

test("the editor puts an image added in a quotation's last list item after the list, which stays whole", async ({
  page,
  frame,
  open,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const toolbar = frame.getByRole("toolbar", { name: "Formatting" });
  const written = frame.locator('input[name="notes"]');
  const square = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAIAQMAAAD+wSzIAAAABlBMVEX///+/v7+jQ3Y5AAAADklEQVQI12P4AIX8EAgALgAD/aNpbtEAAAAASUVORK5CYII=",
    "base64",
  );
  // An image added in the last item of a list in a quotation goes after the list, which stays
  // whole. Added in an empty last item, it takes the item's place, and leaves no empty quotation.
  const addImage = async (name: string) => {
    const chooser = page.waitForEvent("filechooser");
    await toolbar.getByRole("button", { name: "Add an image or video" }).click();
    await (await chooser).setFiles([{ name, mimeType: "image/png", buffer: square }]);
  };
  await writeSource(
    frame,
    "<blockquote><p>Lead</p><ul><li>One</li><li>Two</li></ul></blockquote><p>After</p>",
  );
  await caretAtEnd(document, "li", 1);
  await addImage("first.png");
  await expect(written).toHaveValue(
    /^<blockquote><p>Lead<\/p><ul><li>One<\/li><li>Two<\/li><\/ul><\/blockquote><figure[^>]*data-filename="first\.png"[^>]*><img[^>]*><\/figure><p>After<\/p>$/u,
  );
  await writeSource(frame, "<blockquote><ul><li>One</li></ul></blockquote><p>After</p>");
  await caretAtEnd(document, "li");
  await page.keyboard.press("Enter");
  await addImage("second.png");
  await expect(written).toHaveValue(
    /^<blockquote><ul><li>One<\/li><\/ul><\/blockquote><figure[^>]*data-filename="second\.png"[^>]*><img[^>]*><\/figure><p>After<\/p>$/u,
  );
});

test("the editor makes only the new line a block after a trailing Shift Enter, not the line above", async ({
  page,
  frame,
  open,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const toolbar = frame.getByRole("toolbar", { name: "Formatting" });
  const written = frame.locator('input[name="notes"]');
  const breakAfterHello = async () => {
    await writeSource(frame, "<p>Hello</p>");
    await caretAtEnd(document, "p");
    await page.keyboard.press("Shift+Enter");
  };
  const blocks = [
    ["Bulleted list", "<p>Hello</p><ul><li>World</li></ul>"],
    ["Quotation", "<p>Hello</p><blockquote><p>World</p></blockquote>"],
    ["Code", "<p>Hello</p><pre>World</pre>"],
  ];
  for (const [control, expected] of blocks) {
    await breakAfterHello();
    await toolbar.getByRole("button", { name: control, exact: true }).click();
    await expect(document).toBeFocused();
    await page.keyboard.type("World");
    await expect(written).toHaveValue(expected);
  }
  // The formatting menu gives focus back with the caret in the new heading.
  await breakAfterHello();
  await toolbar.getByRole("button", { name: "Text formatting" }).click();
  await page.getByRole("menuitemradio", { name: "Large heading" }).click();
  await expect(written).toHaveValue("<p>Hello</p><h2><br></h2>");
  await expect(document).toBeFocused();
  await page.keyboard.type("World");
  await expect(written).toHaveValue("<p>Hello</p><h2>World</h2>");
  // The value writes a trailing Shift Enter as two line breaks, because Lexical drops a block's last
  // line break as it reads HTML. Read back, as Source does when it closes, the new line stays.
  await breakAfterHello();
  await expect(written).toHaveValue("<p>Hello<br><br></p>");
  await toolbar.getByRole("button", { name: "Source" }).click();
  await toolbar.getByRole("button", { name: "Source" }).click();
  await expect(written).toHaveValue("<p>Hello<br><br></p>");
});

test("the editor's block controls leave the caret and the selection where they were", async ({
  page,
  frame,
  open,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const toolbar = frame.getByRole("toolbar", { name: "Formatting" });
  const written = frame.locator('input[name="notes"]');
  const numbered = toolbar.getByRole("button", { name: "Numbered list" });
  // A quotation made with the caret in the middle of a line leaves the caret there. A list made
  // from selected words leaves them selected, so typing replaces only them.
  await selectText(document, "p", 9, 9, 1);
  await toolbar.getByRole("button", { name: "Quotation" }).click();
  await expect(document).toBeFocused();
  await page.keyboard.type("now ");
  await expect(written).toHaveValue(/<blockquote><p>In order now to process/u);
  await selectText(document, "strong", 0, 9);
  await numbered.click();
  await expect(document).toBeFocused();
  await page.keyboard.type("checked");
  await expect(written).toHaveValue(/<ol><li>The applicant <strong>checked<\/strong> their/u);
  // A list turned back into paragraphs, and a heading from the formatting menu, do the same.
  await numbered.click();
  await expect(document).toBeFocused();
  await page.keyboard.type(" and");
  await expect(written).toHaveValue(/<p>The applicant <strong>checked and<\/strong> their/u);
  await selectText(document, "h2", 9, 9);
  await toolbar.getByRole("button", { name: "Text formatting" }).click();
  await page.getByRole("menuitemradio", { name: "Small heading" }).click();
  await expect(document).toBeFocused();
  await page.keyboard.type("the ");
  await expect(written).toHaveValue(/^<h4>Visit on the 4 October<\/h4>/u);
});

test("the editor's Code control leaves the caret and the selection where they were", async ({
  page,
  frame,
  open,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const code = frame.getByRole("toolbar", { name: "Formatting" }).getByRole("button", {
    name: "Code",
    exact: true,
  });
  const written = frame.locator('input[name="notes"]');
  // A code block made with the caret in the middle of a line leaves the caret there, and so does
  // making the code block a paragraph again.
  await selectText(document, "p", 9, 9, 1);
  await code.click();
  await expect(document).toBeFocused();
  await page.keyboard.type("now ");
  await expect(written).toHaveValue(/<pre>In order now to process/u);
  await code.click();
  await expect(document).toBeFocused();
  await page.keyboard.type("and ");
  await expect(written).toHaveValue(/<p>In order now and to process/u);
  // Words selected across two lines stay selected in the code block, so typing replaces them.
  await document.evaluate((element) => {
    const [heading, line] = ["h2", "p"].map(
      (selector) =>
        window.document
          .createTreeWalker(element.querySelector(selector)!, NodeFilter.SHOW_TEXT)
          .nextNode()!,
    );
    window.getSelection()!.setBaseAndExtent(heading!, 6, line!, 4);
  });
  await settled(document);
  await code.click();
  await expect(document).toBeFocused();
  await page.keyboard.type("for the ");
  await expect(written).toHaveValue(/^<pre>Visit for the applicant confirmed their/u);
});

test("the editor keeps the caret where it was for Tab back from a control run by a key", async ({
  page,
  frame,
  open,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const toolbar = frame.getByRole("toolbar", { name: "Formatting" });
  const written = frame.locator('input[name="notes"]');
  // Bold, run by a key over words on two lines, leaves them selected for Tab back, so typing
  // replaces only them.
  await writeSource(frame, "<p>Hello there world</p><p>Second line here</p>");
  await document.evaluate((element) => {
    const [first, second] = [...element.querySelectorAll("p")].map(
      (line) => window.document.createTreeWalker(line, NodeFilter.SHOW_TEXT).nextNode()!,
    );
    window.getSelection()!.setBaseAndExtent(first!, 6, second!, 6);
  });
  await settled(document);
  await toolbar.getByRole("button", { name: "Bold" }).focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(document).toBeFocused();
  await page.keyboard.type("X");
  await expect(written).toHaveValue("<p>Hello <strong>X</strong> line here</p>");
  // A quotation, run by a key with the caret in the middle of a line, leaves the caret there.
  await selectText(document, "p", 2, 2);
  await toolbar.getByRole("button", { name: "Quotation" }).focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(document).toBeFocused();
  await page.keyboard.type("y");
  await expect(written).toHaveValue(
    "<blockquote><p>Heyllo <strong>X</strong> line here</p></blockquote>",
  );
});

test("the editor gives focus back to the document for Escape in a popup that a press opened", async ({
  page,
  frame,
  open,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const toolbar = frame.getByRole("toolbar", { name: "Formatting" });
  const written = frame.locator('input[name="notes"]');
  // The colour's popover and the link's give focus back with the caret where it was.
  await selectText(document, "p", 9, 9, 1);
  await toolbar.getByRole("button", { name: "Colour" }).click();
  await expect(page.getByRole("dialog", { name: "Colour" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(document).toBeFocused();
  await page.keyboard.type("now ");
  await expect(written).toHaveValue(/In order now to process/u);
  await toolbar.getByRole("button", { name: "Link", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Web address" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(document).toBeFocused();
  await page.keyboard.type("and ");
  await expect(written).toHaveValue(/In order now and to process/u);
  // So does a table's menu of rows.
  await caretAtEnd(document, "p", 1);
  await toolbar.getByRole("button", { name: "Insert a table" }).click();
  await page.keyboard.type("Name");
  await frame
    .getByRole("toolbar", { name: "Table" })
    .getByRole("button", { name: "3 rows" })
    .click();
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(document).toBeFocused();
  await page.keyboard.type("s");
  await expect(written).toHaveValue(/<th><p>Names<\/p><\/th>/u);
});

test("the editor takes the keys typed and the text selected straight after a choice in a popup, as the popup closes", async ({
  page,
  frame,
  open,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const toolbar = frame.getByRole("toolbar", { name: "Formatting" });
  const written = frame.locator('input[name="notes"]');
  // Each key goes in, though the popup is still fading out as it is typed.
  await selectText(document, "p", 9, 9, 1);
  await toolbar.getByRole("button", { name: "Text formatting" }).click();
  await page.getByRole("menuitemradio", { name: "Medium heading" }).click();
  await page.keyboard.type("now ");
  await expect(written).toHaveValue(/<h3>In order now to process/u);
  await toolbar.getByRole("button", { name: "Text formatting" }).click();
  await page.keyboard.press("Escape");
  await page.keyboard.type("and ");
  await expect(written).toHaveValue(/<h3>In order now and to process/u);
  await toolbar.getByRole("button", { name: "Colour" }).click();
  await page
    .getByRole("group", { name: "Text colour" })
    .getByRole("button", { name: "Red", exact: true })
    .click();
  await page.keyboard.type("so ");
  await expect(written).toHaveValue(/now and <mark style="color: #ca3535">so <\/mark>to process/u);
  await selectText(document, "li", 0, 4, 1);
  await toolbar.getByRole("button", { name: "Link", exact: true }).click();
  await page.getByRole("textbox", { name: "Web address" }).fill("www.gov.uk/visits");
  await page.keyboard.press("Enter");
  // The linked words stay selected, so the caret moves past them first.
  await page.keyboard.press("ArrowRight");
  await page.keyboard.type("!");
  await expect(written).toHaveValue(
    /<li><a href="https:\/\/www\.gov\.uk\/visits">when<\/a>! a decision/u,
  );
  await caretAtEnd(document, "li", 1);
  await toolbar.getByRole("button", { name: "Insert a table" }).click();
  await page.keyboard.type("Name");
  await frame
    .getByRole("toolbar", { name: "Table" })
    .getByRole("button", { name: "3 rows" })
    .click();
  await page.getByRole("menuitem", { name: "Add row after" }).click();
  await page.keyboard.type("s");
  await expect(written).toHaveValue(/<th><p>Names<\/p><\/th>/u);
  // Text selected just as the popup goes stays selected.
  await selectText(document, "strong", 0, 9);
  await toolbar.getByRole("button", { name: "Colour" }).click();
  const colours = page.getByRole("dialog", { name: "Colour" });
  await chooseThenSelect(
    document,
    colours,
    colours
      .getByRole("group", { name: "Text colour" })
      .getByRole("button", { name: "Red", exact: true }),
    "li",
    0,
    3,
  );
  await page.keyboard.type("The");
  await expect(written).toHaveValue(/<li>The <a/u);
  await expect(written).toHaveValue(/<mark style="color: #ca3535"><strong>confirmed<\/strong>/u);
});

test("the editor gives the caret back where it was after the formatting menu or a colour", async ({
  page,
  frame,
  open,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const toolbar = frame.getByRole("toolbar", { name: "Formatting" });
  const written = frame.locator('input[name="notes"]');
  const formatting = toolbar.getByRole("button", { name: "Text formatting" });
  // Clear formatting leaves the words it cleared selected, so typing replaces them.
  await selectText(document, "strong", 0, 9);
  await formatting.click();
  await page.getByRole("menuitem", { name: "Clear formatting" }).click();
  await expect(document).toBeFocused();
  await page.keyboard.type("checked");
  await expect(written).toHaveValue(/<p>The applicant checked their/u);
  // Escape in a menu opened by a press gives focus back to the document, not to the control.
  await formatting.click();
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(document).toBeFocused();
  await page.keyboard.type("!");
  await expect(written).toHaveValue(/checked! their/u);
  // A colour leaves the words it coloured selected too, and so does Clear formatting chosen with
  // the keyboard.
  await selectText(document, "p", 0, 8, 1);
  await toolbar.getByRole("button", { name: "Colour" }).click();
  await page
    .getByRole("group", { name: "Text colour" })
    .getByRole("button", { name: "Red", exact: true })
    .click();
  await expect(document).toBeFocused();
  await page.keyboard.type("So");
  await expect(written).toHaveValue(/<p><mark style="color: #ca3535">So<\/mark> to process/u);
  await selectText(document, "p", 0, 2, 1);
  await formatting.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitemradio", { name: "Normal" })).toBeFocused();
  await page.keyboard.press("End");
  await expect(page.getByRole("menuitem", { name: "Clear formatting" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(document).toBeFocused();
  await page.keyboard.type("Now");
  await expect(written).toHaveValue(/<p>Now to process/u);
});

test("the editor takes images and files: stored as they go in, in a gallery, with captions, descriptions and moves", async ({
  page,
  frame,
  open,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const toolbar = frame.getByRole("toolbar", { name: "Formatting" });
  const written = frame.locator('input[name="notes"]');
  const square = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAIAQMAAAD+wSzIAAAABlBMVEX///+/v7+jQ3Y5AAAADklEQVQI12P4AIX8EAgALgAD/aNpbtEAAAAASUVORK5CYII=",
    "base64",
  );
  // Two images at once make a gallery, each drawn from its file with a progress bar until it is
  // stored.
  await caretAtEnd(document, "p", 0);
  const chooser = page.waitForEvent("filechooser");
  await toolbar.getByRole("button", { name: "Add an image or video" }).click();
  await (await chooser).setFiles([
    { name: "front.png", mimeType: "image/png", buffer: square },
    { name: "back.png", mimeType: "image/png", buffer: square },
  ]);
  await expect(document.locator(".x-govuk-ui-editor-gallery figure")).toHaveCount(2);
  // Each image goes from its local file to its stored address in the one element, which the
  // browser goes on drawing meanwhile. A new element would be blank until its image loaded.
  await document.locator("figure img").evaluateAll((images) => {
    for (const image of images) {
      image.setAttribute("data-from-file", "");
    }
  });
  await expect(document.locator("figure progress")).toHaveCount(0, { timeout: 5000 });
  await expect(document.locator('figure img[data-from-file][src^="data:"]')).toHaveCount(2);
  await expect(written).toHaveValue(
    /<div data-gallery=""><figure data-attachment="" data-content-type="image\/png" data-filename="front\.png"[^>]*><img src="data:image\/png;base64,[^"]+" alt="" width="8" height="8"><\/figure><figure[^>]*data-filename="back\.png"/u,
  );
  // A file of another kind goes in as its type, name and size.
  await caretAtEnd(document, "p", 1);
  const files = page.waitForEvent("filechooser");
  await toolbar.getByRole("button", { name: "Attach a file" }).click();
  await (await files).setFiles([
    { name: "report.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") },
  ]);
  await expect(document.locator('figure[data-kind="file"]')).toContainText("report.pdf");
  await expect(written).toHaveValue(
    /<figure data-attachment="" data-content-type="application\/pdf" data-filename="report\.pdf" data-filesize="8"><a href="data:application\/pdf;base64,[^"]+">report\.pdf<\/a><\/figure>/u,
  );
  // A selected image has its tools, and Tab writes its caption, outside the document.
  await document.locator("figure img").first().click();
  const tools = frame.getByRole("toolbar", { name: "Attachment" });
  await expect(tools.getByRole("button", { name: "Remove" })).toBeVisible();
  await page.keyboard.press("Tab");
  const captionField = frame.getByRole("textbox", { name: "Image caption" });
  await expect(captionField).toBeFocused();
  // The Enter that confirms an input method's word leaves the caption open, as it does the
  // description and the AI prompt.
  await page.keyboard.type("The front");
  await confirmComposition(captionField);
  await page.keyboard.type(" of the form");
  await page.keyboard.press("Enter");
  await expect(written).toHaveValue(
    /alt="" width="8" height="8"><figcaption>The front of the form<\/figcaption><\/figure>/u,
  );
  // Its description is written in a popover beneath it.
  await document.locator("figure img").first().click();
  await tools.getByRole("button", { name: "Alternative text" }).click();
  const altField = page.getByRole("textbox", { name: "Alternative text" });
  await altField.fill("A filled-in");
  await confirmComposition(altField);
  await page.keyboard.type(" form");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(written).toHaveValue(
    /alt="A filled-in form" width="8" height="8"><figcaption>The front of the form/u,
  );
  // Focus returns to the image, selected, as the popover closes.
  await expect(document).toBeFocused();
  await expect(document.locator("figure[data-selected]")).toHaveCount(1);
  // A press on text puts the caret back in it, where it was pressed.
  await document.getByText("please provide the evidence").click();
  await page.keyboard.type("[seen]");
  await expect(written).toHaveValue(
    /<p>In order to process the claim, [^<]*\[seen\][^<]*by Friday\.<\/p>/u,
  );
  // Alt, Shift and the arrows move it along its gallery, then out of it, and screen readers hear
  // the move.
  await document.locator("figure img").first().click();
  await page.keyboard.press("Alt+Shift+ArrowRight");
  await expect(written).toHaveValue(/data-filename="back\.png"[\s\S]*data-filename="front\.png"/u);
  await page.keyboard.press("Alt+Shift+ArrowDown");
  await expect(document.locator(".x-govuk-ui-editor-gallery")).toHaveCount(0);
  await expect(written).toHaveValue(/back\.png[\s\S]*<\/figure><figure[^>]*front\.png/u);
  // Remove takes it away, and Undo brings it back with its address, not its upload.
  await tools.getByRole("button", { name: "Remove" }).click();
  await expect(document.locator("figure img")).toHaveCount(1);
  await toolbar.getByRole("button", { name: "Undo" }).click();
  await expect(document.locator("figure img")).toHaveCount(2);
  await expect(document.locator("figure progress")).toHaveCount(0);
  // Typing with an image selected types after it, on a line of its own.
  await document.locator("figure img").first().click();
  await page.keyboard.type("Both sides");
  await expect(written).toHaveValue(/<\/figure><p>Both sides<\/p><figure/u);
  // A caret put in the text without a press leaves the image selected. Typing therefore still goes
  // after it, and nothing goes in at the document's start, where Lexical would put it.
  await document.locator("figure img").last().click();
  await caretAtEnd(document, "li", 0);
  await page.keyboard.type("!");
  await expect(written).toHaveValue(/^<h2>Visit on 4 October<\/h2>[\s\S]*<\/figure><p>!<\/p>/u);
  // Delete at a gallery's end, or Backspace at its start, takes in the image beyond the caret's
  // hidden provisional paragraph between them. A paragraph the user left there stops it.
  const image = (name: string) =>
    `<figure data-attachment data-content-type="image/png" data-filename="${name}"><img src="data:image/png;base64,${square.toString("base64")}" alt=""></figure>`;
  const gallery = document.locator(".x-govuk-ui-editor-gallery");
  await writeSource(
    frame,
    `<div data-gallery>${image("front.png")}${image("back.png")}</div>${image("side.png")}<p>After</p>`,
  );
  await gallery.locator("figure img").last().click();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Delete");
  await expect(gallery.locator("figure")).toHaveCount(3);
  await expect(written).toHaveValue(
    /^<div data-gallery="">(?:<figure[^>]*><img[^>]*><\/figure>){3}<\/div><p>After<\/p>$/u,
  );
  await writeSource(
    frame,
    `<p>Before</p>${image("side.png")}<div data-gallery>${image("front.png")}${image("back.png")}</div>`,
  );
  await gallery.locator("figure img").first().click();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Backspace");
  await expect(gallery.locator("figure")).toHaveCount(3);
  await expect(written).toHaveValue(
    /^<p>Before<\/p><div data-gallery=""><figure[^>]*data-filename="side\.png"/u,
  );
  await writeSource(
    frame,
    `<div data-gallery>${image("front.png")}${image("back.png")}</div><p><br></p>${image("side.png")}`,
  );
  await gallery.locator("figure img").last().click();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Delete");
  await expect(written).toHaveValue(
    /^<div data-gallery="">[\s\S]*<\/div>(?:<p><br><\/p>)?<figure/u,
  );
  await expect(gallery.locator("figure")).toHaveCount(2);
});

test("the editor's list controls draw their icons on one line", async ({
  frame,
  open,
  page,
  playground,
}) => {
  await open("editor");
  await playground.set("checkLists", true);
  await page
    .getByRole("group", { name: "controls" })
    .getByRole("checkbox", { name: "Checklist", exact: true })
    .check();
  const toolbar = frame.getByRole("toolbar", { name: "Formatting" });
  // An icon's middle, in its drawing's units. The checklist's sat 1.5 units below the others'.
  const middle = (name: string) =>
    toolbar
      .getByRole("button", { name, exact: true })
      .locator("svg path")
      .evaluate((path) => {
        const box = (path as SVGPathElement).getBBox();
        return box.y + box.height / 2;
      });
  await expect(toolbar.getByRole("button", { name: "Checklist", exact: true })).toBeVisible();
  expect(await middle("Checklist")).toBeCloseTo(await middle("Bulleted list"), 1);
});

test("the editor's toolbar leaves out a control the editor can never use, such as Heading 1", async ({
  page,
  frame,
  open,
  playground,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const written = frame.locator('input[name="notes"]');
  const toolbar = frame.getByRole("toolbar", { name: "Formatting" });
  const controls = page.getByRole("group", { name: "controls" });
  const headings = page.getByRole("group", { name: "headings" });
  // A heading that headings leaves out, as it leaves out h1 by default, and Checklist without
  // checkLists, could never act. So they are left out, while Heading 2 is not.
  for (const name of ["Heading 1", "Heading 2", "Checklist"]) {
    await controls.getByRole("checkbox", { name, exact: true }).check();
  }
  await expect(toolbar.getByRole("button", { name: "Heading 2", exact: true })).toBeEnabled();
  await expect(toolbar.getByRole("button", { name: "Heading 1", exact: true })).toHaveCount(0);
  await expect(toolbar.getByRole("button", { name: "Checklist", exact: true })).toHaveCount(0);
  // Without uploads, the file controls are left out too.
  await playground.set("attachments", false);
  await expect(toolbar.getByRole("button", { name: "Bold", exact: true })).toBeVisible();
  await expect(toolbar.getByRole("button", { name: /image|file/iu })).toHaveCount(0);
  // Once headings has h1, Heading 1 is there, and makes one.
  await headings.getByRole("checkbox", { name: "Heading 1", exact: true }).check();
  const first = toolbar.getByRole("button", { name: "Heading 1", exact: true });
  await expect(first).toBeEnabled();
  await caretAtEnd(document, "p", 1);
  await first.click();
  await expect(written).toHaveValue(/<h1>In order to process the claim/u);
  await playground.set("checkLists", true);
  await expect(toolbar.getByRole("button", { name: "Checklist", exact: true })).toBeEnabled();
});

test("the editor's tip follows Source behind More and into its popup, with no resize loop, and stays closed", async ({
  page,
  frame,
  open,
  playground,
}) => {
  // The browser reports a loop of resize observers as an error event, not a thrown error. Each
  // frame in which a callout shows at the page's corner, where Base UI places a card whose anchor
  // has left the page, is counted.
  await page.addInitScript(() => {
    const seen: string[] = [];
    const corner = { frames: 0 };
    Object.assign(window, { seenErrors: seen, cornerFrames: corner });
    window.addEventListener("error", (event) => seen.push(event.message));
    const watch = () => {
      for (const card of document.querySelectorAll<HTMLElement>(".x-govuk-ui-callout")) {
        const box = card.getBoundingClientRect();
        if (getComputedStyle(card).visibility === "visible" && box.top < 40 && box.left < 40) {
          corner.frames++;
        }
      }
      requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
  });
  await open("editor");
  const tip = page.locator(".x-govuk-ui-callout", { hasText: "See what it submits" });
  const toolbar = frame.getByRole("toolbar", { name: "Formatting" });
  // The tip's arrow points at a control, in the toolbar or in More's popup, and the gap between
  // them is the callout's own.
  const near = async (name: string) => {
    const control = (await page.getByRole("button", { name, exact: true }).boundingBox())!;
    const card = (await tip.boundingBox())!;
    const across = Math.abs(card.x + card.width / 2 - (control.x + control.width / 2));
    const between = Math.min(
      Math.abs(card.y - (control.y + control.height)),
      Math.abs(control.y - (card.y + card.height)),
    );
    return across < card.width / 2 && between < 24;
  };
  await expect.poll(() => near("Source")).toBe(true);
  // Narrowed past the workbench's own breakpoint, step by step as a window's edge is dragged,
  // Source moves behind More, and the tip goes with it.
  const { width, height } = page.viewportSize()!;
  for (let step = width; step >= 520; step -= 40) {
    await page.setViewportSize({ width: step, height });
  }
  await expect(toolbar.getByRole("button", { name: "Source", exact: true })).toHaveCount(0);
  await expect.poll(() => near("More formatting")).toBe(true);
  // More's popup shows Source, and the tip points at it there, over the popup, which would
  // otherwise cover its arrow. Once the popup has gone, the tip points at More again, on the side it
  // had.
  const side = await tip.getAttribute("data-side");
  await toolbar.getByRole("button", { name: "More formatting", exact: true }).click();
  await expect.poll(() => near("Source")).toBe(true);
  const shown = await tip.locator(".x-govuk-ui-floating-arrow").evaluate((arrow) => {
    const box = arrow.getBoundingClientRect();
    return arrow.contains(document.elementFromPoint(box.x + box.width / 2, box.y + 3));
  });
  expect(shown).toBe(true);
  await page.keyboard.press("Escape");
  await expect.poll(() => near("More formatting")).toBe(true);
  expect(await tip.getAttribute("data-side")).toBe(side);
  for (let step = 520; step <= width; step += 40) {
    await page.setViewportSize({ width: step, height });
  }
  await page.setViewportSize({ width, height });
  await expect.poll(() => near("Source")).toBe(true);
  // A toolbar of the example's own takes the place of the editor's, and gives it back. Each time,
  // Source leaves the page, and the tip waits out of sight until it finds the next.
  for (const own of [true, false, true, false]) {
    await playground.set("ownToolbar", own);
    await expect.poll(() => near("Source")).toBe(true);
  }
  // Closed, the tip stays away when the example starts again, as it does when someone comes back.
  await tip.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Reset preview" }).click();
  // biome-ignore lint/suspicious/noPlaywrightWaitForTimeout: Only time shows that it stays closed.
  await page.waitForTimeout(400);
  await expect(tip).toHaveCount(0);
  expect(
    await page.evaluate(() => (window as unknown as { seenErrors: string[] }).seenErrors),
  ).toEqual([]);
  expect(
    await page.evaluate(
      () => (window as unknown as { cornerFrames: { frames: number } }).cornerFrames,
    ),
  ).toEqual({ frames: 0 });
});

test("an editor's toolbar of its own keeps a group of its own whole, and never starts or ends its row on a keyline", async ({
  page,
  frame,
  open,
  playground,
}) => {
  // A loop of renders, or of resize observers, is an error event, not a thrown error.
  await page.addInitScript(() => {
    const seen: string[] = [];
    Object.assign(window, { seenErrors: seen });
    window.addEventListener("error", (event) => seen.push(event.message));
  });
  await open("editor");
  await playground.set("tip", false);
  await playground.set("ownToolbar", true);
  const toolbar = frame.getByRole("toolbar", { name: "Formatting" });
  const lists = ["Bulleted list", "Numbered list", "Checklist"];
  const more = toolbar.getByRole("button", { name: "More formatting" });
  // The row's items, in order, as the toolbar draws them once it has measured them.
  const row = () =>
    toolbar.evaluate((element) =>
      element.hasAttribute("data-overflow")
        ? [...element.querySelectorAll<HTMLElement>(":scope > [data-item]")]
            .map((cell) => cell.dataset.item)
            .join(" ")
        : "measuring",
    );
  await expect
    .poll(row)
    .toBe(
      "control control control control control separator control separator control control control control separator control control control",
    );
  // Narrowed step by step, as a window's edge is dragged, the row gives up items from its end, and
  // no keyline is left at either end. The list group stays in the row whole, or waits behind More
  // whole, never split.
  const { width, height } = page.viewportSize()!;
  const inRow = () =>
    toolbar.evaluate(
      (element, names) =>
        names.filter((name) =>
          [...element.querySelectorAll(":scope > [data-item] [aria-label]")].some(
            (control) => control.getAttribute("aria-label") === name,
          ),
        ).length,
      lists,
    );
  let step = width;
  for (; step >= 400; step -= 40) {
    await page.setViewportSize({ width: step, height });
    await expect.poll(row).not.toBe("measuring");
    const cells = (await row()).split(" ");
    expect(cells[0]).toBe("control");
    expect(cells.at(-1)).toBe("control");
    const shown = await inRow();
    expect([0, lists.length]).toContain(shown);
    if (shown === 0) {
      break;
    }
  }
  expect(step).toBeGreaterThanOrEqual(400);
  // Behind More, the lists are together.
  await more.click();
  const overflow = page.getByRole("toolbar", { name: "More formatting" });
  for (const name of lists) {
    await expect(overflow.getByRole("button", { name, exact: true })).toHaveCount(1);
  }
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width, height });
  await expect.poll(row).toContain("separator control control control control separator");
  expect(
    await page.evaluate(() => (window as unknown as { seenErrors: string[] }).seenErrors),
  ).toEqual([]);
});

test("the editor takes part in a Form: its popovers send nothing, it waits for files, and Undo brings back an upload", async ({
  page,
  frame,
  open,
  playground,
}) => {
  await open("editor");
  await playground.set("form", true);
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const toolbar = frame.getByRole("toolbar", { name: "Formatting" });
  const written = frame.locator('input[name="notes"]');
  const save = frame.getByRole("button", { name: "Save notes" });
  const saved = frame.locator(".preview-saved");
  // In a Form, the box is the Form's width, as it is on its own, whatever is inside, and keeps it
  // with its source showing.
  const box = frame.locator(".x-govuk-ui-editor");
  const width = (await frame.locator("form").boundingBox())!.width;
  expect((await box.boundingBox())!.width).toBe(width);
  await toolbar.getByRole("button", { name: "Source" }).click();
  await expect(frame.locator(".x-govuk-ui-editor-source")).toBeVisible();
  expect((await box.boundingBox())!.width).toBe(width);
  // Closing the source gives focus back to the document a frame later, with the editor's own
  // selection. A selection set before then would give way to it.
  await toolbar.getByRole("button", { name: "Source" }).click();
  await expect(document).toBeFocused();
  const square = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAIAQMAAAD+wSzIAAAABlBMVEX///+/v7+jQ3Y5AAAADklEQVQI12P4AIX8EAgALgAD/aNpbtEAAAAASUVORK5CYII=",
    "base64",
  );
  const addImage = async (name: string) => {
    const chooser = page.waitForEvent("filechooser");
    await toolbar.getByRole("button", { name: "Add an image or video" }).click();
    await (await chooser).setFiles([{ name, mimeType: "image/png", buffer: square }]);
  };
  // Enter in the link's popover links the words, and submits nothing, though React passes the
  // popover's submit up to the Form around the editor.
  await selectText(document, "p", 4, 13, 0);
  await toolbar.getByRole("button", { name: "Link", exact: true }).click();
  await page.getByRole("textbox", { name: "Web address" }).fill("www.gov.uk");
  await page.keyboard.press("Enter");
  await expect(written).toHaveValue(/<a href="https:\/\/www\.gov\.uk"[^>]*>applicant<\/a>/u);
  await expect(saved).toHaveText("");
  // While a file is uploading, the Form waits, and the field says why.
  await caretAtEnd(document, "p", 1);
  await addImage("front.png");
  await expect(document.locator("figure progress")).toHaveCount(1);
  await save.click();
  await expect(frame.getByText("Wait for every file to finish uploading")).toBeVisible();
  await expect(saved).toHaveText("");
  await expect(document.locator("figure progress")).toHaveCount(0, { timeout: 5000 });
  await expect(frame.getByText("Wait for every file to finish uploading")).toHaveCount(0);
  await save.click();
  await expect(saved).toHaveText("Saved");
  // An image removed while uploading stops its upload, and Undo brings it back to start again.
  await caretAtEnd(document, "p", 1);
  await addImage("back.png");
  // The image being uploaded cannot be selected, so Safari's Live Text finds no words in it.
  const uploading = document.locator("figure[data-uploading] img");
  expect(
    await uploading.evaluate((image) => {
      const style = getComputedStyle(image);
      return style.userSelect || style.webkitUserSelect;
    }),
  ).toBe("none");
  await uploading.click();
  await frame
    .getByRole("toolbar", { name: "Attachment" })
    .getByRole("button", { name: "Remove" })
    .click();
  await expect(document.locator("figure")).toHaveCount(1);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(document.locator("figure")).toHaveCount(2);
  await expect(document.locator("figure progress")).toHaveCount(0, { timeout: 5000 });
  await expect(written).toHaveValue(/data-filename="back\.png"[^>]*><img src="data:image\/png/u);
  // Undo past an upload that has since finished brings back the image with the upload's result.
  await caretAtEnd(document, "p", 1);
  await addImage("side.png");
  await page.keyboard.type("Side");
  await expect(document.locator("figure progress")).toHaveCount(0, { timeout: 5000 });
  await page.keyboard.press("ControlOrMeta+z");
  await expect(document.locator("figure img").first()).toHaveAttribute("src", /^data:image\/png/u);
  await expect(written).toHaveValue(/data-filename="side\.png"[^>]*><img src="data:image\/png/u);
  // The form's data has the current document, though it is written out a frame later.
  const form = frame.locator("form");
  await caretAtEnd(document, "h2", 0);
  await page.keyboard.type(" Fresh");
  expect(
    await form.evaluate((element) => new FormData(element as HTMLFormElement).get("notes")),
  ).toContain("Fresh");
  // A value set from outside replaces the document, however much was typed since it was written.
  // The paragraph is pressed at its end, clear of the scrollbar, because Lexical keeps the
  // attachment selected until it is.
  const last = document.locator("p").nth(1);
  const line = (await last.boundingBox())!;
  await last.click({ position: { x: line.width - 24, y: line.height / 2 } });
  await page.keyboard.type(" Typed.");
  await expect(written).toHaveValue(/Typed\.<\/p>/u);
  await frame.getByRole("button", { name: "Start again" }).click();
  await expect(written).toHaveValue(/by Friday\.<\/p>$/u);
  await expect(document.locator("figure")).toHaveCount(0);
  await caretAtEnd(document, "p", 1);
  await page.keyboard.type(" Again.");
  await expect(written).toHaveValue(/by Friday\. Again\.<\/p>$/u);
  // Disabled, the editor shows none of its floating tools.
  await caretAtEnd(document, "a", 0);
  const linkTools = frame.getByRole("toolbar", { name: "Link", exact: true });
  await expect(linkTools).toBeVisible();
  await playground.set("disabled", true);
  await expect(linkTools).toHaveCount(0);
  await playground.set("disabled", false);
  // The Form checks a blank document, by the editor's name.
  await document.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await expect(written).toHaveValue("");
  await save.click();
  await expect(frame.getByText("Enter notes for the caseworker")).toBeVisible();
});

test("the editor's prompt mentions a member of the team, and pasted Markdown and links are made good", async ({
  browserName,
  page,
  frame,
  open,
  playground,
}) => {
  await open("editor");
  // Without the code panel, the example runs to the window's bottom, where a prompt's menu meets
  // it.
  await page.getByRole("button", { name: "Hide code panel" }).click();
  await expect(page.locator("#code-panel")).toBeHidden();
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const written = frame.locator('input[name="notes"]');
  // @ opens the team, filtered by the start of the typed words, with the first one highlighted.
  await caretAtEnd(document, "p", 0);
  await page.keyboard.type(" Ask @le");
  const team = page.getByRole("listbox", { name: "Team members" });
  await expect(team.getByRole("option")).toHaveText(["Stanley Baldwin team leader"]);
  await expect(document).toHaveAttribute("aria-activedescendant", /.+/u);
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await expect(team.getByRole("option")).toHaveCount(4);
  // Up from the first option wraps round to the last, and Down from the last to the first.
  await page.keyboard.press("ArrowUp");
  await expect(team.getByRole("option").nth(3)).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowDown");
  await expect(team.getByRole("option").nth(0)).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowDown");
  await expect(team.getByRole("option").nth(1)).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Enter");
  await expect(team).toHaveCount(0);
  await page.keyboard.type("about it.");
  await expect(written).toHaveValue(
    /Ask <span data-mention="person" data-value="baldwin">Stanley Baldwin<\/span> about it\.<\/p>/u,
  );
  await expect(document.locator(".x-govuk-ui-editor-mention")).toHaveText("Stanley Baldwin");
  // Typing with a mention selected types after it, in its line.
  await document.locator(".x-govuk-ui-editor-mention").click();
  await page.keyboard.type(",");
  await expect(written).toHaveValue(/Stanley Baldwin<\/span>, about it\./u);
  // Escape closes the menu, and the trigger stays as typed.
  await page.keyboard.type(" @");
  await expect(team).toBeVisible();
  // The menu is placed relative to the viewport, as the caret is, whatever order the styles load
  // in.
  await expect(page.locator(".x-govuk-ui-editor-prompt", { has: team })).toHaveCSS(
    "position",
    "fixed",
  );
  await page.keyboard.press("Escape");
  await expect(team).toHaveCount(0);
  // In a window too short for the example, the caret is about 150px from the window's bottom. The
  // menu would run off the window below, so it opens above, where there is more room, though not
  // room for all of it. It keeps its place as typing filters it, so its bottom edge stays still.
  const viewport = page.viewportSize()!;
  await page.setViewportSize({ width: viewport.width, height: 440 });
  const line = (await document.locator("p").first().boundingBox())!;
  const emoji = page.getByRole("listbox", { name: "Emoji" });
  const emojiMenu = page.locator(".x-govuk-ui-editor-prompt", { has: emoji });
  const menuBottom = () => emojiMenu.evaluate((menu) => menu.getBoundingClientRect().bottom);
  // A prompt can put in text, such as an emoji found by its name.
  await page.keyboard.type(" :");
  await expect(emoji.getByRole("option")).toHaveCount(14);
  await expect(emojiMenu).toHaveAttribute("data-above", "true");
  const opened = await menuBottom();
  expect(opened).toBeLessThan(line.y + line.height);
  await page.keyboard.type("thu");
  await expect(emoji.getByRole("option")).toHaveText(["👍 Thumbs up", "👎 Thumbs down"]);
  expect(await menuBottom()).toBeCloseTo(opened, 0);
  await page.keyboard.press("Enter");
  await expect(written).toHaveValue(/@ 👍 about it\./u);
  await page.setViewportSize(viewport);
  // Pasted plain text is read as Markdown, and a bare web address as a link.
  await caretAtEnd(document, "p", 1);
  await page.keyboard.press("Enter");
  await paste(document, { "text/plain": "## Next steps\n\n- one\n- **two**" });
  await expect(written).toHaveValue(
    /<h2>Next steps<\/h2><ul><li>one<\/li><li><strong>two<\/strong><\/li><\/ul>$/u,
  );
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await paste(document, { "text/plain": "https://www.gov.uk/browse" });
  await expect(written).toHaveValue(
    /<p><a href="https:\/\/www\.gov\.uk\/browse">https:\/\/www\.gov\.uk\/browse<\/a><\/p>$/u,
  );
  // Word's paragraphs of bullets become a list again, whether or not the editor takes
  // attachments.
  const word = {
    "text/html":
      "<p style='mso-list:l0 level1 lfo1'><span style='mso-list:Ignore'>·</span>First</p><p style='mso-list:l0 level1 lfo1'><span style='mso-list:Ignore'>·</span>Second</p>",
    "text/plain": "First\nSecond",
  };
  await page.keyboard.press("Enter");
  await paste(document, word);
  await expect(written).toHaveValue(/<ul><li>First<\/li><li>Second<\/li><\/ul>$/u);
  await playground.set("attachments", false);
  await caretAtEnd(document, "p", 1);
  await page.keyboard.press("Enter");
  await paste(document, word);
  await expect(written).toHaveValue(/<ul><li>First<\/li><li>Second<\/li><\/ul>$/u);
  // Pasted plain text takes the formatting and colours at the caret, or of the selected words, on
  // every line, as typed text would. Markdown with formatting of its own keeps only its own.
  await writeSource(
    frame,
    '<p>plain <strong>bold</strong> plain</p><p><strong>bold text</strong></p><p><mark style="color: #ca3535"><strong>red text</strong></mark></p><p><em>italic text</em></p>',
  );
  await selectText(document, "p", 4, 4, 1);
  await paste(document, { "text/plain": "XYZ" });
  await expect(written).toHaveValue(/<p><strong>boldXYZ text<\/strong><\/p>/u);
  await selectText(document, "strong", 0, 4, 0);
  await paste(document, { "text/plain": "XYZ" });
  await expect(written).toHaveValue(/^<p>plain <strong>XYZ<\/strong> plain<\/p>/u);
  await selectText(document, "p", 5, 5, 0);
  await paste(document, { "text/plain": "XYZ" });
  await expect(written).toHaveValue(/^<p>plainXYZ <strong>XYZ<\/strong> plain<\/p>/u);
  await selectText(document, "p", 3, 3, 2);
  await paste(document, { "text/plain": "XYZ" });
  await expect(written).toHaveValue(
    /<p><mark style="color: #ca3535"><strong>redXYZ text<\/strong><\/mark><\/p>/u,
  );
  await selectText(document, "p", 6, 6, 3);
  await paste(document, { "text/plain": "one\ntwo" });
  await expect(written).toHaveValue(/<p><em>italicone<\/em><br><em>two text<\/em><\/p>$/u);
  await selectText(document, "p", 7, 7, 1);
  await paste(document, { "text/plain": "*one*" });
  await expect(written).toHaveValue(
    /<p><strong>boldXYZ<\/strong><em>one<\/em><strong> text<\/strong><\/p>/u,
  );
  // A web address pasted straight after a Markdown link's `[text](` stays text, so typing `)` makes
  // the link. So does a link copied alone from the editor. After any other bracket, a pasted
  // address is a link. Firefox gives a copy event made by a script no clipboard to write to.
  const link = '<a href="https://www.gov.uk/browse">https://www.gov.uk/browse</a>';
  await writeSource(frame, `<p>${link}</p><p>Read [the guidance](</p><p>See (</p>`);
  await caretAtEnd(document, "p", 1);
  await paste(document, { "text/plain": "https://www.gov.uk/browse" });
  await expect(written).toHaveValue(
    /<p>Read \[the guidance\]\(https:\/\/www\.gov\.uk\/browse<\/p>/u,
  );
  await page.keyboard.type(")");
  await caretAtEnd(document, "p", 2);
  await paste(document, { "text/plain": "https://www.gov.uk/browse" });
  await expect(written).toHaveValue(
    `<p>${link}</p><p>Read <a href="https://www.gov.uk/browse">the guidance</a></p><p>See (${link}</p>`,
  );
  if (browserName !== "firefox") {
    await writeSource(frame, `<p>${link}</p><p>Read [the guidance](</p>`);
    await selectWhole(document, "a");
    const copied = await document.evaluate((element) => {
      const transfer = new DataTransfer();
      element.dispatchEvent(
        new ClipboardEvent("copy", { clipboardData: transfer, bubbles: true, cancelable: true }),
      );
      return Object.fromEntries(transfer.types.map((type) => [type, transfer.getData(type)]));
    });
    expect(Object.keys(copied)).toContain("application/x-lexical-editor");
    await caretAtEnd(document, "p", 1);
    await paste(document, copied);
    await page.keyboard.type(")");
    await expect(written).toHaveValue(
      `<p>${link}</p><p>Read <a href="https://www.gov.uk/browse">the guidance</a></p>`,
    );
  }
  // Markdown copied from a Markdown or plain text file in VS Code is read as Markdown, though VS
  // Code puts the code's HTML beside it. Code copied from a file in another language stays a code
  // block. VS Code names the file's language in a type of its own, which a script cannot write to
  // Firefox's clipboard.
  const vsCode = (text: string, mode: string) => ({
    "text/plain": text,
    "text/html": `<meta charset='utf-8'><div style="color: #cccccc;background-color: #1f1f1f;font-family: Menlo, Monaco, 'Courier New', monospace;font-weight: normal;font-size: 12px;line-height: 18px;white-space: pre;">${text
      .split("\n")
      .map((line) =>
        line
          ? `<div><span style="color: #cccccc;">${line.replace(/&/gu, "&amp;").replace(/</gu, "&lt;").replace(/>/gu, "&gt;")}</span></div>`
          : "<br>",
      )
      .join("")}</div>`,
    "vscode-editor-data": JSON.stringify({
      version: 1,
      isFromEmptySelection: false,
      multicursorText: null,
      mode,
    }),
  });
  if (browserName !== "firefox") {
    await writeSource(frame, "<p>Notes</p>");
    await caretAtEnd(document, "p");
    await page.keyboard.press("Enter");
    await paste(document, vsCode("> Quoted **bold** line\n\n- one\n- two", "markdown"));
    await expect(written).toHaveValue(
      "<p>Notes</p><blockquote><p>Quoted <strong>bold</strong> line</p></blockquote><ul><li>one</li><li>two</li></ul>",
    );
    await writeSource(frame, "<p>Notes</p>");
    await caretAtEnd(document, "p");
    await page.keyboard.press("Enter");
    await paste(document, vsCode("Hello **there**", "plaintext"));
    await expect(written).toHaveValue("<p>Notes</p><p>Hello <strong>there</strong></p>");
    await writeSource(frame, "<p>Notes</p>");
    await caretAtEnd(document, "p");
    await page.keyboard.press("Enter");
    await paste(document, vsCode("const answer = 42;\nconsole.log(answer);", "javascript"));
    await expect(written).toHaveValue(/^<p>Notes<\/p><pre[^>]*>const answer = 42;/u);
  }
  // With `markdown` off, the address is a link there too, and Markdown from VS Code goes in as
  // text.
  await playground.set("markdown", false);
  await writeSource(frame, "<p>Read [the guidance](</p>");
  await caretAtEnd(document, "p");
  await paste(document, { "text/plain": "https://www.gov.uk/browse" });
  await expect(written).toHaveValue(`<p>Read [the guidance](${link}</p>`);
  if (browserName !== "firefox") {
    await page.keyboard.press("Enter");
    await paste(document, vsCode("Hello **there**", "markdown"));
    await expect(written).toHaveValue(`<p>Read [the guidance](${link}</p><p>Hello **there**</p>`);
  }
});

test("the editor's prompt closes once focus leaves the document, but not for a press on it", async ({
  page,
  frame,
  open,
  playground,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const written = frame.locator('input[name="notes"]');
  const team = page.getByRole("listbox", { name: "Team members" });
  // A press on the menu keeps focus in the document, so the menu stays open.
  await caretAtEnd(document, "p", 0);
  await page.keyboard.type(" @Pitt");
  await expect(team).toHaveText("Nothing found");
  await team.click();
  await expect(document).toBeFocused();
  await expect(team).toHaveText("Nothing found");
  // Focus that leaves the document closes the menu, as for a press on the page around it or in
  // another field, and the document names no suggestion.
  await frame.locator(".x-govuk-ui-hint").first().click();
  await expect(team).toHaveCount(0);
  await caretAtEnd(document, "p", 0);
  await page.keyboard.type(" @");
  await expect(document).toHaveAttribute("aria-activedescendant", /.+/u);
  await playground.text("placeholder").click();
  await expect(team).toHaveCount(0);
  await expect(document).not.toHaveAttribute("aria-activedescendant");
  // Focus that comes back finds the menu closed, as after Escape, and typing goes on in the
  // document.
  await caretAtEnd(document, "p", 0);
  await page.keyboard.type("Bon");
  await expect(written).toHaveValue(/ @Bon<\/p>/u);
  await expect(team).toHaveCount(0);
});

test("the editor's prompt takes no keys until it shows, and says so when a search fails", async ({
  page,
  openCase,
}) => {
  await openCase("prompt-searches");
  const document = page.getByRole("textbox", { name: "Notes" });
  const lines = document.locator("p");
  const team = page.getByRole("listbox", { name: "Team members" });
  await document.click();
  await page.keyboard.type("Ask @Stan");
  // The search has not answered, so users see no menu, and Enter starts a line as ever.
  await page.keyboard.press("Enter");
  await expect(lines).toHaveCount(2);
  await page.keyboard.type("Ask @Stan");
  // The search is asked once typing pauses, so the first presses may come before it.
  await expect(async () => {
    await page.getByRole("button", { name: "Service fails" }).click();
    await expect(team).toHaveText("Nothing found", { timeout: 200 });
  }).toPass();
  // The menu that shows takes Enter, which closes it.
  await page.keyboard.press("Enter");
  await expect(team).toHaveCount(0);
  await expect(lines).toHaveCount(2);
  await page.keyboard.press("Enter");
  await expect(lines).toHaveCount(3);
  await page.keyboard.type("Ask @Stan");
  await expect(async () => {
    await page.getByRole("button", { name: "Service answers" }).click();
    await expect(team).toHaveText("Stanley Baldwin", { timeout: 200 });
  }).toPass();
  await page.keyboard.press("Enter");
  await expect(document.locator("[data-mention]")).toHaveText("Stanley Baldwin");
});

test("closing punctuation chooses the prompt's highlighted suggestion, and follows it", async ({
  browserName,
  page,
  frame,
  open,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const written = frame.locator('input[name="notes"]');
  const team = page.getByRole("listbox", { name: "Team members" });
  const emoji = page.getByRole("listbox", { name: "Emoji" });
  const mention = (value: string, label: string) =>
    `<span data-mention="person" data-value="${value}">${label}</span>`;
  await writeSource(frame, "<p>Ask</p>");
  await caretAtEnd(document, "p");
  // The punctuation goes straight after the mention, so an apostrophe makes it possessive.
  await page.keyboard.type(" @Bon");
  await expect(team.getByRole("option")).toHaveText(["Bonar Law caseworker"]);
  await page.keyboard.type(".");
  await expect(team).toHaveCount(0);
  await page.keyboard.type(" @Stan");
  await expect(team.getByRole("option")).toHaveText(["Stanley Baldwin team leader"]);
  await page.keyboard.type("'s turn");
  // A curly apostrophe chooses too. Playwright types one with no key event, so a script presses it.
  await page.keyboard.type(" @Nev");
  await expect(team.getByRole("option")).toHaveText(["Neville Chamberlain caseworker"]);
  await document.dispatchEvent("keydown", { key: "’", bubbles: true, cancelable: true });
  await expect(team).toHaveCount(0);
  await page.keyboard.type("s");
  // Another prompt's trigger chooses, but a prompt's own trigger starts a new search.
  await page.keyboard.type(" @Ram");
  await expect(team.getByRole("option")).toHaveText(["Ramsay MacDonald decision maker"]);
  await page.keyboard.type(":");
  await expect(team).toHaveCount(0);
  await page.keyboard.type(" :thu");
  await expect(emoji.getByRole("option")).toHaveText(["👍 Thumbs up", "👎 Thumbs down"]);
  await page.keyboard.type(":");
  await expect(emoji.getByRole("option")).toHaveCount(14);
  // Up and Down wrap round at the ends of the list. As they scroll it, the option beyond the
  // highlighted one stays in view too, so users see what comes next.
  const emojiOptions = emoji.getByRole("option");
  const inView = (index: number) =>
    emojiOptions.nth(index).evaluate((option) => {
      const view = option.closest(".x-govuk-ui-scroll-area-viewport")!.getBoundingClientRect();
      const box = option.getBoundingClientRect();
      return box.top >= view.top - 0.5 && box.bottom <= view.bottom + 0.5;
    });
  const press = async (key: string, times: number) => {
    for (let time = 0; time < times; time++) {
      await page.keyboard.press(key);
    }
  };
  await press("ArrowDown", 7);
  await expect(emojiOptions.nth(7)).toHaveAttribute("aria-selected", "true");
  await expect.poll(() => inView(8)).toBe(true);
  await press("ArrowUp", 8);
  await expect(emojiOptions.nth(13)).toHaveAttribute("aria-selected", "true");
  await expect.poll(() => inView(13)).toBe(true);
  await press("ArrowUp", 7);
  await expect(emojiOptions.nth(6)).toHaveAttribute("aria-selected", "true");
  await expect.poll(() => inView(5)).toBe(true);
  await press("ArrowDown", 8);
  await expect(emojiOptions.nth(0)).toHaveAttribute("aria-selected", "true");
  await expect.poll(() => inView(0)).toBe(true);
  await page.keyboard.press("Escape");
  // Punctuation straight after the trigger closes the menu and stays as typed, as in the emoticon
  // :). A comma there still chooses.
  await page.keyboard.type(" :");
  await expect(emoji.getByRole("option")).toHaveCount(14);
  await page.keyboard.type(")");
  await expect(emoji).toHaveCount(0);
  await expect(written).toHaveValue(/ :\)<\/p>$/u);
  await page.keyboard.type(" @");
  await expect(team.getByRole("option")).toHaveCount(4);
  await page.keyboard.type(",");
  await expect(team).toHaveCount(0);
  // The search runs on from the caret to the end of its word, but stops before a possessive. A
  // trigger typed in front of "Baldwin's" searches for "Baldwin" as it opens the menu, and the 's
  // stays after the mention.
  await page.keyboard.type(" Baldwin's turn");
  for (const _ of "Baldwin's turn") {
    await page.keyboard.press("ArrowLeft");
  }
  await page.keyboard.type("@");
  await expect(team.getByRole("option")).toHaveText(["Stanley Baldwin team leader"]);
  await page.keyboard.press("Enter");
  await expect(team).toHaveCount(0);
  await caretAtEnd(document, "p");
  // A trigger opens the menu after an opening bracket too, but not after one inside a word. The
  // space typed next would choose if it had.
  await page.keyboard.type(" (@Bon");
  await expect(team.getByRole("option")).toHaveText(["Bonar Law caseworker"]);
  await page.keyboard.type(")");
  await expect(team).toHaveCount(0);
  await page.keyboard.type(" see(@Bon");
  await expect(written).toHaveValue(/ see\(@Bon<\/p>$/u);
  // Punctuation pressed with Control is a shortcut, which chooses nothing. AltGr, which Windows
  // reports as Control and Alt, types punctuation, which chooses. WebKit drops AltGr from an event
  // made by a script.
  await page.keyboard.type(" @Bon");
  await expect(team.getByRole("option")).toHaveText(["Bonar Law caseworker"]);
  await page.keyboard.press("Control+,");
  if (browserName === "webkit") {
    await page.keyboard.type(";");
  } else {
    await document.dispatchEvent("keydown", {
      key: ";",
      ctrlKey: true,
      altKey: true,
      modifierAltGraph: true,
      bubbles: true,
      cancelable: true,
    });
  }
  await expect(team).toHaveCount(0);
  // With nothing to choose, the menu closes and the punctuation is typed. So is a space.
  await page.keyboard.type(" @Pitt");
  await expect(team).toHaveText("Nothing found");
  await page.keyboard.type(",");
  await expect(team).toHaveCount(0);
  await page.keyboard.type(" @Eden");
  await expect(team).toHaveText("Nothing found");
  await page.keyboard.press("Space");
  await expect(team).toHaveCount(0);
  await page.keyboard.type("too,");
  // The menu's list can lag behind fast typing. Each script types letters and presses a comma at
  // once, before React shows the list for the letters. The list still highlights Neville
  // Chamberlain, as it does for an empty search. The comma chooses him only where he matches the
  // letters. A comma that a script presses types nothing, so the search goes on with the letters.
  const typeAndComma = (letters: string) =>
    document.evaluate((element, letters) => {
      window.document.execCommand("insertText", false, letters);
      element.dispatchEvent(
        new KeyboardEvent("keydown", { key: ",", bubbles: true, cancelable: true }),
      );
    }, letters);
  await page.keyboard.type(" @");
  await expect(team.getByRole("option")).toHaveCount(4);
  await typeAndComma("Ra");
  await expect(team.getByRole("option")).toHaveText(["Ramsay MacDonald decision maker"]);
  await page.keyboard.type(",");
  await expect(team).toHaveCount(0);
  await page.keyboard.type(" @");
  await expect(team.getByRole("option")).toHaveCount(4);
  await typeAndComma("Nev");
  await expect(team).toHaveCount(0);
  await expect(written).toHaveValue(
    `<p>Ask ${mention("law", "Bonar Law")}. ${mention("baldwin", "Stanley Baldwin")}'s turn ${mention("chamberlain", "Neville Chamberlain")}’s ${mention("macdonald", "Ramsay MacDonald")}: :thu: :) ${mention("chamberlain", "Neville Chamberlain")}, ${mention("baldwin", "Stanley Baldwin")}'s turn (${mention("law", "Bonar Law")}) see(@Bon ${mention("law", "Bonar Law")}; @Pitt, @Eden too, ${mention("macdonald", "Ramsay MacDonald")}, ${mention("chamberlain", "Neville Chamberlain")},</p>`,
  );
  // Android's keyboard types a space with no key event that names it. The browser types it, and
  // Lexical reads it from the input event. Chromium types the text of execCommand the same way.
  if (browserName === "chromium") {
    await page.keyboard.type(" @Peel");
    await expect(team).toHaveText("Nothing found");
    await document.evaluate(() => window.document.execCommand("insertText", false, " "));
    await expect(team).toHaveCount(0);
    await expect(written).toHaveValue(/, @Peel <\/p>$/u);
  }
});

test("the editor reads pasted and written HTML as meant, in quotations and code blocks", async ({
  browserName,
  page,
  frame,
  open,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const written = frame.locator('input[name="notes"]');
  // Paragraphs pasted into a quotation's paragraph split it at the caret, as they would outside a
  // quotation, and a list stays whole there.
  await writeSource(frame, "<blockquote><p>Quoted words</p></blockquote>");
  await selectText(document, "blockquote p", 6, 6);
  await paste(document, { "text/html": "<p>One</p><p>Two</p>", "text/plain": "One\n\nTwo" });
  await page.keyboard.type("!");
  await expect(written).toHaveValue("<blockquote><p>QuotedOne</p><p>Two! words</p></blockquote>");
  await caretAtEnd(document, "blockquote p", 1);
  await paste(document, { "text/html": "<ul><li>a</li><li>b</li></ul>", "text/plain": "a\nb" });
  await page.keyboard.type("!");
  await expect(written).toHaveValue(
    "<blockquote><p>QuotedOne</p><p>Two! words</p><ul><li>a</li><li>b!</li></ul></blockquote>",
  );
  // Lines copied in the editor go in the same way, from the editor's own data. Firefox gives a copy
  // event made by a script no clipboard to write to.
  if (browserName !== "firefox") {
    await writeSource(frame, "<p>One</p><p>Two</p><blockquote><p>Quoted words</p></blockquote>");
    await document.evaluate((element) => {
      const [first, second] = element.querySelectorAll("p");
      const range = window.document.createRange();
      range.setStart(first!, 0);
      range.setEnd(second!, second!.childNodes.length);
      window.getSelection()!.removeAllRanges();
      window.getSelection()!.addRange(range);
    });
    await settled(document);
    const copied = await document.evaluate((element) => {
      const transfer = new DataTransfer();
      element.dispatchEvent(
        new ClipboardEvent("copy", { clipboardData: transfer, bubbles: true, cancelable: true }),
      );
      return Object.fromEntries(transfer.types.map((type) => [type, transfer.getData(type)]));
    });
    expect(Object.keys(copied)).toContain("application/x-lexical-editor");
    await selectText(document, "blockquote p", 6, 6);
    await paste(document, copied);
    await page.keyboard.type("!");
    await expect(written).toHaveValue(
      "<p>One</p><p>Two</p><blockquote><p>QuotedOne</p><p>Two! words</p></blockquote>",
    );
  }
  // A code block's HTML often ends with a newline, as Markdown renderers write it, which is no line
  // of its own. Read from the source, or pasted as Markdown, it adds no blank last line. A blank
  // last line of the code's own reads back as it was written.
  await writeSource(frame, "<pre><code>one\ntwo\n</code></pre><p>After</p>");
  await expect(written).toHaveValue("<pre>one\ntwo</pre><p>After</p>");
  await writeSource(frame, "<pre>one\n\n</pre><p>After</p>");
  await expect(written).toHaveValue("<pre>one\n\n</pre><p>After</p>");
  await caretAtEnd(document, "p");
  await page.keyboard.press("Enter");
  await paste(document, { "text/plain": "```\nthree\n```" });
  await expect(written).toHaveValue("<pre>one\n\n</pre><p>After</p><pre>three</pre>");
  // Markdown that writes nothing, such as a comment, goes in as its text.
  await caretAtEnd(document, "p");
  await paste(document, { "text/plain": " <!-- draft -->" });
  await expect(written).toHaveValue(
    "<pre>one\n\n</pre><p>After &lt;!-- draft --&gt;</p><pre>three</pre>",
  );
  // A code block keeps its language as Markdown renderers write it, as a `language-` class on its
  // `<code>` or as `lang` on the `<pre>`, under sugar-high's name for it. `data-language` comes
  // first. A language that sugar-high does not colour is left out. A pasted fence keeps its
  // language too.
  await writeSource(
    frame,
    '<pre><code class="language-ruby">def hello\nend</code></pre><pre lang="py"><code>a = 1\nb = 2</code></pre><pre data-language="go"><code class="language-ruby">x := 1\ny := 2</code></pre><pre><code class="language-klingon">one\ntwo</code></pre><p>After</p>',
  );
  await expect(written).toHaveValue(
    '<pre data-language="ruby">def hello\nend</pre><pre data-language="python">a = 1\nb = 2</pre><pre data-language="go">x := 1\ny := 2</pre><pre>one\ntwo</pre><p>After</p>',
  );
  await caretAtEnd(document, "p");
  await page.keyboard.press("Enter");
  await paste(document, { "text/plain": "```swift\nlet x = 1\n```" });
  await expect(written).toHaveValue(/<p>After<\/p><pre data-language="swift">let x = 1<\/pre>$/u);
});

test("the editor keeps the colours of text copied or dragged within it, and only the colours it offers from elsewhere", async ({
  browserName,
  frame,
  open,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const written = frame.locator('input[name="notes"]');
  // In Firefox, `paste` writes to the clipboard, which takes no data of Lexical's type. Firefox
  // also gives a copy event made by a script no clipboard to write to.
  if (browserName !== "firefox") {
    // Any page can put Lexical's data in the editor's namespace on the clipboard, in its own copy
    // event. The text keeps only its colours, so it cannot load an image or cover the page.
    await writeSource(frame, "<p>Words</p>");
    await caretAtEnd(document, "p");
    await paste(document, {
      "application/x-lexical-editor": JSON.stringify({
        namespace: "x-govuk-ui-editor",
        nodes: [
          {
            type: "text",
            version: 1,
            text: " pasted",
            format: 0,
            detail: 0,
            mode: "normal",
            style:
              "background-image: url(https://www.gov.uk/pixel.gif); position: fixed; color: #ca3535",
          },
        ],
      }),
      "text/plain": " pasted",
    });
    await expect(written).toHaveValue('<p>Words<mark style="color: #ca3535"> pasted</mark></p>');
    expect(
      await document.evaluate((element) =>
        [...element.querySelectorAll<HTMLElement>("[style]")].flatMap((styled) => [
          ...styled.style,
        ]),
      ),
    ).toEqual(["color"]);
    // Text copied within the editor keeps its colours, even one the editor does not offer, which its
    // value can hold.
    await writeSource(frame, '<p>Paid <mark style="color: #00703c">in full</mark></p><p>Owed:</p>');
    await selectText(document, "mark", 0, 7);
    const own = await document.evaluate((element) => {
      const transfer = new DataTransfer();
      element.dispatchEvent(
        new ClipboardEvent("copy", { clipboardData: transfer, bubbles: true, cancelable: true }),
      );
      return Object.fromEntries(transfer.types.map((type) => [type, transfer.getData(type)]));
    });
    await caretAtEnd(document, "p", 1);
    await paste(document, own);
    const kept =
      '<p>Paid <mark style="color: #00703c">in full</mark></p><p>Owed:<mark style="color: #00703c">in full</mark>';
    await expect(written).toHaveValue(`${kept}</p>`);
    // Every Editor writes Lexical's data in the same namespace. Text copied from another Editor,
    // which may offer other colours, keeps only the colours this editor offers or permits, in this
    // editor's notation, as pasted HTML does.
    await paste(document, {
      "application/x-lexical-editor": JSON.stringify({
        namespace: "x-govuk-ui-editor",
        nodes: [
          {
            type: "text",
            version: 1,
            text: " today",
            format: 0,
            detail: 0,
            mode: "normal",
            style: "color: #00703c; background-color: rgb(255, 238, 128)",
          },
        ],
      }),
      "text/plain": " today",
    });
    await expect(written).toHaveValue(
      `${kept}<mark style="background-color: #ffee80"> today</mark></p>`,
    );
  }
  // Dropped text has its colours checked as pasted text does. Text dragged within the editor keeps
  // its colours, even one the editor does not offer.
  await writeSource(frame, '<p>Paid <mark style="color: #00703c">in full</mark></p><p>Owed:</p>');
  await selectText(document, "mark", 0, 7);
  const dragged = await document.evaluate((element) => {
    const transfer = new DataTransfer();
    element
      .querySelector("mark")!
      .dispatchEvent(
        new DragEvent("dragstart", { dataTransfer: transfer, bubbles: true, cancelable: true }),
      );
    return Object.fromEntries(transfer.types.map((type) => [type, transfer.getData(type)]));
  });
  expect(Object.keys(dragged)).toContain("application/x-lexical-drag");
  await drop(document, dragged, "p", 1);
  const moved = '<p>Paid </p><p>Owed:<mark style="color: #00703c">in full</mark>';
  await expect(written).toHaveValue(`${moved}</p>`);
  // Text dragged from another editor, which Lexical drops as its JSON, and HTML dragged from another
  // page keep only the colours this editor offers or permits, in this editor's notation.
  const style = "color: #00703c; background-color: rgb(255, 238, 128)";
  await drop(
    document,
    {
      "application/x-lexical-editor": JSON.stringify({
        namespace: "x-govuk-ui-editor",
        nodes: [
          { type: "text", version: 1, text: " today", format: 0, detail: 0, mode: "normal", style },
        ],
      }),
      "application/x-lexical-drag": JSON.stringify({ editorKey: "another" }),
      "text/plain": " today",
    },
    "p",
    1,
  );
  await expect(written).toHaveValue(
    `${moved}<mark style="background-color: #ffee80"> today</mark></p>`,
  );
  await writeSource(frame, "<p>Paid:</p>");
  await drop(document, { "text/html": `<span style="${style}">by card</span>` }, "p");
  await expect(written).toHaveValue(
    '<p>Paid:<mark style="background-color: #ffee80">by card</mark></p>',
  );
});

test("the editor makes one mark of text in one colour from its toolbar, its value and a paste", async ({
  browserName,
  page,
  frame,
  open,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const toolbar = frame.getByRole("toolbar", { name: "Formatting" });
  const written = frame.locator('input[name="notes"]');
  // Words given the colours of the mark beside them join it.
  await writeSource(
    frame,
    '<p>Paid <mark style="color: #ca3535; background-color: #ffee80">in full</mark></p>',
  );
  await selectText(document, "p", 0, 5);
  await toolbar.getByRole("button", { name: "Colour" }).click();
  await page
    .getByRole("group", { name: "Background colour" })
    .getByRole("button", { name: "Yellow", exact: true })
    .click();
  await toolbar.getByRole("button", { name: "Colour" }).click();
  await page
    .getByRole("group", { name: "Text colour" })
    .getByRole("button", { name: "Red", exact: true })
    .click();
  await expect(document.locator("mark")).toHaveCount(1);
  // Pasted HTML in those colours joins the mark too.
  await caretAtEnd(document, "mark");
  await paste(document, {
    "text/html": '<span style="color: rgb(202, 53, 53); background-color: #ffee80">!</span>',
    "text/plain": "!",
  });
  await expect(written).toHaveValue(
    '<p><mark style="color: #ca3535; background-color: #ffee80">Paid in full!</mark></p>',
  );
  // So does text copied from the editor itself. Firefox gives a copy event made by a script no
  // clipboard to write to.
  if (browserName !== "firefox") {
    await writeSource(
      frame,
      '<p><mark style="color: #ca3535">Paid</mark></p><p>Owed<mark style="color: #ca3535"> in full</mark></p>',
    );
    await selectText(document, "mark", 0, 8, 1);
    const copied = await document.evaluate((element) => {
      const transfer = new DataTransfer();
      element.dispatchEvent(
        new ClipboardEvent("copy", { clipboardData: transfer, bubbles: true, cancelable: true }),
      );
      return Object.fromEntries(transfer.types.map((type) => [type, transfer.getData(type)]));
    });
    await caretAtEnd(document, "mark");
    await paste(document, copied);
    await expect(written).toHaveValue(
      '<p><mark style="color: #ca3535">Paid in full</mark></p><p>Owed<mark style="color: #ca3535"> in full</mark></p>',
    );
  }
});

test("the editor pastes an HTML snippet in Markdown as code, and still reads the Markdown around it", async ({
  page,
  frame,
  open,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const written = frame.locator('input[name="notes"]');
  // An HTML snippet in pasted Markdown, such as an embed code, holds an element that Lexical would
  // drop, such as a script. It goes in as the text copied, as inline code within a line, or as a
  // code block of HTML. The Markdown around it is still read. Other HTML is read as formatting.
  await writeSource(frame, "<p></p>");
  await caretAtEnd(document, "p");
  await paste(document, { "text/plain": "Some <b>well known</b> words" });
  await page.keyboard.press("Enter");
  await paste(document, {
    "text/plain": 'Put <script src="/map.js"></script> at the **end**.',
  });
  await page.keyboard.press("Enter");
  await paste(document, {
    "text/plain":
      'Add **this** to the page:\n\n<div id="map"></div>\n<script src="/map.js"></script>',
  });
  await expect(written).toHaveValue(
    [
      "<p>Some <strong>well known</strong> words</p>",
      '<p>Put <code>&lt;script src="/map.js"&gt;&lt;/script&gt;</code> at the <strong>end</strong>.</p>',
      "<p>Add <strong>this</strong> to the page:</p>",
      '<pre data-language="html">&lt;div id="map"&gt;&lt;/div&gt;\n&lt;script src="/map.js"&gt;&lt;/script&gt;</pre>',
    ].join(""),
  );
});

test("the editor writes typed spaces that HTML would collapse as non-breaking spaces, and reads them back as typed", async ({
  page,
  frame,
  open,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const toolbar = frame.getByRole("toolbar", { name: "Formatting" });
  const written = frame.locator('input[name="notes"]');
  // Typed spaces that HTML would collapse, in a run or at the start of a line, are written as
  // non-breaking spaces. Read back from the value, as Source does, they are the plain spaces that
  // were typed. A code block's spaces, and non-breaking spaces the editor did not write, stay as
  // they are.
  await writeSource(frame, "<p>x</p><pre>  one  two</pre><p>10&nbsp;km, not&nbsp;&nbsp;2</p>");
  await selectWhole(document, "p");
  await page.keyboard.type("  Ring  back   today");
  const typed =
    "<p>&nbsp; Ring&nbsp; back&nbsp; &nbsp;today</p><pre>  one  two</pre><p>10&nbsp;km, not&nbsp;&nbsp;2</p>";
  await expect(written).toHaveValue(typed);
  await toolbar.getByRole("button", { name: "Source" }).click();
  await toolbar.getByRole("button", { name: "Source" }).click();
  await expect(written).toHaveValue(typed);
  await expect(document.locator("p").first()).toHaveJSProperty(
    "textContent",
    "  Ring  back   today",
  );
  // Pasted, the editor's non-breaking spaces read back as plain spaces too. Pasted text with no
  // block around it keeps a non-breaking space at its start.
  await caretAtEnd(document, "p", 0);
  await paste(document, { "text/html": "<p>, then&nbsp; call</p>", "text/plain": ", then  call" });
  await expect(document.locator("p").first()).toHaveJSProperty(
    "textContent",
    "  Ring  back   today, then  call",
  );
  await caretAtEnd(document, "p", 1);
  await paste(document, {
    "text/html": '<a href="https://www.gov.uk/">&nbsp;by</a><strong>&nbsp;car</strong>',
    "text/plain": " by car",
  });
  await expect(written).toHaveValue(
    '<p>&nbsp; Ring&nbsp; back&nbsp; &nbsp;today, then&nbsp; call</p><pre>  one  two</pre><p>10&nbsp;km, not&nbsp;&nbsp;2<a href="https://www.gov.uk/">&nbsp;by</a><strong>&nbsp;car</strong></p>',
  );
});

test("the editor trims the spaces around a link's address, read from the source or pasted", async ({
  page,
  frame,
  open,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const written = frame.locator('input[name="notes"]');
  // A link's address loses the spaces around it, read from the source or pasted, as a browser
  // ignores them. A placeholder link with spaces around its `#` is unwrapped, as one without is.
  await writeSource(frame, '<p>Read <a href=" https://www.gov.uk/browse ">the guidance</a></p>');
  await expect(written).toHaveValue(
    '<p>Read <a href="https://www.gov.uk/browse">the guidance</a></p>',
  );
  await caretAtEnd(document, "p");
  await page.keyboard.press("Enter");
  await paste(document, {
    "text/html":
      '<p>See <a href=" https://www.gov.uk/ ">GOV.UK</a> or <a href=" # ">the top</a></p>',
    "text/plain": "See GOV.UK or the top",
  });
  await expect(written).toHaveValue(
    '<p>Read <a href="https://www.gov.uk/browse">the guidance</a></p><p>See <a href="https://www.gov.uk/">GOV.UK</a> or the top</p>',
  );
});

test("the editor draws a box for each item of an indented checklist, and none beside it", async ({
  page,
  frame,
  open,
  playground,
}) => {
  await open("editor");
  await playground.set("checkLists", true);
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const written = frame.locator('input[name="notes"]');
  await caretAtEnd(document, "p", 1);
  await page.keyboard.press("Enter");
  await page.keyboard.type("[ ] Call back");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Ask for the evidence");
  await page.keyboard.press("Tab");
  await expect(written).toHaveValue(
    /<ul data-checklist=""><li aria-checked="false">Call back<ul data-checklist=""><li aria-checked="false">Ask for the evidence<\/li><\/ul><\/li><\/ul>$/u,
  );
  // Lexical holds the indented list in an item of its own, which draws no box. Each item with
  // words draws one.
  const boxes = await document
    .locator(".x-govuk-ui-editor-checklist li")
    .evaluateAll((items) =>
      items.map((item) => [
        item.textContent,
        getComputedStyle(item, "::before").content !== "none",
      ]),
    );
  expect(boxes).toEqual([
    ["Call back", true],
    ["Ask for the evidence", false],
    ["Ask for the evidence", true],
  ]);
});

test("the editor draws a ticked item's tick in the middle of its box", async ({
  page,
  frame,
  open,
  playground,
}) => {
  await open("editor");
  await playground.set("checkLists", true);
  await writeSource(frame, '<ul data-checklist=""><li aria-checked="true">Call back</li></ul>');
  const item = frame.locator(".x-govuk-ui-editor-content li");
  await expect(item).toHaveAttribute("aria-checked", "true");
  // The box is the item's ::before. The middle of the tick's ink, inside the box's border, is the
  // middle of the box, to within a pixel.
  const inside = await item.evaluate((element) => {
    const box = getComputedStyle(element, "::before");
    const { left, top } = element.getBoundingClientRect();
    const border = Number.parseFloat(box.borderTopWidth);
    return {
      x: left + Number.parseFloat(box.left) + border,
      y: top + Number.parseFloat(box.top) + border,
      size: Number.parseFloat(box.width) - border * 2,
    };
  });
  // A pixel in from each side, so no part of the border, which can fall on a half pixel, is caught.
  const clip = {
    x: inside.x + 1,
    y: inside.y + 1,
    width: inside.size - 2,
    height: inside.size - 2,
  };
  const shot = await page.screenshot({ clip });
  // The middle of the tick's ink, as the box that holds every pixel darker than half way.
  const ink = await page.evaluate(async (png) => {
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();
    const canvas = new OffscreenCanvas(image.width, image.height);
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    const { data, width, height } = context.getImageData(0, 0, image.width, image.height);
    let [left, right, top, bottom] = [width, 0, height, 0];
    for (let row = 0; row < height; row++) {
      for (let column = 0; column < width; column++) {
        if (data[(row * width + column) * 4]! < 128) {
          left = Math.min(left, column);
          right = Math.max(right, column + 1);
          top = Math.min(top, row);
          bottom = Math.max(bottom, row + 1);
        }
      }
    }
    return {
      x: (left + right) / 2 / width,
      y: (top + bottom) / 2 / height,
      left,
      right,
      top,
      bottom,
      width,
      height,
    };
  }, shot.toString("base64"));
  expect(Math.abs(ink.x - 0.5) * clip.width).toBeLessThan(1);
  expect(Math.abs(ink.y - 0.5) * clip.height).toBeLessThan(1);
});

test("the editor reads a ticked checklist item from its source as ticked, in each form it and Lexxy write", async ({
  frame,
  open,
  playground,
}) => {
  await open("editor");
  await playground.set("checkLists", true);
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const written = frame.locator('input[name="notes"]');
  const value =
    '<ul data-checklist=""><li aria-checked="true">Call back</li><li aria-checked="false">Write up</li></ul>';
  // The editor's value, the HTML it copies, which is Lexical's, and Lexxy's value, which keeps no
  // role.
  for (const list of [
    value,
    '<ul __lexicallisttype="check" class="x-govuk-ui-editor-checklist"><li role="checkbox" tabindex="-1" aria-checked="true" value="1" class="x-govuk-ui-editor-checked">Call back</li><li role="checkbox" tabindex="-1" aria-checked="false" value="2" class="x-govuk-ui-editor-unchecked">Write up</li></ul>',
    '<ul><li aria-checked="true" value="1">Call back</li><li aria-checked="false" value="2">Write up</li></ul>',
  ]) {
    await writeSource(frame, list);
    await expect(written).toHaveValue(value);
    await expect(document.getByRole("checkbox", { name: "Call back" })).toBeChecked();
  }
  await playground.set("format", "Markdown");
  await writeSource(frame, "- [x] Call back\n- [ ] Write up");
  await expect(written).toHaveValue("- [x] Call back\n- [ ] Write up");
});

test("the editor reads a task list pasted as Markdown as a checklist, and keeps its boxes as text without checklists", async ({
  page,
  frame,
  open,
  playground,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const written = frame.locator('input[name="notes"]');
  const pasteTasks = async () => {
    await caretAtEnd(document, "p", 1);
    await page.keyboard.press("Enter");
    await paste(document, { "text/plain": "- [x] Done\n- [ ] To do" });
  };
  // Without checklists, each item keeps its box as text, as the Markdown value does.
  await pasteTasks();
  await expect(written).toHaveValue(
    /Friday\.<\/p><ul><li>\[x\] Done<\/li><li>\[ \] To do<\/li><\/ul>$/u,
  );
  await playground.set("checkLists", true);
  await pasteTasks();
  await expect(written).toHaveValue(
    /Friday\.<\/p><ul data-checklist=""><li aria-checked="true">Done<\/li><li aria-checked="false">To do<\/li><\/ul>$/u,
  );
});

test("the editor reads pasted Markdown lists of task and other items as it reads them from its Markdown value", async ({
  page,
  frame,
  open,
  playground,
}) => {
  await open("editor");
  await playground.set("checkLists", true);
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const markdown =
    "- [x] Call back\n- Ask for the evidence\n- [ ] Write up\n\n1. [x] Send the letter\n2. Close the case";
  // Each run of task items in a bulleted list is a checklist of its own. A numbered list has no
  // checklist's items, so its items keep their boxes as text.
  const expected = [
    "UL true Call back",
    "UL - Ask for the evidence",
    "UL false Write up",
    "OL - [x] Send the letter | - Close the case",
  ];
  const lists = () =>
    document.evaluate((element) =>
      [...element.querySelectorAll(":scope > ul, :scope > ol")].map(
        (list) =>
          `${list.tagName} ${[...list.children]
            .map((item) => `${item.getAttribute("aria-checked") ?? "-"} ${item.textContent}`)
            .join(" | ")}`,
      ),
    );
  await caretAtEnd(document, "p", 1);
  await page.keyboard.press("Enter");
  await paste(document, { "text/plain": markdown });
  await expect.poll(async () => (await lists()).slice(1)).toEqual(expected);
  await playground.set("format", "Markdown");
  await writeSource(frame, markdown);
  await expect.poll(lists).toEqual(expected);
});

test("the editor without checklists reads a checklist from HTML as a list that keeps its boxes as text", async ({
  page,
  frame,
  open,
  playground,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const written = frame.locator('input[name="notes"]');
  // From the source, as the editor writes a checklist, and pasted, as GitHub writes one. Nothing
  // could tick a checklist here, so each is a list whose items keep their boxes as text.
  await writeSource(
    frame,
    '<ul data-checklist=""><li aria-checked="true">Call back</li><li aria-checked="false">Write up</li></ul><p>Then</p>',
  );
  await caretAtEnd(document, "p");
  await page.keyboard.press("Enter");
  await paste(document, {
    "text/html":
      '<ul class="contains-task-list"><li class="task-list-item"><input type="checkbox" checked disabled> Send the letter</li></ul>',
    "text/plain": "Send the letter",
  });
  await expect(written).toHaveValue(
    "<ul><li>[x] Call back</li><li>[ ] Write up</li></ul><p>Then</p><ul><li>[x] Send the letter</li></ul>",
  );
  await expect(document.getByRole("checkbox")).toHaveCount(0);
  // The Checklist control could make nothing, so a part of a toolbar of a service's own is
  // disabled, in a quotation as anywhere else. The editor's own toolbar leaves it out.
  await playground.set("ownToolbar", true);
  const quoted = "<blockquote><p>Ring back</p><p>Then write</p></blockquote>";
  await writeSource(frame, quoted);
  await caretAtEnd(document, "blockquote p");
  await expect(
    frame.getByRole("toolbar", { name: "Formatting" }).getByRole("button", { name: "Checklist" }),
  ).toBeDisabled();
  await expect(written).toHaveValue(quoted);
});

test("the editor reads Trix's and Outlook's blank lines as those apps show them", async ({
  frame,
  open,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const written = frame.locator('input[name="notes"]');
  // Trix writes a blank line as a div that holds only a line break, which Lexical would drop. Read
  // from the source, or pasted, each is an empty paragraph, as the editor writes a blank line.
  await writeSource(frame, "<div>One</div><div><br></div><div><br></div><div>Two</div>");
  await expect(written).toHaveValue("<p>One</p><p><br></p><p><br></p><p>Two</p>");
  await caretAtEnd(document, "p", 3);
  await paste(document, {
    "text/html": "<div>Three</div><div><br></div><div>Four<br>Five</div>",
    "text/plain": "Three\n\nFour\nFive",
  });
  await expect(written).toHaveValue(
    "<p>One</p><p><br></p><p><br></p><p>TwoThree</p><p><br></p><p>Four<br>Five</p>",
  );
  // Outlook ends a line with a line break just before a list, which starts a new line anyway. That
  // break adds no blank line, even in a span of its own. A line break with nothing before it on its
  // line shows an empty line. After another break, it goes, because that break makes the line.
  // Alone, it becomes an empty paragraph. A quotation shows its breaks as they are, so it keeps them.
  await writeSource(frame, "<p>Notes</p>");
  await caretAtEnd(document, "p");
  await paste(document, {
    "text/html": [
      "<ul><li>Level 1<br><ul><li>Level 2</li></ul></li></ul>",
      "<div>Intro<span><br></span><ul><li>A</li></ul><br><br><ul><li>B</li></ul><br><ul><li>C</li></ul></div>",
      "<blockquote><br><br><ul><li>D</li></ul></blockquote>",
    ].join(""),
    "text/plain": "Level 1\nLevel 2\nIntro\nA\n\nB\n\nC\n\n\nD",
  });
  await expect(written).toHaveValue(
    [
      "<p>Notes</p><ul><li>Level 1<ul><li>Level 2</li></ul></li></ul>",
      "<p>Intro</p><ul><li>A</li></ul><p><br><br></p><ul><li>B</li></ul><p><br></p><ul><li>C</li></ul>",
      "<blockquote><br><br><ul><li>D</li></ul></blockquote>",
    ].join(""),
  );
});

test("the editor unwraps the layout tables of a pasted email, and keeps tables of data", async ({
  frame,
  open,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const written = frame.locator('input[name="notes"]');
  // Gmail and Apple Mail lay out a message with tables, often nested. Pasted, each layout table
  // becomes what its cells hold, and a cell that shows nothing goes. A table with headers holds
  // data, so it stays, even inside the layout. So does a table of one column pasted alone, as from a
  // spreadsheet.
  await writeSource(frame, "<p></p>");
  await caretAtEnd(document, "p");
  await paste(document, {
    "text/html": [
      '<table role="presentation" width="100%"><tr><td align="center"><table width="600">',
      "<tr><td><p>Hello,</p></td></tr><tr><td>&nbsp;</td></tr>",
      "<tr><td><table><tr><th>Fee</th><th>Amount</th></tr><tr><td>Passport</td><td>£94.50</td></tr></table></td></tr>",
      "<tr><td><p>Thanks,<br>the team</p></td></tr>",
      "</table></td></tr></table>",
      "<table><tr><td>Apples</td></tr><tr><td>Pears</td></tr></table>",
    ].join(""),
    "text/plain": "Hello,\n\nFee\tAmount\nPassport\t£94.50\n\nThanks,\nthe team\n\nApples\nPears",
  });
  await expect(written).toHaveValue(
    [
      "<p>Hello,</p>",
      "<table><tbody><tr><th><p>Fee</p></th><th><p>Amount</p></th></tr><tr><td><p>Passport</p></td><td><p>£94.50</p></td></tr></tbody></table>",
      "<p>Thanks,<br>the team</p>",
      "<table><tbody><tr><td><p>Apples</p></td></tr><tr><td><p>Pears</p></td></tr></tbody></table>",
    ].join(""),
  );
});

test("the editor keeps a table's caption as a paragraph before the table, pasted or read", async ({
  frame,
  open,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const written = frame.locator('input[name="notes"]');
  const table = (caption: string) =>
    `<table><caption>${caption}</caption><tr><th>Fee</th><th>Amount</th></tr><tr><td>Passport</td><td>£94.50</td></tr></table>`;
  const kept = (caption: string) =>
    `<p>${caption}</p><table><tbody><tr><th><p>Fee</p></th><th><p>Amount</p></th></tr><tr><td><p>Passport</p></td><td><p>£94.50</p></td></tr></tbody></table>`;
  // The editor's tables have no caption, as Lexxy's have none. Its words, with their formatting, go
  // in a paragraph before the table.
  await writeSource(frame, "<p></p>");
  await caretAtEnd(document, "p");
  await paste(document, {
    "text/html": table("Fees from <strong>April</strong>"),
    "text/plain": "Fees from April\nFee\tAmount\nPassport\t£94.50",
  });
  await expect(written).toHaveValue(kept("Fees from <strong>April</strong>"));
  await writeSource(frame, table("Fees from May"));
  await expect(written).toHaveValue(kept("Fees from May"));
});

test("the editor keeps the description and caption of an image pasted as a data address", async ({
  frame,
  open,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const written = frame.locator('input[name="notes"]');
  const square =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAIAQMAAAD+wSzIAAAABlBMVEX///+/v7+jQ3Y5AAAADklEQVQI12P4AIX8EAgALgAD/aNpbtEAAAAASUVORK5CYII=";
  const pasteImage = async (html: string) => {
    await writeSource(frame, "<p></p>");
    await caretAtEnd(document, "p");
    await paste(document, { "text/html": html, "text/plain": "" });
    await expect(document.locator("figure")).toHaveCount(1);
    await expect(document.locator("figure progress")).toHaveCount(0, { timeout: 5000 });
  };
  // An image at a web address goes in as it is. One pasted as data, as Google Docs gives one, is
  // stored as a file. Each keeps the description and caption that the HTML gives it.
  await pasteImage('<img src="/assets/photos/admiralty-arch.jpg" alt="Chancellor\'s office">');
  await expect(written).toHaveValue(/alt="Chancellor's office"><\/figure>$/u);
  await pasteImage(`<img src="${square}" alt="Chancellor's office">`);
  await expect(written).toHaveValue(
    /data-content-type="image\/png"[^>]*><img src="data:[^"]+" alt="Chancellor's office" width="8" height="8"><\/figure>$/u,
  );
  await pasteImage(
    `<figure><img src="${square}" alt="The Cabinet Room"><figcaption>10 Downing Street</figcaption></figure>`,
  );
  await expect(written).toHaveValue(
    /alt="The Cabinet Room" width="8" height="8"><figcaption>10 Downing Street<\/figcaption><\/figure>$/u,
  );
});

test("the editor cleans up HTML dropped from another page as it cleans up pasted HTML", async ({
  frame,
  open,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const written = frame.locator('input[name="notes"]');
  // An email's layout table, Trix's blank line, Word's list and a table's caption, pasted.
  const html = [
    '<table role="presentation"><tr><td><p>Hello,</p></td></tr></table>',
    "<div>One</div><div><br></div><div>Two</div>",
    "<p style='mso-list:l0 level1 lfo1'><span style='mso-list:Ignore'>·</span>First</p>",
    "<p style='mso-list:l0 level1 lfo1'><span style='mso-list:Ignore'>·</span>Second</p>",
    "<table><caption>Fees</caption><tr><td>Passport</td></tr></table>",
  ].join("");
  const cleaned =
    "<p>Notes:Hello,</p><p>One</p><p><br></p><p>Two</p><ul><li>First</li><li>Second</li></ul><p>Fees</p><table><tbody><tr><td><p>Passport</p></td></tr></tbody></table>";
  await writeSource(frame, "<p>Notes:</p>");
  await caretAtEnd(document, "p");
  await paste(document, { "text/html": html, "text/plain": "" });
  await expect(written).toHaveValue(cleaned);
  // Dropped, the same HTML goes in the same way.
  await writeSource(frame, "<p>Notes:</p>");
  await drop(document, { "text/html": html, "text/plain": "" }, "p");
  await expect(written).toHaveValue(cleaned);
  // A dropped image that is data is stored as a file, as a pasted one is, not written in whole.
  const square =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAIAQMAAAD+wSzIAAAABlBMVEX///+/v7+jQ3Y5AAAADklEQVQI12P4AIX8EAgALgAD/aNpbtEAAAAASUVORK5CYII=";
  await writeSource(frame, "<p>Notes:</p>");
  await drop(
    document,
    { "text/html": `<img src="${square}" alt="Office">`, "text/plain": "" },
    "p",
  );
  await expect(document.locator("figure")).toHaveCount(1);
  await expect(document.locator("figure progress")).toHaveCount(0, { timeout: 5000 });
  await expect(written).toHaveValue(
    /^<p>Notes:<\/p><figure [^>]*data-filename="pasted-image-\d+\.png"[^>]*><img src="data:[^"]+" alt="Office" width="8" height="8"><\/figure>$/u,
  );
});

test("the editor reads text dropped from another app as it reads pasted text", async ({
  frame,
  open,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const written = frame.locator('input[name="notes"]');
  // Plain text is read as Markdown, a web address alone becomes a link, and Markdown copied from VS
  // Code is read as Markdown, not as VS Code's HTML of its code.
  const dropped: [Record<string, string>, string][] = [
    [
      { "text/plain": "- Passport\n- **Visa**" },
      "<p>Notes:</p><ul><li>Passport</li><li><strong>Visa</strong></li></ul>",
    ],
    [
      { "text/uri-list": "https://www.gov.uk/", "text/plain": "https://www.gov.uk/" },
      '<p>Notes:<a href="https://www.gov.uk/">https://www.gov.uk/</a></p>',
    ],
    [
      {
        "text/plain": "**Due** by Friday",
        "text/html":
          '<div style="font-family: Menlo, monospace; white-space: pre;"><div><span>**Due** by Friday</span></div></div>',
        "vscode-editor-data": JSON.stringify({ mode: "markdown" }),
      },
      "<p>Notes:<strong>Due</strong> by Friday</p>",
    ],
  ];
  for (const [data, value] of dropped) {
    await writeSource(frame, "<p>Notes:</p>");
    await drop(document, data, "p");
    await expect(written).toHaveValue(value);
  }
});

test("the editor stores an image dropped with its file, with the description its HTML gives", async ({
  frame,
  open,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const written = frame.locator('input[name="notes"]');
  // An image dragged from a page comes as its file and its HTML, as one copied from a page does.
  await writeSource(frame, "<p>Notes:</p>");
  await drop(
    document,
    { "text/html": '<img src="https://www.gov.uk/office.png" alt="Chancellor\'s office">' },
    "p",
    0,
    [
      {
        name: "office.png",
        type: "image/png",
        base64:
          "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAIAQMAAAD+wSzIAAAABlBMVEX///+/v7+jQ3Y5AAAADklEQVQI12P4AIX8EAgALgAD/aNpbtEAAAAASUVORK5CYII=",
      },
    ],
  );
  await expect(document.locator("figure")).toHaveCount(1);
  await expect(document.locator("figure progress")).toHaveCount(0, { timeout: 5000 });
  await expect(written).toHaveValue(
    /data-filename="office\.png"[^>]*><img src="data:image\/png;base64,[^"]+" alt="Chancellor's office" width="8" height="8"><\/figure>/u,
  );
});

test("the editor takes a colour from HTML only where it can be read as nothing but a colour", async ({
  page,
  frame,
  open,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const written = frame.locator('input[name="notes"]');
  // A colour is read only where it can be read as nothing else. Lexical's CSS parser and the
  // browser end a value in different places after a backslash or a line break, so a value that is
  // one colour to Lexical can be a background image to the browser. The value applies only colours.
  const image = "url(https://www.gov.uk/pixel.gif)";
  await writeSource(
    frame,
    `<p><mark style='color: \\"; background-image: ${image}; x: "'>One</mark> <mark style="color: &quot;x&#10;;background-image:${image};&quot;">two</mark> <mark style='color: red"; background-image: ${image}; x: "'>three</mark> <mark style="color: #ca3535; background-color: rgb(244, 215, 215)">four</mark></p>`,
  );
  await expect(written).toHaveValue(/four<\/mark><\/p>$/u);
  const applied = await written.evaluate((input) => {
    const template = window.document.createElement("template");
    template.innerHTML = (input as HTMLInputElement).value;
    return [...template.content.querySelectorAll<HTMLElement>("[style]")].flatMap((element) => [
      ...element.style,
    ]);
  });
  expect(applied).toEqual(["color", "background-color"]);
  await expect(written).toHaveValue(
    '<p>One two three <mark style="color: #ca3535; background-color: rgb(244, 215, 215)">four</mark></p>',
  );
  // A colour the browser cannot read is dropped. The browser draws such text in the colour around
  // it, which here is the page's blue, a colour the editor offers.
  await page.evaluate(() => window.document.body.style.setProperty("color", "#1d70b8"));
  await writeSource(frame, "<p>Paid:</p>");
  await caretAtEnd(document, "p");
  await paste(document, {
    "text/html":
      '<span style="color: foo; background-color: #ffee80">in</span> <mark style="background-color: foo">full</mark>',
    "text/plain": "in full",
  });
  await expect(written).toHaveValue(
    '<p>Paid:<mark style="background-color: #ffee80">in</mark> full</p>',
  );
  await page.evaluate(() => window.document.body.style.removeProperty("color"));
});

test("the editor drops a pasted colour that the browser takes from the text around it", async ({
  page,
  frame,
  open,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const written = frame.locator('input[name="notes"]');
  // Each of these colours comes from the text around it, which here is the page's blue, a text
  // colour the editor offers. A colour of its own is still kept.
  await page.evaluate(() => window.document.body.style.setProperty("color", "#1d70b8"));
  await writeSource(frame, "<p>Paid:</p>");
  await caretAtEnd(document, "p");
  await page.keyboard.type(" ");
  const words = [
    ["inherit", "in"],
    ["currentcolor", "full"],
    ["unset", "by"],
    ["initial", "card"],
    ["revert", "on"],
    ["var(--undefined)", "4"],
    ["rgb(29, 112, 184)", "October"],
  ];
  await paste(document, {
    "text/html": words
      .map(([colour, word]) => `<span style="color: ${colour}">${word}</span>`)
      .join(" "),
    "text/plain": words.map(([, word]) => word).join(" "),
  });
  await expect(written).toHaveValue(
    '<p>Paid: in full by card on 4 <mark style="color: #1d70b8">October</mark></p>',
  );
  // A background from the text around it is dropped too, here the page's yellow.
  await page.evaluate(() => window.document.body.style.setProperty("color", "#ffee80"));
  await writeSource(frame, "<p>Paid:</p>");
  await caretAtEnd(document, "p");
  await page.keyboard.type(" ");
  await paste(document, {
    "text/html": '<span style="background-color: currentcolor">in full</span>',
    "text/plain": "in full",
  });
  await expect(written).toHaveValue("<p>Paid: in full</p>");
  await page.evaluate(() => window.document.body.style.removeProperty("color"));
});

test("the editor keeps the colours it offers on inline code, and colours a code block only by its syntax", async ({
  page,
  frame,
  open,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const toolbar = frame.getByRole("toolbar", { name: "Formatting" });
  const written = frame.locator('input[name="notes"]');
  // Inline code keeps its colours, written on the code and read back from it. Strikethrough goes
  // inside coloured code, so its line takes the code's colour, as it does in the editor.
  await writeSource(
    frame,
    '<p>A <code>fee</code> and <s><code style="color: #ca3535">rule</code></s></p>',
  );
  await selectText(document, "code", 0, 3);
  await toolbar.getByRole("button", { name: "Colour" }).click();
  await page
    .getByRole("group", { name: "Background colour" })
    .getByRole("button", { name: "Yellow", exact: true })
    .click();
  await expect(written).toHaveValue(
    '<p>A <code style="background-color: #ffee80">fee</code> and <code style="color: #ca3535"><s>rule</s></code></p>',
  );
  // A pasted colour becomes the colour the editor offers that matches it, and a colour it does not
  // offer is dropped.
  await writeSource(frame, "<p>Paid:</p>");
  await caretAtEnd(document, "p");
  await paste(document, {
    "text/html":
      '<code style="background-color: rgb(255, 238, 128); color: oklch(0.2 0 0); font-family: monospace">fee</code>',
    "text/plain": "fee",
  });
  await expect(written).toHaveValue(
    '<p>Paid:<code style="background-color: #ffee80">fee</code></p>',
  );
  // Coloured code of several lines is a code block, which is coloured only by its syntax.
  await writeSource(frame, '<code style="color: #ca3535">one<br>two</code>');
  await expect(written).toHaveValue("<pre>one\ntwo</pre>");
});

test("the editor leaves out copied attachments it does not take, and another editor's unfinished uploads", async ({
  browserName,
  page,
  frame,
  open,
  playground,
}) => {
  test.skip(
    browserName === "firefox",
    "Firefox gives a copy event made by a script no clipboard to write to.",
  );
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const toolbar = frame.getByRole("toolbar", { name: "Formatting" });
  const written = frame.locator('input[name="notes"]');
  const square =
    "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAIAQMAAAD+wSzIAAAABlBMVEX///+/v7+jQ3Y5AAAADklEQVQI12P4AIX8EAgALgAD/aNpbtEAAAAASUVORK5CYII=";
  const image = (name: string) =>
    `<figure data-attachment data-content-type="image/png" data-filename="${name}"><img src="data:image/png;base64,${square}" alt=""></figure>`;
  // A file, a gallery and an image still uploading are copied with the words around them. Between
  // editors, they go as Lexical's JSON, not as HTML.
  await writeSource(
    frame,
    `<p>Before</p><figure data-attachment data-content-type="application/pdf" data-filename="report.pdf"><a href="data:application/pdf;base64,JVBERi0xLjQ=">report.pdf</a></figure><div data-gallery>${image("front.png")}${image("back.png")}</div><p>After</p>`,
  );
  await caretAtEnd(document, "p", 1);
  const chooser = page.waitForEvent("filechooser");
  await toolbar.getByRole("button", { name: "Add an image or video" }).click();
  await (await chooser).setFiles([
    { name: "side.png", mimeType: "image/png", buffer: Buffer.from(square, "base64") },
  ]);
  await page.keyboard.press("ControlOrMeta+a");
  const copied = await document.evaluate((element) => {
    const transfer = new DataTransfer();
    element.dispatchEvent(
      new ClipboardEvent("copy", { clipboardData: transfer, bubbles: true, cancelable: true }),
    );
    return Object.fromEntries(transfer.types.map((type) => [type, transfer.getData(type)]));
  });
  await expect(document.locator("figure progress")).toHaveCount(1);
  // Pasted in the same editor, they go in whole, and the copied image takes its upload's address.
  await caretAtEnd(document, "p", 1);
  await paste(document, copied);
  await expect(document.locator("figure")).toHaveCount(8);
  await expect(document.locator("figure progress")).toHaveCount(0, { timeout: 5000 });
  await expect(written).toHaveValue(
    /data-filename="side\.png"[^>]*><img src="data:image\/png[\s\S]*data-filename="side\.png"[^>]*><img src="data:image\/png/u,
  );
  // An editor that takes no attachments keeps only the words, with an empty line where the gallery
  // was, as from pasted HTML.
  await playground.set("attachments", false);
  await caretAtEnd(document, "p", 1);
  await paste(document, copied);
  await expect(written).toHaveValue(/by Friday\.Before<\/p><p><br><\/p><p>After<\/p>$/u);
  await expect(document.locator("figure")).toHaveCount(0);
  // Started again, the example is another editor. Taking attachments, it takes the file and the
  // gallery, but leaves out the image whose upload belongs to the editor it was copied from.
  // Nothing would ever give that image an address.
  await playground.set("attachments", true);
  await caretAtEnd(document, "p", 1);
  await paste(document, copied);
  await expect(document.locator("figure")).toHaveCount(3);
  await expect(document.locator("figure progress")).toHaveCount(0);
  await expect(written).toHaveValue(
    /by Friday\.Before<\/p><figure[^>]*data-filename="report\.pdf"[\s\S]*<div data-gallery="">[\s\S]*<\/div><p>After<\/p>$/u,
  );
});

test("the editor offers a model's suggestions for selected text, held as it is written", async ({
  page,
  frame,
  open,
  playground,
}) => {
  await open("editor");
  await playground.set("ai", true);
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const written = frame.locator('input[name="notes"]');
  const toolbar = page.getByRole("group", { name: "Suggest an edit" });
  const highlighted = (name: string) =>
    page.evaluate((name) => {
      const ranges = (CSS as unknown as { highlights?: Map<string, Set<Range>> }).highlights?.get(
        name,
      );
      return ranges ? [...ranges].map((range) => range.toString()) : [];
    }, name);
  await expect(toolbar).toHaveCount(0);
  const sentence = "In order to process the claim, please provide the evidence by Friday.";
  // Words the suggestion keeps keep their formatting.
  const evidence = sentence.indexOf("evidence");
  await selectText(document, "p", evidence, evidence + "evidence".length, 1);
  await page.keyboard.press("ControlOrMeta+b");
  await expect(written).toHaveValue(/the <strong>evidence<\/strong> by Friday/u);
  await selectWhole(document, "p", 1);
  await expect(toolbar).toBeVisible();
  await expect(toolbar.getByText("12 words")).toBeVisible();
  await toolbar.getByRole("button", { name: "Shorten" }).click();
  await expect(toolbar.getByText("Writing a suggestion…")).toBeVisible();
  // The selection is kept while the suggestion is written, and moves with the text as the user
  // keeps typing before it.
  expect(await highlighted("x-govuk-ui-editor-held")).toEqual([sentence]);
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.type("Note: ");
  await expect.poll(() => highlighted("x-govuk-ui-editor-held")).toEqual([sentence]);
  await expect(toolbar.locator(".x-govuk-ui-editor-ai-proposal")).toContainText(
    "To process the claim, provide the evidence by Friday.",
    { timeout: 5000 },
  );
  await toolbar.getByRole("button", { name: "Replace" }).click();
  await expect(written).toHaveValue(
    /<p>Note: To process the claim, provide the <strong>evidence<\/strong> by Friday\.<\/p>/u,
  );
  expect(await highlighted("x-govuk-ui-editor-inserted")).toEqual([
    "To process the claim, provide the evidence by Friday.",
  ]);
  // An instruction the example cannot follow says so, and Escape closes the toolbar.
  await selectText(document, "p", 0, 12, 0);
  await toolbar.getByRole("button", { name: "Ask AI" }).click();
  const prompt = page.getByRole("textbox", { name: "Describe the change" });
  await prompt.fill("Translate to");
  await confirmComposition(prompt);
  await page.keyboard.type(" Welsh");
  await expect(prompt).toHaveValue("Translate to Welsh");
  await page.getByRole("button", { name: "Request suggestion" }).click();
  await expect(toolbar.getByRole("alert")).toContainText("can only shorten text", {
    timeout: 5000,
  });
  await page.keyboard.press("Escape");
  await expect(toolbar).toHaveCount(0);
  // biome-ignore lint/suspicious/noPlaywrightWaitForTimeout: Only time shows that it stays closed.
  await page.waitForTimeout(400);
  await expect(toolbar).toHaveCount(0);
});

test("the editor puts in a model's Markdown code block without a blank last line", async ({
  page,
  frame,
  open,
  playground,
}) => {
  await open("editor");
  await playground.set("ai", true);
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const written = frame.locator('input[name="notes"]');
  const toolbar = page.getByRole("group", { name: "Suggest an edit" });
  // The example answers in Markdown, with a fence around the selection. Marked ends the code with
  // a newline, which is no line of the code.
  await selectWhole(document, "p", 1);
  await toolbar.getByRole("button", { name: "Ask AI" }).click();
  await page.getByRole("textbox", { name: "Describe the change" }).fill("Put this in a code block");
  await page.getByRole("button", { name: "Request suggestion" }).click();
  await toolbar.getByRole("button", { name: "Replace" }).click({ timeout: 5000 });
  await expect(written).toHaveValue(
    /<\/ul><pre>In order to process the claim, please provide the evidence by Friday\.<\/pre>$/u,
  );
});

test("the editor keeps its toolbar to a row, edits its source, writes Markdown and takes one line", async ({
  page,
  frame,
  open,
  playground,
}) => {
  await open("editor");
  const toolbar = frame.getByRole("toolbar", { name: "Formatting" });
  const written = frame.locator('input[name="notes"]');
  // The source is an editable Code block of the HTML, one block on each line, in the document's own
  // space. The toolbar stays there, greyed, and the source is read back as the document. Source is
  // in the example's toolbar from the start.
  await expect(
    page
      .getByRole("group", { name: "controls" })
      .getByRole("checkbox", { name: "Source", exact: true }),
  ).toBeChecked();
  const box = frame.locator(".x-govuk-ui-editor");
  const standing = (await box.boundingBox())!;
  const started = await written.inputValue();
  // A tip points at Source until the source is shown.
  const tip = page.locator(".x-govuk-ui-callout", { hasText: "See what it submits" });
  await expect(tip).toBeVisible();
  await toolbar.getByRole("button", { name: "Source" }).click();
  await expect(tip).toHaveCount(0);
  const source = frame.getByRole("textbox", {
    name: "Notes for the caseworker The document's source",
  });
  await expect(source).toBeFocused();
  const showing = (await box.boundingBox())!;
  expect(Math.abs(showing.height - standing.height)).toBeLessThan(2);
  expect(showing.width).toBe(standing.width);
  await expect(source).toHaveValue(
    /^<h2>Visit on 4 October<\/h2>\n<p>The applicant [^\n]*<\/p>\n<ul>\n {2}<li>the <a href/u,
  );
  await expect(frame.locator(".x-govuk-ui-editor-source .x-govuk-ui-code-line-number")).toHaveCount(
    7,
  );
  await expect(toolbar.getByRole("button", { name: "Bold" })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await expect(toolbar.getByRole("button", { name: "Undo" })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  // Typed at the end of the longest line, the text stays aligned with its colours. The region
  // scrolls to the caret, and the text box never scrolls by itself.
  await source.evaluate((element: HTMLTextAreaElement) => {
    const end = element.value.indexOf("</p>");
    element.setSelectionRange(end, end);
  });
  await page.keyboard.type(" They rang back on Tuesday.");
  await expect(
    frame.locator(".x-govuk-ui-editor-source .x-govuk-ui-code-block-code"),
  ).toContainText("rang back on Tuesday.");
  expect(await source.evaluate((element) => [element.scrollLeft, element.scrollTop])).toEqual([
    0, 0,
  ]);
  expect(
    await frame
      .locator(".x-govuk-ui-editor-source .x-govuk-ui-scroll-area-viewport")
      .evaluate((element) => element.scrollLeft),
  ).toBeGreaterThan(0);
  expect((await box.boundingBox())!.width).toBe(standing.width);
  // Laid out to read, the HTML reads back as it was written, except for what was typed.
  await toolbar.getByRole("button", { name: "Source" }).click();
  await expect(written).toHaveValue(
    started.replace("They asked about:</p>", "They asked about: They rang back on Tuesday.</p>"),
  );
  await toolbar.getByRole("button", { name: "Source" }).click();
  await source.fill("<h2>Fresh</h2><p>New <em>words</em></p>");
  await toolbar.getByRole("button", { name: "Source" }).click();
  await expect(
    frame.getByRole("textbox", { name: "Notes for the caseworker" }).locator("h2"),
  ).toHaveText("Fresh");
  await expect(written).toHaveValue("<h2>Fresh</h2><p>New <em>words</em></p>");
  // A long line of code in the document scrolls in its block, and the box keeps its width.
  await frame.getByRole("textbox", { name: "Notes for the caseworker" }).locator("p").click();
  await page.keyboard.type(" ".repeat(2) + "x".repeat(160));
  await toolbar.getByRole("button", { name: "Code", exact: true }).click();
  await expect(frame.locator(".x-govuk-ui-editor-content .x-govuk-ui-editor-code")).toHaveCount(1);
  expect((await box.boundingBox())!.width).toBe(standing.width);
  await toolbar.getByRole("button", { name: "Code", exact: true }).click();
  await expect(frame.locator(".x-govuk-ui-editor-content .x-govuk-ui-editor-code")).toHaveCount(0);
  // Markdown in, Markdown out.
  await playground.set("format", "Markdown");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  await expect(document.locator("h2")).toHaveText("Visit on 4 October");
  await caretAtEnd(document, "p", 1);
  await page.keyboard.type(" Done.");
  await expect(written).toHaveValue(
    /^## Visit on 4 October\n\nThe applicant \*\*confirmed\*\*[\s\S]*\n\n- the \[eligibility rules\]\(https:\/\/www\.gov\.uk\/\)\n- when a decision will come\n\nIn order to process the claim, please provide the evidence by Friday\. Done\.$/u,
  );
  // One line takes no Enter.
  await playground.set("multiLine", false);
  await expect(document).toHaveAttribute("aria-multiline", "false");
  const before = await written.inputValue();
  await page.keyboard.press("Enter");
  await expect(written).toHaveValue(before);
  // As wide as a phone, the toolbar keeps to one row, and what has no space waits behind More.
  await page.getByRole("button", { name: "Phone preview" }).click();
  const phone = page.frameLocator('iframe[title="Editor, as on a phone"]');
  const narrow = phone.getByRole("toolbar", { name: "Formatting" });
  const more = narrow.getByRole("button", { name: "More formatting" });
  await expect(more).toBeVisible();
  const row = (await narrow.boundingBox())!;
  expect((await more.boundingBox())!.y).toBeLessThan(row.y + 12);
  await more.click();
  const rest = phone.getByRole("toolbar", { name: "More formatting" });
  await expect(rest.getByRole("button", { name: "Undo" })).toBeVisible();
  await rest.getByRole("button", { name: "Insert a divider" }).click();
  const small = phone.getByRole("textbox", { name: "Notes for the caseworker" });
  await expect(small.locator("hr")).toHaveCount(1);
  // Mod K opens the link's popover from the document, though the link control waits behind More.
  await page.keyboard.press("Escape");
  await small.locator("h2").click();
  await selectText(small, "h2", 0, 5, 0);
  await page.keyboard.press("ControlOrMeta+k");
  await phone.getByRole("textbox", { name: "Web address" }).fill("www.gov.uk");
  await page.keyboard.press("Enter");
  await expect(phone.locator('input[name="notes"]')).toHaveValue(
    /\[Visit\]\(https:\/\/www\.gov\.uk\)/u,
  );
});

test("the editor pastes code from VS Code as a code block in its language, whatever its font", async ({
  browserName,
  page,
  frame,
  open,
}) => {
  test.skip(
    browserName === "firefox",
    "Firefox's clipboard takes no vscode-editor-data from a script.",
  );
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const written = frame.locator('input[name="notes"]');
  // VS Code writes its HTML in the font chosen in its settings, which may not name monospace.
  const vsCode = (text: string, mode: string) => ({
    "text/plain": text,
    "text/html": `<meta charset='utf-8'><div style="color: #cccccc;background-color: #1f1f1f;font-family: 'Fira Code';font-weight: normal;font-size: 12px;line-height: 18px;white-space: pre;">${text
      .split("\n")
      .map((line) => (line ? `<div><span style="color: #cccccc;">${line}</span></div>` : "<br>"))
      .join("")}</div>`,
    "vscode-editor-data": JSON.stringify({ version: 1, isFromEmptySelection: false, mode }),
  });
  await writeSource(frame, "<p>Notes</p>");
  await caretAtEnd(document, "p");
  await page.keyboard.press("Enter");
  await paste(document, vsCode("const fee = 40;\n\nconsole.log(fee);\n", "typescript"));
  await expect(written).toHaveValue(
    '<p>Notes</p><pre data-language="typescript">const fee = 40;\n\nconsole.log(fee);</pre>',
  );
  // The text of a Markdown file is still read as Markdown.
  await writeSource(frame, "<p>Notes</p>");
  await caretAtEnd(document, "p");
  await page.keyboard.press("Enter");
  await paste(document, vsCode("Paid **in full**", "markdown"));
  await expect(written).toHaveValue("<p>Notes</p><p>Paid <strong>in full</strong></p>");
});

test("the editor pastes plain text's line breaks and blank lines alike, with markdown on or off", async ({
  page,
  frame,
  open,
  playground,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const written = frame.locator('input[name="notes"]');
  // A line break stays a line break, and a run of blank lines starts one new paragraph.
  for (const markdown of [false, true]) {
    await playground.set("markdown", markdown);
    await writeSource(frame, "<p>Visit</p>");
    await caretAtEnd(document, "p");
    await page.keyboard.type(" ");
    await paste(document, { "text/plain": "on 4 October\nat 10am\r\n\n\nBring the forms" });
    await expect(written).toHaveValue("<p>Visit on 4 October<br>at 10am</p><p>Bring the forms</p>");
    // Text dropped from another app goes in as it would be pasted.
    await writeSource(frame, "<p>Visit:</p>");
    await drop(document, { "text/plain": "on 4 October\nat 10am\n\nBring the forms" }, "p");
    await expect(written).toHaveValue("<p>Visit:on 4 October<br>at 10am</p><p>Bring the forms</p>");
  }
});

test("the editor pastes paragraphs of plain Markdown in the formatting at the caret", async ({
  page,
  frame,
  open,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const written = frame.locator('input[name="notes"]');
  // Paragraphs that Markdown gives no formatting take the formatting and colours at the caret, as
  // one paragraph does.
  await writeSource(frame, '<p>Visit <mark style="color: #ca3535"><strong>on</strong></mark></p>');
  await caretAtEnd(document, "p");
  await page.keyboard.type(" ");
  await paste(document, { "text/plain": "4 October\n\nat 10am" });
  await expect(written).toHaveValue(
    '<p>Visit <mark style="color: #ca3535"><strong>on 4 October</strong></mark></p><p><mark style="color: #ca3535"><strong>at 10am</strong></mark></p>',
  );
  // Dropped from another app, they take the formatting and colours at the drop point.
  await writeSource(frame, '<p>Visit <mark style="color: #ca3535"><strong>on:</strong></mark></p>');
  await drop(document, { "text/plain": "4 October\n\nat 10am" }, "p");
  await expect(written).toHaveValue(
    '<p>Visit <mark style="color: #ca3535"><strong>on:4 October</strong></mark></p><p><mark style="color: #ca3535"><strong>at 10am</strong></mark></p>',
  );
  // Markdown with formatting of its own keeps only its own.
  await writeSource(frame, "<p>Visit <strong>on</strong></p>");
  await caretAtEnd(document, "p");
  await paste(document, { "text/plain": "4 *October*\n\nat 10am" });
  await expect(written).toHaveValue(
    "<p>Visit <strong>on</strong>4 <em>October</em></p><p>at 10am</p>",
  );
});

test("the editor without multiLine pastes lines, paragraphs and Markdown on one line", async ({
  page,
  frame,
  open,
  playground,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const written = frame.locator('input[name="notes"]');
  await playground.set("multiLine", false);
  // A run of line breaks becomes one space, and those at either end go.
  await writeSource(frame, "<p>Visit</p>");
  await caretAtEnd(document, "p");
  await page.keyboard.type(" ");
  await paste(document, { "text/plain": "on 4 October\r\nat 10am\n\n" });
  await expect(written).toHaveValue("<p>Visit on 4 October at 10am</p>");
  // A space goes between blocks and in place of a line break. Formatting and links stay.
  await page.keyboard.type(" ");
  await paste(document, {
    "text/html": "<p>with <strong>Baldwin</strong></p><p>and<br>Chamberlain</p>",
    "text/plain": "with Baldwin\n\nand\nChamberlain",
  });
  await page.keyboard.type(" ");
  await paste(document, {
    "text/plain": "## about\n\n- the [rules](https://www.gov.uk/)\n- money",
  });
  // Shift Enter makes no line, as Enter makes none.
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type(".");
  await expect(written).toHaveValue(
    '<p>Visit on 4 October at 10am with <strong>Baldwin</strong> and Chamberlain about the <a href="https://www.gov.uk/">rules</a> money.</p>',
  );
  // With `markdown` off, and with `richText` off, plain text goes in on one line too.
  await playground.set("markdown", false);
  await writeSource(frame, "<p>Visit</p>");
  await caretAtEnd(document, "p");
  await paste(document, { "text/plain": " on 4 October\nat 10am" });
  await expect(written).toHaveValue("<p>Visit on 4 October at 10am</p>");
  await playground.set("richText", false);
  await document.click();
  await page.keyboard.press("ControlOrMeta+a");
  await paste(document, { "text/plain": "Visit\non 4 October" });
  await expect(written).toHaveValue("<p>Visit on 4 October</p>");
});

test("the editor without multiLine drops text on one line, from another editor too", async ({
  page,
  frame,
  open,
  playground,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const written = frame.locator('input[name="notes"]');
  await playground.set("multiLine", false);
  // HTML dropped from another page goes in as it would be pasted.
  await writeSource(frame, "<p>Paid:</p>");
  await drop(
    document,
    { "text/html": "<p>in <strong>full</strong></p><p>by<br>card</p>", "text/plain": "in full" },
    "p",
  );
  await expect(written).toHaveValue("<p>Paid:in <strong>full</strong> by card</p>");
  // Lexical puts in text dragged from another Editor itself, as its data.
  const paragraph = (text: string) => ({
    type: "paragraph",
    version: 1,
    children: [{ type: "text", version: 1, text, format: 0, detail: 0, mode: "normal", style: "" }],
  });
  await writeSource(frame, "<p>Paid:</p>");
  await drop(
    document,
    {
      "application/x-lexical-editor": JSON.stringify({
        namespace: "x-govuk-ui-editor",
        nodes: [paragraph("in full"), paragraph("by card")],
      }),
      "application/x-lexical-drag": JSON.stringify({ editorKey: "another" }),
      "text/plain": "in full\n\nby card",
    },
    "p",
  );
  await expect(written).toHaveValue("<p>Paid:in full by card</p>");
  // Plain text takes dropped lines on one line too.
  await playground.set("richText", false);
  await document.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("Paid:");
  await drop(document, { "text/plain": "in full\nby card" }, "p");
  await expect(written).toHaveValue("<p>Paid:in full by card</p>");
  // Lexical puts in text dragged from another editor into plain text itself too.
  await drop(
    document,
    {
      "text/plain": " today\nby cheque",
      "application/x-lexical-drag": JSON.stringify({ editorKey: "another" }),
    },
    "p",
  );
  await expect(written).toHaveValue("<p>Paid:in full by card today by cheque</p>");
});

test("the editor without multiLine makes no line for an Enter that comes without its key", async ({
  page,
  frame,
  open,
  playground,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const written = frame.locator('input[name="notes"]');
  await playground.set("multiLine", false);
  // Android's keyboards send Enter as a beforeinput alone, with no key that Lexical reads. Some
  // send it as a typed new line.
  const enter = (inputType: string, data: string | null = null) =>
    document.evaluate(
      (element, [inputType, data]) => {
        element.dispatchEvent(
          new InputEvent("beforeinput", { inputType, data, bubbles: true, cancelable: true }),
        );
      },
      [inputType, data] as const,
    );
  await writeSource(frame, "<p>Visit</p>");
  await caretAtEnd(document, "p");
  await enter("insertParagraph");
  await enter("insertLineBreak");
  await enter("insertText", "\n");
  // An input method can end its word with a new line. Firefox ends the word at the input event.
  await document.evaluate((element) => {
    element.dispatchEvent(new CompositionEvent("compositionstart", { data: "", bubbles: true }));
  });
  await document.evaluate((element) => {
    element.dispatchEvent(new CompositionEvent("compositionend", { data: "\n", bubbles: true }));
    element.dispatchEvent(
      new InputEvent("input", { inputType: "insertCompositionText", data: "\n", bubbles: true }),
    );
  });
  await settled(document);
  await expect(written).toHaveValue("<p>Visit</p>");
  // Plain text takes no such Enter either.
  await playground.set("richText", false);
  await document.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("Visit");
  await enter("insertParagraph");
  await enter("insertLineBreak");
  await settled(document);
  await expect(written).toHaveValue("<p>Visit</p>");
});

/**
 * Sends the message that Dragon NaturallySpeaking's web extension sends to make a change, and waits
 * until the page has handled it. Its arguments are where the change starts in the field's text and
 * how long it is, the text to put there, where the selection then starts and how long it is, and a
 * format, such as `bold`. A text of -1 changes only the selection.
 */
async function dictate(page: Page, args: unknown) {
  await page.evaluate(
    (args) =>
      new Promise<void>((done) => {
        // A window's messages arrive in the order they were sent, so this one arrives once the
        // editor has handled Dragon's.
        const handled = (event: MessageEvent) => {
          if (event.data === "handled") {
            window.removeEventListener("message", handled);
            done();
          }
        };
        window.addEventListener("message", handled);
        const payload = { functionId: "makeChanges", args };
        window.postMessage(
          JSON.stringify({ protocol: "nuanria_messaging", type: "request", payload }),
          "*",
        );
        window.postMessage("handled", "*");
      }),
    args,
  );
}

/** Says what the browser runs on, in `navigator.appVersion`, which decides Dragon's line feed. */
async function runOn(page: Page, appVersion: string) {
  await page.evaluate((appVersion) => {
    Object.defineProperty(Navigator.prototype, "appVersion", {
      configurable: true,
      get: () => appVersion,
    });
  }, appVersion);
}

test("the editor makes Dragon NaturallySpeaking's changes where Dragon addresses them in the field", async ({
  page,
  frame,
  open,
  playground,
}) => {
  await open("editor");
  const document = frame.getByRole("textbox", { name: "Notes for the caseworker" });
  const written = frame.locator('input[name="notes"]');
  const selected = () => page.evaluate(() => window.getSelection()?.toString());
  // Dragon runs on Windows, where its extension counts \r\n between lines.
  await runOn(page, "5.0 (Windows NT 10.0; Win64; x64)");
  // A listener added after the editor's counts the messages the editor lets through, which the
  // extension would then handle itself.
  await page.evaluate(() => {
    const counted = window as unknown as { dragonLeft: number };
    counted.dragonLeft = 0;
    window.addEventListener(
      "message",
      (event) => {
        if (String(event.data).includes("nuanria_messaging")) {
          counted.dragonLeft++;
        }
      },
      true,
    );
  });
  const left = () => page.evaluate(() => (window as unknown as { dragonLeft: number }).dragonLeft);

  // Offsets count the whole field's text. "dictating" starts 21 characters into
  // "First paragraph\r\nI'm dictating here", with the caret anywhere.
  const paragraphs = "<p>First paragraph</p><p>I'm dictating here</p>";
  await writeSource(frame, paragraphs);
  await caretAtEnd(document, "p", 1);
  await dictate(page, [21, 9, -1, 21, 9]);
  expect(await selected()).toBe("dictating");
  expect(await left()).toBe(0);
  await dictate(page, [21, 9, "speaking", 29, 0]);
  await settled(document);
  await page.keyboard.type("!");
  await expect(written).toHaveValue("<p>First paragraph</p><p>I'm speaking! here</p>");
  // A final selection outside the field leaves the caret after what was put in.
  await writeSource(frame, paragraphs);
  await caretAtEnd(document, "p", 0);
  await dictate(page, [21, 9, "speaking", -1, 0]);
  await settled(document);
  await page.keyboard.type("!");
  await expect(written).toHaveValue("<p>First paragraph</p><p>I'm speaking! here</p>");
  // A list item is a line, a line break is a line feed, and what the extension does not read, such
  // as a divider or coloured text, counts as "[~]".
  await writeSource(frame, "<ul><li>one apple</li><li>two pears</li></ul>");
  await caretAtEnd(document, "li", 0);
  await dictate(page, [15, 5, "plums", 20, 0]);
  await expect(written).toHaveValue("<ul><li>one apple</li><li>two plums</li></ul>");
  await writeSource(frame, "<p>line one<br>line two</p>");
  await caretAtEnd(document, "p", 0);
  await dictate(page, [15, 3, -1, 15, 3]);
  expect(await selected()).toBe("two");
  await writeSource(frame, "<p>Before</p><hr><p>Dictating here</p>");
  await caretAtEnd(document, "p", 1);
  await dictate(page, [13, 9, -1, 13, 9]);
  expect(await selected()).toBe("Dictating");
  await writeSource(frame, '<p>plain <mark style="color: #ca3535">marked</mark> and after</p>');
  await caretAtEnd(document, "p", 0);
  await dictate(page, [14, 5, -1, 14, 5]);
  expect(await selected()).toBe("after");
  // An emoji counts as two, as the extension counts it.
  await writeSource(frame, "<p>😀 I'm dictating here</p>");
  await caretAtEnd(document, "p", 0);
  await dictate(page, [7, 9, "speaking", 15, 0]);
  await expect(written).toHaveValue("<p>😀 I'm speaking here</p>");
  // Empty text deletes what it addresses, and so does null text.
  await writeSource(frame, "<p>I'm dictating in the main content section</p>");
  await caretAtEnd(document, "p", 0);
  await dictate(page, [4, 10, "", 4, 0]);
  await dictate(page, [0, 4, null, 0, 0]);
  await expect(written).toHaveValue("<p>in the main content section</p>");
  // A change that runs past the end of the field is not made, and the selection stays.
  const three = "<p>First paragraph</p><p>Second paragraph</p><p>Third paragraph</p>";
  await writeSource(frame, three);
  await caretAtEnd(document, "p", 2);
  await dictate(page, [6, 900, "word", 10, 0]);
  await dictate(page, [4, 900, -1, -5, 100]);
  await expect(written).toHaveValue(three);
  // A format formats the final selection, unless the selection is outside the field or collapsed,
  // or the format is unknown. A range only on the line feed between paragraphs is collapsed, and
  // its format would go on the next text typed.
  await writeSource(frame, paragraphs);
  await caretAtEnd(document, "p", 1);
  await dictate(page, [21, 9, -1, 100, 5, "bold"]);
  await dictate(page, [21, 9, -1, 21, 9, "fontName"]);
  await dictate(page, [21, 9, -1, 21, 9, "toString"]);
  await dictate(page, [15, 1, -1, 15, 1, "bold"]);
  await settled(document);
  await page.keyboard.type("!");
  await expect(written).toHaveValue("<p>First paragraph!</p><p>I'm dictating here</p>");
  await dictate(page, [22, 9, -1, 22, 9, "bold"]);
  await expect(written).toHaveValue(
    "<p>First paragraph!</p><p>I'm <strong>dictating</strong> here</p>",
  );
  // A message that is not well formed changes nothing.
  await writeSource(frame, paragraphs);
  await caretAtEnd(document, "p", 1);
  for (const args of ["garbage", { blockStart: 4 }, [], ["4", "9", "Hi", 0, 0], [4, 9, 5, 0, 0]]) {
    await dictate(page, args);
  }
  await expect(written).toHaveValue(paragraphs);
  expect(await left()).toBe(0);
  // In the editor's own fields, such as the link's address, the extension types as it does anywhere.
  await selectText(document, "p", 0, 5, 0);
  await page.keyboard.press("ControlOrMeta+k");
  await expect(page.getByRole("textbox", { name: "Web address" })).toBeFocused();
  await dictate(page, [0, 0, "hijacked", 8, 0]);
  expect(await left()).toBe(1);
  await expect(written).toHaveValue(paragraphs);
  await page.keyboard.press("Escape");
  // On macOS, the extension counts \r between lines.
  await runOn(page, "5.0 (Macintosh; Intel Mac OS X 10_15_7)");
  await caretAtEnd(document, "p", 1);
  await dictate(page, [20, 9, -1, 20, 9]);
  expect(await selected()).toBe("dictating");
  await runOn(page, "5.0 (Windows NT 10.0; Win64; x64)");
  // One line takes a new line as a space.
  await playground.set("multiLine", false);
  await writeSource(frame, "<p>one</p>");
  await caretAtEnd(document, "p", 0);
  await dictate(page, [3, 0, "\r\ntwo", 8, 0]);
  await expect(written).toHaveValue("<p>one two</p>");
  // Plain text takes no format.
  await playground.set("richText", false);
  await document.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("dictating");
  await dictate(page, [0, 9, -1, 0, 9, "bold"]);
  expect(await selected()).toBe("dictating");
  await expect(document.locator("strong")).toHaveCount(0);
});

test("the radios' dot shows on the chosen answer, and jumps to follow a new one", async ({
  frame,
  open,
}) => {
  await open("radios");
  const dot = frame.locator(".x-govuk-ui-radio-dot");
  await frame.getByRole("radio", { name: "Email" }).check();
  await expect(dot).toHaveAttribute("data-shown", "");
  await frame.getByRole("radio", { name: "Phone" }).check();
  await expect
    .poll(async () => {
      const box = await frame
        .locator(".x-govuk-ui-choice-input:checked + .x-govuk-ui-choice-box")
        .boundingBox();
      const mark = await dot.boundingBox();
      return box && mark
        ? Math.abs(box.y + box.height / 2 - (mark.y + mark.height / 2)) < 1
        : false;
    })
    .toBe(true);
});

test("checkboxes clear around an exclusive answer and reveal a follow-up question", async ({
  frame,
  open,
}) => {
  await open("checkboxes");
  await frame.getByLabel("Farm or agricultural waste").check();
  await expect(frame.getByRole("textbox", { name: "Farm name" })).toBeVisible();
  await frame.getByLabel("None of these").check();
  await expect(frame.getByLabel("Farm or agricultural waste")).not.toBeChecked();
  await expect(frame.getByRole("textbox", { name: "Farm name" })).toBeHidden();
  await frame.getByLabel("Waste from mines or quarries").check();
  await expect(frame.getByLabel("None of these")).not.toBeChecked();
});

test("choices are chosen by their letter or number, and a last row takes any other answer", async ({
  page,
  frame,
  open,
  playground,
}) => {
  await open("choices");
  await frame.getByRole("radio", { name: "Email" }).focus();
  await page.keyboard.press("c");
  await expect(frame.getByRole("radio", { name: "Phone call" })).toBeChecked();
  await expect(frame.getByRole("radio", { name: "Phone call" })).toBeFocused();
  // The last row's letter goes to its words, and typing chooses it.
  await page.keyboard.press("e");
  const other = frame.getByRole("textbox", { name: "Another way…" });
  await expect(other).toBeFocused();
  await other.fill("Letter to my agent");
  await expect(frame.getByRole("radio", { name: "Phone call" })).not.toBeChecked();
  await expect(other).toHaveAttribute("name", "contact-other");
  // Numbers work the same way.
  await playground.set("markers", "Numbers");
  await frame.getByRole("radio", { name: "Email" }).focus();
  await page.keyboard.press("2");
  await expect(frame.getByRole("radio", { name: /Text message/u })).toBeChecked();
});

test("a date input fills its fields from its calendar, by keyboard", async ({
  page,
  frame,
  open,
}) => {
  await open("date-input");
  await frame.getByRole("button", { name: "Choose the date from a calendar" }).click();
  const calendar = page.getByRole("region", { name: "Choose the date" });
  await expect(calendar.locator('[aria-current="date"]')).toBeFocused();
  await page.keyboard.press("PageDown");
  await page.keyboard.press("Enter");
  await expect(frame.getByLabel("Month")).not.toHaveValue("");
  await expect(frame.getByRole("status")).toContainText("Your licence starts on");
  await expect(
    frame.getByRole("button", { name: "Choose the date from a calendar" }),
  ).toBeFocused();
  // An error wider than the fields wraps within their width, so they keep their horizontal place.
  const day = frame.getByRole("textbox", { name: "Day" });
  const before = (await day.boundingBox())!.x;
  await page
    .getByRole("group", { name: "Examples" })
    .getByRole("button", { name: "With an error" })
    .click();
  await expect(frame.locator(".x-govuk-ui-error")).toBeVisible();
  expect(Math.abs((await day.boundingBox())!.x - before)).toBeLessThan(1);
});

test("a calendar chooses a date by its keys, a range across two months, and several dates", async ({
  page,
  frame,
  open,
  playground,
}) => {
  await open("calendar");
  const status = frame.getByRole("status");
  // Today's date takes focus first. Right moves a day, and Page Down a month, to the same date.
  const one = frame.getByRole("region", { name: "Choose a date" });
  await one.locator('[aria-current="date"]').focus();
  const focused = async () =>
    new Date(
      `${await one.locator(".x-govuk-ui-calendar-day:focus").getAttribute("data-date")}T12:00`,
    );
  const today = await focused();
  await page.keyboard.press("ArrowRight");
  await expect.poll(async () => (await focused()).getTime() - today.getTime()).toBe(86_400_000);
  const tomorrow = await focused();
  await page.keyboard.press("PageDown");
  await expect.poll(async () => (await focused()).getMonth()).toBe((tomorrow.getMonth() + 1) % 12);
  // Enter chooses the focused day, which the example writes out, without its year.
  const chosen = await one.locator(".x-govuk-ui-calendar-day:focus").getAttribute("aria-label");
  await page.keyboard.press("Enter");
  await expect(status).toHaveText(`You chose ${chosen?.replace(",", "").replace(/ \d{4}$/u, "")}.`);
  await expect(one.locator('[aria-selected="true"]')).toHaveCount(1);
  // A range across two months: its first and last days, and the days between filled.
  await playground.set("mode", "A range");
  await playground.set("months", "Two, side by side");
  const range = frame.getByRole("region", { name: "Dates of your event" });
  const grids = range.getByRole("grid");
  await expect(grids).toHaveCount(2);
  await grids.nth(0).getByRole("button").nth(19).click();
  await expect(status).toHaveText("Now choose the last day.");
  await grids.nth(1).getByRole("button").nth(4).click();
  await expect(status).toHaveText(/^From .+ to .+\.$/u);
  await expect(range.locator("[data-in-range]").first()).toBeVisible();
  // Several dates: each day pressed is chosen, and pressed again, let go.
  await playground.set("mode", "Several dates");
  const several = frame.getByRole("region", { name: "Days you can attend" });
  const days = several.getByRole("grid").first().getByRole("button");
  await days.nth(9).click();
  await days.nth(11).click();
  await expect(status).toHaveText("2 days chosen.");
  await days.nth(9).click();
  await expect(status).toHaveText("1 day chosen.");
});

test("a calendar closed while its month list is open raises no resize loop", async ({
  page,
  frame,
  open,
}) => {
  // The browser reports a loop of resize observers as an error event, not a thrown error.
  await page.addInitScript(() => {
    const seen: string[] = [];
    Object.assign(window, { seenErrors: seen });
    window.addEventListener("error", (event) => seen.push(event.message));
  });
  await open("date-input");
  await frame.getByRole("button", { name: "Choose the date from a calendar" }).click();
  const calendar = page.getByRole("region", { name: "Choose the date" });
  await calendar.locator(".x-govuk-ui-select-trigger").first().click();
  const list = page.locator(".x-govuk-ui-select-popup");
  await expect(list).toBeVisible();
  await list.hover();
  await page.mouse.wheel(0, 240);
  // A press outside closes the list and the calendar together, which shrinks away.
  await page.mouse.click(40, 860);
  await expect(calendar).toHaveCount(0);
  await expect(list).toHaveCount(0);
  expect(
    await page.evaluate(() => (window as unknown as { seenErrors: string[] }).seenErrors),
  ).toEqual([]);
});

test("a long list's highlight follows the keys and the wheel, never against them, and keeps to its row while a key is held", async ({
  page,
  frame,
  open,
}) => {
  await open("date-input");
  await frame.getByRole("button", { name: "Choose the date from a calendar" }).click();
  const calendar = page.getByRole("region", { name: "Choose the date" });
  await calendar.locator(".x-govuk-ui-select-trigger").first().click();
  // The keys start at once, while the list is still growing into place.
  await expect(page.locator(".x-govuk-ui-select-popup")).toBeVisible();
  // For each frame, where the highlight and the highlighted row are in the list's box, how far the
  // list has scrolled, and whether a glide has run past its end without being removed yet. In such
  // a frame, Linux's WebKit puts the highlight short of where the glide ends.
  type Frame = { mark: number; row: number; scroll: number; phase: string; overrun: boolean };
  await page.evaluate(() => {
    const mark = document.querySelector(".x-govuk-ui-select-highlight")!;
    let scroller = mark.parentElement;
    while (scroller && !/auto|scroll/u.test(getComputedStyle(scroller).overflowY)) {
      scroller = scroller.parentElement;
    }
    const frames: Frame[] = [];
    Object.assign(window, { frames_: frames, scroller_: scroller, phase_: "down" });
    const tick = () => {
      const row = document.querySelector(".x-govuk-ui-select-item[data-highlighted]");
      if (row && scroller) {
        const top = scroller.getBoundingClientRect().top;
        frames.push({
          mark: mark.getBoundingClientRect().top - top,
          row: row.getBoundingClientRect().top - top,
          scroll: scroller.scrollTop,
          phase: (window as unknown as { phase_: string }).phase_,
          overrun: mark.getAnimations().some((animation) => {
            const end = animation.effect?.getComputedTiming().endTime;
            return Number(animation.currentTime) > Number(end);
          }),
        });
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const phase = (name: string) =>
    page.evaluate((name) => Object.assign(window, { phase_: name }), name);
  // biome-ignore-start lint/suspicious/noPlaywrightWaitForTimeout: Keys are timed against the glide.
  // Keys pressed one by one down the list, faster than the highlight glides. It chases its row.
  await phase("down");
  for (let press = 0; press < 11; press++) {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(30);
  }
  await phase("down, at rest");
  await page.waitForTimeout(400);
  // A key held up the list. The first press glides, and each repeat, as the browser marks it, goes
  // to its row at once, as a native menu's does. The highlight is therefore on its row in every
  // frame, including the frames the list scrolls in.
  await phase("up");
  await page.keyboard.down("ArrowUp");
  await page.waitForTimeout(250);
  await phase("up, held");
  // The list scrolls back only as the highlight reaches its first row. The key is held past it until
  // a frame shows the list scrolled since the frame before, so that frame falls while the key is
  // held. No set number of repeats is enough, because Linux's WebKit can draw no frame for up to a
  // second, such as after a list scrolls.
  const scrolledWhileHeld = (frames: Frame[]) =>
    frames.some(
      (frame, index) =>
        frame.phase === "up, held" && index > 0 && frame.scroll !== frames[index - 1]!.scroll,
    );
  const framesSoFar = () =>
    page.evaluate(() => (window as unknown as { frames_: Frame[] }).frames_);
  for (
    let repeat = 0;
    repeat < 14 || (repeat < 80 && !scrolledWhileHeld(await framesSoFar()));
    repeat++
  ) {
    await page.keyboard.down("ArrowUp");
    await page.waitForTimeout(30);
  }
  await page.keyboard.up("ArrowUp");
  await phase("up, at rest");
  await page.waitForTimeout(400);
  // The wheel, with no key. The highlight rides with its row.
  await phase("wheel");
  for (let turn = 0; turn < 4; turn++) {
    await page.evaluate(() => {
      (window as unknown as { scroller_: HTMLElement }).scroller_.scrollTop += 37;
    });
    await page.waitForTimeout(60);
  }
  await page.waitForTimeout(200);
  // biome-ignore-end lint/suspicious/noPlaywrightWaitForTimeout: Keys are timed against the glide.
  const frames = await framesSoFar();
  const against: string[] = [];
  const off: string[] = [];
  for (const [index, now] of frames.entries()) {
    const before = frames[index - 1];
    if (!before) {
      continue;
    }
    const move = now.mark - before.mark;
    // A frame in which a glide has overrun its end is not judged, because the browser misplaces
    // the highlight there, not the highlight's code.
    if (
      !now.overrun &&
      ((now.phase === "down" && move < -0.5) ||
        (now.phase.startsWith("up") && !now.phase.includes("rest") && move > 0.5))
    ) {
      against.push(`${now.phase} ${move.toFixed(1)}`);
    }
    if (now.phase === "up, held" && Math.abs(now.mark - now.row) > 0.5) {
      off.push(`${now.phase} ${(now.mark - now.row).toFixed(1)}`);
    }
    if (
      now.phase === "wheel" &&
      Math.abs(now.mark - now.row) > 0.5 &&
      now.scroll === before.scroll
    ) {
      off.push(`${now.phase} ${(now.mark - now.row).toFixed(1)}`);
    }
  }
  expect(frames.filter((frame) => frame.phase === "wheel").length).toBeGreaterThan(5);
  expect(against).toEqual([]);
  // Once the keys stop and the glide ends, and the whole time the wheel turns, it is on its row.
  const last = (name: string) => frames.filter((frame) => frame.phase === name).at(-1)!;
  for (const name of ["down, at rest", "up, at rest", "wheel"]) {
    expect(Math.abs(last(name).mark - last(name).row)).toBeLessThan(0.5);
  }
  expect(off).toEqual([]);
  // The held key scrolled the list, so a frame it scrolled in was checked too.
  expect(scrolledWhileHeld(frames)).toBe(true);
});

test("a date input's fields are dials: an empty one starts from today, and a drag ends where it is let go", async ({
  page,
  frame,
  open,
}) => {
  // The drag ends where it is let go, so the pointer passing over later does not change the field.
  await open("date-input");
  const year = frame.getByRole("textbox", { name: "Year" });
  const place = (await year.boundingBox())!;
  const x = place.x + place.width / 2;
  const y = place.y + place.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let step = 1; step <= 8; step++) {
    await page.mouse.move(x, y + step * 8);
  }
  await page.mouse.move(x + 300, y + 64);
  await page.mouse.up();
  const thisYear = new Date().getFullYear();
  await expect(year).toHaveValue(String(thisYear - 2));
  await page.mouse.move(x, y - 20);
  await page.mouse.move(x, y + 20);
  await expect(year).toHaveValue(String(thisYear - 2));
  await expect(frame.locator(".x-govuk-ui-dial[data-showing]")).toHaveCount(0);
});

test("a date input's field takes its value as it is turned, and typing takes over a turning drum", async ({
  frame,
  open,
}) => {
  await open("date-input");
  const year = frame.getByRole("textbox", { name: "Year" });
  const drum = frame.locator(".x-govuk-ui-dial[data-showing]");
  await year.fill("2000");
  // Its value is the new one at once, before the drum has turned to it.
  const turned = await year.evaluate((field: HTMLInputElement) => {
    field.focus();
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "PageDown", bubbles: true }));
    return new Promise((done) => requestAnimationFrame(() => done(field.value)));
  });
  expect(turned).toBe("2005");
  await expect(drum).toHaveCount(1);
  // What is typed over the drum stays, and the next turn starts from it.
  await year.fill("1990");
  await expect(drum).toHaveCount(0);
  await expect(year).toHaveValue("1990");
  await year.press("ArrowDown");
  await expect(year).toHaveValue("1991");
  await year.press("ArrowDown");
  await year.fill("1960");
  await year.press("ArrowUp");
  await expect(year).toHaveValue("1959");
  await expect(drum).toHaveCount(0);
  await expect(year).toHaveValue("1959");
});

test("a time input turns like a dial when dragged or stepped, and takes typing", async ({
  page,
  frame,
  open,
}) => {
  await open("time-input");
  const hour = frame.getByRole("textbox", { name: "Hour" });
  const minute = frame.getByRole("textbox", { name: "Minute" });
  // Dragging up advances the values, one for each 28 pixels, and settles on the nearest.
  const box = (await hour.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  for (let step = 1; step <= 10; step++) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - step * 9);
  }
  await page.mouse.up();
  await expect(hour).toHaveValue("03");
  await expect(hour).toBeFocused();
  // The arrow keys step it, by 5 minutes here. Up goes to the value above on the drum, Down to the
  // one below, and the values wrap around. The first press on an empty field shows where it
  // starts.
  await minute.focus();
  for (let press = 0; press < 3; press++) {
    await page.keyboard.press("ArrowDown");
  }
  await expect(minute).toHaveValue("10");
  // The drum centres on its field, not on the wider label above it.
  const drum = minute.locator(
    "xpath=following-sibling::*[contains(@class, 'x-govuk-ui-dial-drum')]",
  );
  const [field, turning] = await Promise.all([minute.boundingBox(), drum.boundingBox()]);
  expect(Math.abs(field!.x + field!.width / 2 - (turning!.x + turning!.width / 2))).toBeLessThan(1);
  for (let press = 0; press < 4; press++) {
    await page.keyboard.press("ArrowUp");
  }
  await expect(minute).toHaveValue("50");
  await expect(frame.getByRole("status")).toHaveText("Your appointment starts at 3:50am.");
  // A press without a drag selects the value, ready to type over.
  await minute.click();
  await expect(minute).toBeFocused();
  expect(await minute.evaluate((field: HTMLInputElement) => field.selectionEnd)).toBe(2);
  // Typing accepts any minute, tidied once the field is left.
  await minute.fill("7");
  await hour.focus();
  await expect(minute).toHaveValue("07");
});

test("a file upload lists and removes files", async ({ frame, open }) => {
  await open("file-upload");
  await frame
    .locator('input[type="file"]')
    .setInputFiles([{ name: "passport.jpg", mimeType: "image/jpeg", buffer: Buffer.alloc(2048) }]);
  await expect(frame.locator(".x-govuk-ui-file-upload-name")).toHaveText("passport.jpg");
  // The example refuses a file of another kind. The field keeps the file it had, and so does the
  // input, which the form sends.
  const input = frame.locator('input[type="file"]');
  await input.setInputFiles([
    { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.alloc(16) },
  ]);
  await expect(frame.getByText("The selected file must be a JPG, PNG or PDF.")).toBeVisible();
  await expect(frame.locator(".x-govuk-ui-file-upload-name")).toHaveText("passport.jpg");
  await expect
    .poll(() =>
      input.evaluate((element: HTMLInputElement) =>
        [...(element.files ?? [])].map((file) => file.name),
      ),
    )
    .toEqual(["passport.jpg"]);
  await frame.getByRole("button", { name: "Remove passport.jpg" }).click();
  await expect(frame.getByText("No file chosen")).toBeVisible();
  expect(await input.evaluate((element: HTMLInputElement) => element.files?.length)).toBe(0);
});

test("a combobox narrows as people type, or shows what a search of the service's own finds", async ({
  page,
  frame,
  open,
  playground,
}) => {
  await open("combobox");
  const field = frame.getByRole("combobox", { name: "Which country do you live in?" });
  await field.fill("uni");
  await expect(page.getByRole("option")).toHaveCount(3);
  await page.getByRole("option", { name: "United Kingdom" }).click();
  await expect(frame.getByRole("status")).toHaveText("You chose United Kingdom.");
  // By default, an option matches wherever its label has the text. A search of the service's own
  // finds names that start with it, and the field shows those as they are, with their descriptions.
  await field.fill("land");
  await expect(page.getByRole("option")).toHaveCount(5);
  await page.keyboard.press("Escape");
  await playground.set("ownSearch", true);
  await field.fill("land");
  await expect(page.getByRole("option")).toHaveCount(0);
  await field.fill("sw");
  await expect(page.getByRole("option")).toHaveText([
    "SwedenStarts with what you typed",
    "SwitzerlandStarts with what you typed",
  ]);
  await page.getByRole("option", { name: /Switzerland/u }).click();
  await expect(frame.getByRole("status")).toHaveText("You chose Switzerland.");
  await expect(field).toHaveValue("Switzerland");
  // Typing over the choice keeps what is typed, though each result comes again as a new object.
  await field.fill("Sw");
  await expect(page.getByRole("option")).toHaveCount(2);
  await expect(field).toHaveValue("Sw");
  // The chosen option stays chosen, and is sent, while new results leave it out.
  await field.pressSequentially("x");
  await expect(page.getByRole("option")).toHaveCount(0);
  await expect(field).toHaveValue("Swx");
  await expect(frame.locator('input[name="country"]')).toHaveValue("switzerland");
});

test("a select shows the label of an option from a component of the service's own", async ({
  page,
  frame,
  open,
}) => {
  await open("select");
  const select = frame.getByRole("combobox", { name: "Sort by" });
  await expect(select).toHaveText("Recently published");
  await select.click();
  // Every option is listed once, those from the service's own component in their place.
  await expect(page.getByRole("option")).toHaveText([
    "Recently published",
    "Recently updated",
    "Most views",
    "Most comments",
  ]);
  await page.getByRole("option", { name: "Most comments" }).click();
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await expect(select).toHaveText("Most comments");
  await expect(frame.locator('input[name="sort"]')).toHaveValue("comments");
});

test("a multi-select adds chips, which can be removed", async ({ page, frame, open }) => {
  await open("multi-select");
  const multi = frame.getByRole("combobox", { name: "Which languages do you speak?" });
  await multi.fill("wel");
  await page.getByRole("option", { name: "Welsh" }).click();
  await expect(frame.locator(".x-govuk-ui-chip")).toHaveText(["English", "Welsh"]);
  await frame.getByRole("button", { name: "Remove English" }).click();
  await expect(frame.locator(".x-govuk-ui-chip")).toHaveText(["Welsh"]);
});

/**
 * Checks a part of the page against WCAG in the light theme, and its colours in the dark theme, for
 * a state the sweep does not see, such as an open popup.
 */
async function expectAccessible(page: Page, part: string) {
  for (const theme of ["light", "dark"]) {
    await page.evaluate((chosen) => {
      document.documentElement.dataset.theme = chosen;
    }, theme);
    // Colours ease to the new theme, and contrast is read once they have finished.
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            document
              .getAnimations()
              .filter(
                (animation) =>
                  animation instanceof CSSTransition && animation.playState !== "finished",
              ).length,
        ),
      )
      .toBe(0);
    const axe = new AxeBuilder({ page }).include(part);
    const { violations } = await (theme === "light"
      ? axe.withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      : axe.withRules(["color-contrast"])
    ).analyze();
    expect(violations, theme).toEqual([]);
  }
  await page.evaluate(() => {
    document.documentElement.dataset.theme = "light";
  });
}

test("a tree moves by its keys as WAI-ARIA's tree does, opens its folders, and chooses only a letter", async ({
  page,
  frame,
  open,
  playground,
}) => {
  await open("tree");
  const tree = frame.getByRole("tree", { name: "Which letter do you want to send?" });
  const item = (name: string) => tree.getByRole("treeitem", { name, exact: true });
  const row = (name: string) => item(name).locator(":scope > .x-govuk-ui-tree-row");
  const voices = () => page.evaluate(() => (window as unknown as { voices: number }).voices);
  // It opens three deep, and Tab reaches one item, the first.
  await expect(item("Licences")).toHaveAttribute("aria-expanded", "true");
  await expect(item("Issued")).toHaveAttribute("aria-expanded", "true");
  await expect(tree.locator('[tabindex="0"]')).toHaveCount(1);
  await expect(item("Applications")).toHaveAttribute("tabindex", "0");
  // The right arrow opens a folder, with a sound, then moves into it. The left arrow goes back
  // out, then closes it.
  await page.getByRole("button", { name: "Mute sounds" }).click();
  await item("Applications").focus();
  const before = await voices();
  await page.keyboard.press("ArrowRight");
  await expect(item("Applications")).toHaveAttribute("aria-expanded", "true");
  await expect(item("Applications")).toBeFocused();
  await expect.poll(voices).toBeGreaterThan(before);
  await page.keyboard.press("ArrowRight");
  await expect(item("Decisions")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(item("Information needed")).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(item("Applications")).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(item("Applications")).toHaveAttribute("aria-expanded", "false");
  // Its letters stay in the page, hidden until find in page reaches them.
  await expect(item("Applications").locator(".x-govuk-ui-tree-group").first()).toHaveAttribute(
    "hidden",
    "until-found",
  );
  // Home and End go to the first and last items on show.
  await page.keyboard.press("End");
  await expect(item("Payments")).toBeFocused();
  await page.keyboard.press("Home");
  await expect(item("Applications")).toBeFocused();
  // Typing a letter goes to the next name that starts with it, and again to the one after.
  await page.keyboard.press("l");
  await expect(item("Licences")).toBeFocused();
  await page.keyboard.press("l");
  await expect(item("Licence issued")).toBeFocused();
  // Letters typed together find a name that starts with them all. A pause starts the search again.
  // biome-ignore lint/suspicious/noPlaywrightWaitForTimeout: Tree's type-ahead resets after 500 ms.
  await page.waitForTimeout(600);
  await page.keyboard.type("rep", { delay: 20 });
  await expect(item("Replacement licence sent")).toBeFocused();
  // An asterisk opens every folder beside the item.
  await page.keyboard.press("*");
  await expect(item("Renewals")).toHaveAttribute("aria-expanded", "true");
  // A folder is a heading for its letters, so Enter closes it, and chooses nothing.
  await item("Renewals").focus();
  await page.keyboard.press("Enter");
  await expect(item("Renewals")).toHaveAttribute("aria-expanded", "false");
  await expect(tree.locator('[aria-selected="true"]')).toHaveCount(0);
  // Enter chooses a letter.
  await item("Licence issued").focus();
  await page.keyboard.press("Enter");
  await expect(item("Licence issued")).toHaveAttribute("aria-selected", "true");
  await expect(frame.getByRole("status")).toHaveText("You chose ‘Licence issued’.");
  await expect(frame.locator('input[name="letter"]')).toHaveValue("licence-issued");
  // A press on a folder's row or its chevron opens and closes it, and a press on a letter's row
  // chooses it. Tab then comes back to the item last pressed.
  await row("Payments").click();
  await expect(item("Payments")).toHaveAttribute("aria-expanded", "true");
  await item("Payments").locator(":scope > .x-govuk-ui-tree-row > .x-govuk-ui-tree-toggle").click();
  await expect(item("Payments")).toHaveAttribute("aria-expanded", "false");
  await expect(item("Payments")).toBeFocused();
  await row("Payments").click();
  await row("Refunds").click();
  await row("Part refunds").click();
  await row("Part refund sent").click();
  await expect(frame.getByRole("status")).toHaveText("You chose ‘Part refund sent’.");
  await expect(item("Part refund sent")).toBeFocused();
  await expect(tree.locator('[tabindex="0"]')).toHaveText("Part refund sent");
  // A press beside a row, where the lines are, opens or closes nothing.
  const sent = (await row("Part refund sent").boundingBox())!;
  await page.mouse.click(sent.x - 6, sent.y + sent.height / 2);
  await expect(item("Part refunds")).toHaveAttribute("aria-expanded", "true");
  // GOV.UK's yellow focus shows on the row the keys reach, though the pointer rests on it.
  await page.mouse.move(sent.x + sent.width / 2, sent.y + sent.height / 2);
  await item("Part refund sent").focus();
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowDown");
  await expect(row("Part refund sent").locator(".x-govuk-ui-tree-content")).toHaveCSS(
    "background-color",
    "rgb(255, 221, 0)",
  );
  // A Form focuses a field by its id, which is the tree's. The tree passes focus to that item.
  await item("Part refund sent").evaluate((element) => (element as HTMLElement).blur());
  await tree.focus();
  await expect(item("Part refund sent")).toBeFocused();
  // The sweep sees the tree as it opens. Open four deep, with a letter chosen, it meets WCAG in
  // both themes.
  await expectAccessible(page, ".preview-frame .x-govuk-ui-tree");
  // Where a folder can be chosen too, a press on its row chooses it. Its chevron is then a button
  // of its own, which opens the folder and chooses nothing.
  await playground.set("choose", "Any");
  await frame.getByRole("button", { name: "Expand Applications" }).click();
  await expect(item("Applications")).toHaveAttribute("aria-expanded", "true");
  await expect(item("Applications")).toHaveAttribute("aria-selected", "false");
  await row("Applications").click();
  await expect(item("Applications")).toHaveAttribute("aria-selected", "true");
  await expect(frame.getByRole("status")).toHaveText("You chose ‘Applications’.");
});

test("a tree leaves the keys of a field in an item to the field, and keeps its own on the item", async ({
  page,
  frame,
  open,
  playground,
}) => {
  await open("tree");
  const tree = frame.getByRole("tree", { name: "Which letter do you want to send?" });
  const item = (name: string) => tree.getByRole("treeitem", { name, exact: true });
  // A key on a branch's chevron is the item's, as a key on the item is.
  await playground.set("choose", "Any");
  await frame.getByRole("button", { name: "Expand Applications" }).focus();
  await page.keyboard.press("ArrowDown");
  await expect(item("Licences")).toBeFocused();
  // A service puts fields in an item's row, as its TreeItem's children or badge. The example has
  // none, so the test adds them.
  await item("Licence issued")
    .locator(":scope > .x-govuk-ui-tree-row > .x-govuk-ui-tree-content")
    .evaluate((content) => {
      const note = document.createElement("input");
      note.setAttribute("aria-label", "Note");
      const copies = document.createElement("select");
      copies.setAttribute("aria-label", "Copies");
      copies.append(new Option("1"), new Option("2"));
      const urgent = document.createElement("input");
      urgent.type = "checkbox";
      urgent.setAttribute("aria-label", "Urgent");
      content.append(note, copies, urgent);
    });
  const note = frame.getByRole("textbox", { name: "Note" });
  const chosen = frame.getByRole("status");
  // Letters, Space, Enter and the arrows go to the field, and a press on it chooses nothing.
  await note.click();
  await page.keyboard.type("rep ok");
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Home");
  await expect(note).toBeFocused();
  await expect(note).toHaveValue("rep ok");
  // So does the Enter that confirms an input method's word.
  await confirmComposition(note);
  await frame.getByRole("combobox", { name: "Copies" }).focus();
  await page.keyboard.press("ArrowUp");
  await expect(frame.getByRole("combobox", { name: "Copies" })).toBeFocused();
  await frame.getByRole("checkbox", { name: "Urgent" }).focus();
  await page.keyboard.press("Space");
  await expect(frame.getByRole("checkbox", { name: "Urgent" })).toBeChecked();
  await expect(chosen).toHaveText("");
  // Focus in a field makes its item the tree's Tab stop, so Shift+Tab goes back to the item, whose
  // keys are the tree's.
  await note.focus();
  await page.keyboard.press("Shift+Tab");
  await expect(item("Licence issued")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(chosen).toHaveText("You chose ‘Licence issued’.");
  await page.keyboard.press("ArrowDown");
  await expect(item("Senior licence issued")).toBeFocused();
});

test("a tree select finds an organisation by its name or abbreviation, and chooses it from its tree", async ({
  page,
  frame,
  open,
}) => {
  await open("tree-select");
  const field = frame.getByRole("combobox", { name: "Which organisation do you work for?" });
  await expect(field).toHaveText("Choose an organisation");
  await field.click();
  // The popup is named after the question, and focus starts in its search.
  const popup = page.getByRole("dialog", { name: "Which organisation do you work for?" });
  const search = popup.getByRole("textbox", { name: "Search" });
  const tree = popup.getByRole("tree");
  const item = (name: string) => tree.getByRole("treeitem", { name, exact: true });
  await expect(search).toBeFocused();
  // A search shows each match where it is, with its department open around it, and screen readers
  // hear how many match.
  await search.fill("apha");
  await expect(popup.getByRole("status")).toHaveText("1 result");
  await expect(tree.getByRole("treeitem")).toHaveText([
    /^Department for Environment/u,
    /^Animal and Plant Health Agency/u,
  ]);
  const defra = item("Department for Environment, Food & Rural Affairs");
  await expect(defra).toHaveAttribute("aria-expanded", "true");
  await expect(item("Animal and Plant Health Agency").locator("mark")).toHaveCount(0);
  await search.fill("agency");
  await expect(item("Government Property Agency").locator("mark")).toHaveText("Agency");
  // The sweep sees the page with the popup closed. Open, with a search's matches, it meets WCAG in
  // both themes.
  await expectAccessible(page, ".x-govuk-ui-tree-select-popup");
  // A press on a department opens or closes it, and chooses nothing, so the popup stays open. The
  // same search typed again opens the departments around its matches again.
  await item("Cabinet Office").locator(":scope > .x-govuk-ui-tree-row").click();
  await expect(item("Cabinet Office")).toHaveAttribute("aria-expanded", "false");
  await expect(popup).toHaveCount(1);
  await expect(field).toHaveText("Choose an organisation");
  // A department is chosen as the first item inside it. Found twice, it counts once.
  await search.fill("department for transport");
  await expect(popup.getByRole("status")).toHaveText("1 result");
  const transport = tree.getByRole("treeitem", { name: "Department for Transport", exact: true });
  await expect(transport).toHaveCount(2);
  await expect(transport.first()).toHaveAttribute("aria-expanded", "true");
  await expect(transport.first()).not.toHaveAttribute("aria-selected");
  await expect(transport.last()).toHaveAttribute("aria-selected", "false");
  await search.fill("agencyx");
  await search.fill("agency");
  await expect(item("Cabinet Office")).toHaveAttribute("aria-expanded", "true");
  // The Enter that confirms an input method's word leaves focus in the search.
  await confirmComposition(search);
  await expect(search).toBeFocused();
  // The down arrow moves from the search into the tree, and the up arrow from its first item goes
  // back.
  await search.press("ArrowDown");
  await expect(tree.getByRole("treeitem").first()).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(search).toBeFocused();
  await search.fill("apha");
  await search.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(item("Animal and Plant Health Agency")).toBeFocused();
  // Choosing closes the popup, gives focus back to the field, and sends the organisation's slug.
  await page.keyboard.press("Enter");
  await expect(popup).toHaveCount(0);
  await expect(field).toBeFocused();
  await expect(field).toHaveText("Animal and Plant Health Agency");
  await expect(frame.locator('input[name="organisation"]')).toHaveValue(
    "animal-and-plant-health-agency",
  );
  await expect(frame.getByRole("status")).toHaveText("You chose Animal and Plant Health Agency.");
  // Opened again by the down arrow, as a Select is, the search is empty and the tree is open to the
  // choice, which the down arrow reaches.
  await page.keyboard.press("ArrowDown");
  await expect(search).toHaveValue("");
  await search.press("ArrowDown");
  await expect(item("Animal and Plant Health Agency")).toBeFocused();
  await expect(item("Animal and Plant Health Agency")).toHaveAttribute("aria-selected", "true");
  // A search that finds nothing says so. Escape closes the popup and keeps the choice.
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowUp");
  await expect(search).toBeFocused();
  await search.fill("nothing like this");
  await expect(popup.getByRole("status")).toHaveText("No results found");
  await expect(tree).toHaveCount(0);
  // What the search found stays as the popup fades out, so the whole tree never shows for a moment.
  const shown = await search.evaluate((input) => {
    const closing = input.closest(".x-govuk-ui-tree-select-popup")!;
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    return new Promise((done) =>
      requestAnimationFrame(() =>
        requestAnimationFrame(() => done(closing.querySelectorAll("[role=treeitem]").length)),
      ),
    );
  });
  expect(shown).toBe(0);
  await expect(popup).toHaveCount(0);
  await expect(field).toBeFocused();
  await expect(field).toHaveText("Animal and Plant Health Agency");
});

test("filter chips filter, keep their width, and share one shape behind chosen neighbours", async ({
  page,
  frame,
  open,
}) => {
  await open("filter-chips");
  const approved = frame.getByRole("button", { name: /^Approved/u });
  const width = (await approved.boundingBox())!.width;
  await approved.click();
  await expect(approved).toHaveAttribute("aria-pressed", "true");
  await expect(frame.getByRole("status")).toHaveText("Showing 31 applications");
  // A chip keeps its width as it turns on.
  expect((await approved.boundingBox())!.width).toBe(width);
  // Chosen neighbours share one shape behind them on each row they take, and the chips never move.
  // How many rows they take depends on the typeface's widths, which differ between systems.
  const inReview = frame.getByRole("button", { name: /^In review/u });
  const waiting = frame.getByRole("button", { name: /^Waiting for evidence/u });
  const left = (await waiting.boundingBox())!.x;
  const tracks = frame.locator(".x-govuk-ui-filter-chips-track");
  await waiting.click();
  const rows = new Set(
    await Promise.all(
      [inReview, waiting, approved].map(async (chip) => Math.round((await chip.boundingBox())!.y)),
    ),
  );
  await expect(tracks).toHaveCount(rows.size);
  const review = (await inReview.boundingBox())!;
  const end = (await approved.boundingBox())!;
  // The shapes come to rest over the chips from In review to Approved. Their edges are drawn to
  // whole pixels, so they may sit a pixel either way.
  await expect
    .poll(async () => {
      const boxes = (await Promise.all((await tracks.all()).map((track) => track.boundingBox())))
        .filter((box) => box !== null)
        .sort((a, b) => a.y - b.y || a.x - b.x);
      const first = boxes[0];
      const last = boxes.at(-1);
      return (
        first !== undefined &&
        last !== undefined &&
        Math.abs(first.x - review.x) <= 1 &&
        Math.abs(last.x + last.width - (end.x + end.width)) <= 1
      );
    })
    .toBe(true);
  expect((await waiting.boundingBox())!.x).toBe(left);
  await waiting.click();
  await expect(tracks).toHaveCount(2);
  // A chip left under the pointer removes the colour from its shape at once, so no blue is left
  // beneath it to show through when the pointer moves away.
  await approved.click();
  await expect(tracks).toHaveCount(1);
  await page.mouse.move(0, 0);
  await expect(tracks).toHaveCount(1);
});

test("a slider steps by its step with the arrow keys and says its value in its unit", async ({
  page,
  frame,
  open,
}) => {
  await open("slider");
  const slider = frame.getByRole("slider", { name: "Search radius" });
  await expect(slider).toHaveAttribute("aria-valuenow", "10");
  await expect(frame.getByRole("status")).toHaveText("10 km");
  await slider.focus();
  await page.keyboard.press("ArrowRight");
  await expect(slider).toHaveAttribute("aria-valuenow", "15");
  await expect(frame.getByRole("status")).toHaveText("15 km");
  await page.keyboard.press("End");
  await expect(slider).toHaveAttribute("aria-valuenow", "50");
  await page.keyboard.press("Home");
  await expect(slider).toHaveAttribute("aria-valuenow", "5");
});

test("a one-time code is checked once every slot is filled, clears when wrong and accepts when right", async ({
  frame,
  open,
}) => {
  await open("input-otp");
  const code = frame.getByRole("textbox", { name: "Security code" });
  await code.fill("000000");
  await expect(frame.getByText("The code is incorrect. Check it and try again.")).toBeVisible();
  await expect(code).toHaveValue("");
  // Typing again starts a new attempt, so the error disappears.
  await code.fill("4");
  await expect(frame.getByText("The code is incorrect", { exact: false })).toHaveCount(0);
  await code.fill("482913");
  await expect(frame.getByRole("status")).toHaveText(
    "Code accepted. No verification request was sent.",
  );
});

test("a search box searches on Enter or its button, and asks for something to search for", async ({
  frame,
  open,
}) => {
  await open("search-box");
  const box = frame.getByRole("searchbox", { name: "Search GOV.UK" });
  await box.press("Enter");
  await expect(frame.getByRole("status")).toHaveText("Enter something to search for.");
  await box.fill("passport");
  await frame.getByRole("button", { name: "Search" }).click();
  await expect(frame.getByRole("status")).toHaveText("You searched for “passport”.");
});

test("a switch turns with a press or Space, and says what it did", async ({
  page,
  frame,
  open,
}) => {
  await open("switch");
  const toggle = frame.getByRole("switch", { name: "Email notifications" });
  await expect(toggle).toBeChecked();
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await expect(frame.getByRole("status")).toHaveText("Email notifications are off.");
  await toggle.focus();
  await page.keyboard.press("Space");
  await expect(toggle).toBeChecked();
  await expect(frame.getByRole("status")).toHaveText("Email notifications are on.");
});

test("a toggle group presses one at a time, or several once told to", async ({
  frame,
  open,
  playground,
}) => {
  await open("toggle-group");
  const week = frame.getByRole("button", { name: "Week" });
  const month = frame.getByRole("button", { name: "Month" });
  await expect(week).toHaveAttribute("aria-pressed", "true");
  await month.click();
  await expect(month).toHaveAttribute("aria-pressed", "true");
  await expect(week).toHaveAttribute("aria-pressed", "false");
  await expect(frame.getByRole("status")).toHaveText("Showing appointments by month.");
  await playground.set("multiple", true);
  await frame.getByRole("button", { name: "Day" }).click();
  await expect(frame.getByRole("button", { name: "Day" })).toHaveAttribute("aria-pressed", "true");
  await expect(month).toHaveAttribute("aria-pressed", "true");
});
