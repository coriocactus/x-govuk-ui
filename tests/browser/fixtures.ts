import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { test as base, expect, type Locator, type Page } from "@playwright/test";
import type { ComponentName } from "../../site/catalogue";
import type { CaseName } from "./cases";

/** Where `build-cases.ts` puts the cases for the run. */
export const casesFolder = join(tmpdir(), "x-govuk-ui-browser-cases");

/** The playground's controls, each labelled with its prop's own name. */
export class Playground {
  private readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  switch(name: string) {
    return this.page.getByRole("switch", { name, exact: true });
  }

  select(name: string) {
    return this.page.getByRole("combobox", { name, exact: true });
  }

  number(name: string) {
    return this.page.getByRole("spinbutton", { name, exact: true });
  }

  text(name: string) {
    return this.page.getByRole("textbox", { name, exact: true });
  }

  /**
   * Sets a prop. A boolean turns its switch, a number fills its field, and a string or pattern
   * picks its option.
   */
  async set(name: string, value: boolean | number | string | RegExp) {
    if (typeof value === "boolean") {
      await this.switch(name).setChecked(value);
    } else if (typeof value === "number") {
      await this.number(name).fill(String(value));
    } else {
      await this.select(name).click();
      await this.page.getByRole("option", { name: value }).click();
      // The list is gone before the next setting is touched, so its options are not found again.
      await expect(this.page.getByRole("listbox")).toHaveCount(0);
    }
  }
}

type Fixtures = {
  /** The preview frame, where the example renders. */
  frame: Locator;
  /** Opens a component's page in the workbench. */
  open: (name: ComponentName) => Promise<void>;
  /**
   * Opens a case from `cases.tsx`, alone on its page, for what a service can do and no example does.
   */
  openCase: (name: CaseName) => Promise<void>;
  /** The playground beside the preview. */
  playground: Playground;
  /**
   * Errors the page threw. Every test ends by checking there were none. A test of a service that
   * fails takes out the service's own error, by `splice`, as it checks for it.
   */
  pageErrors: string[];
};

/** Serves the cases to a page, which the site does not have. `openCase` does it for a test's own. */
export const serveCases = (page: Page) =>
  page.route("**/cases/*", (route) =>
    route.fulfill({ path: join(casesFolder, basename(new URL(route.request().url()).pathname)) }),
  );

export const test = base.extend<Fixtures>({
  // A headless browser plays sounds through the speakers. Every page's Web Audio plays into
  // silence instead. Its destination is a gain of zero on the way to the speakers, and each voice
  // is counted in window.voices. A test can then turn the sounds on and see that one played
  // without anyone hearing it. Pages still open with the sounds off, because most tests do not
  // listen.
  //
  // Anything the server's security policy blocks is thrown as the page's error, so the test that
  // met it fails. The policy must allow everything the site does.
  context: async ({ context }, use) => {
    await context.addInitScript(() => {
      document.addEventListener("securitypolicyviolation", (event) => {
        setTimeout(() => {
          throw new Error(
            `The security policy's ${event.effectiveDirective} blocked ${event.blockedURI || "an inline part"}`,
          );
        });
      });
      localStorage.setItem("x-govuk-ui-muted", "true");
      const Audio = window.AudioContext;
      if (!Audio) {
        return;
      }
      const counted = window as unknown as { voices: number };
      counted.voices = 0;
      class SilentAudio extends Audio {
        private readonly silence: GainNode;
        constructor(options?: AudioContextOptions) {
          super(options);
          this.silence = super.createGain();
          this.silence.gain.value = 0;
          this.silence.connect(super.destination);
        }
        get destination() {
          return this.silence as unknown as AudioDestinationNode;
        }
        createOscillator() {
          counted.voices++;
          return super.createOscillator();
        }
        createBufferSource() {
          counted.voices++;
          return super.createBufferSource();
        }
      }
      window.AudioContext = SilentAudio;
    });
    await use(context);
  },
  frame: async ({ page }, use) => {
    await use(page.locator(".preview-frame"));
  },
  open: async ({ page }, use) => {
    await use(async (name) => {
      await page.goto(`/workbench/${name}`);
    });
  },
  openCase: async ({ page }, use) => {
    await serveCases(page);
    await use(async (name) => {
      await page.goto(`/cases/cases.html#${name}`);
    });
  },
  playground: async ({ page }, use) => {
    await use(new Playground(page));
  },
  pageErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      // WebKit writes the error's name before its message, and the others do not.
      page.on("pageerror", (error) => errors.push(error.message.replace(/^Error: /u, "")));
      await use(errors);
      expect(errors, "the page threw an error").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect } from "@playwright/test";

/** A stage that left, such as a form's step, and how the one that took its place came in. */
export type StageLeft = {
  /** Whether it took no input as it left. */
  inert: boolean;
  /** Where the new stage's fade started, as its `translate`. Null if the new stage did not fade. */
  from: string | null;
};

/**
 * Notes each stage inside the element that leaves from now on. Gives a function that reads them.
 * A stage takes about 150ms to leave, and a slow machine may draw no frame in that time, so a
 * count of frames cannot say that it did. The page marks the stage, and this notes the mark.
 */
export async function stagesLeft(locator: Locator) {
  await locator.evaluate((element) => {
    const left: StageLeft[] = [];
    Object.assign(window, { stagesLeft: left });
    new MutationObserver((records) => {
      for (const { target } of records) {
        if (!(target instanceof HTMLElement) || !target.matches("[data-leaving]")) {
          continue;
        }
        const fades = [...(target.parentElement?.children ?? [])]
          .filter((beside) => !beside.matches("[data-leaving], [hidden]"))
          .flatMap((beside) => beside.getAnimations());
        const [first] = (fades[0]?.effect as KeyframeEffect | undefined)?.getKeyframes() ?? [];
        left.push({ inert: target.inert, from: first ? String(first.translate) : null });
      }
    }).observe(element, { attributeFilter: ["data-leaving"], subtree: true });
  });
  return () =>
    locator.page().evaluate(() => (window as unknown as { stagesLeft: StageLeft[] }).stagesLeft);
}

/** True once the element has stopped moving vertically, measured across two animation frames. */
export async function settledTop(locator: Locator) {
  return locator.evaluate(
    (element) =>
      new Promise<boolean>((resolve) => {
        const top = element.getBoundingClientRect().top;
        requestAnimationFrame(() =>
          requestAnimationFrame(() => resolve(element.getBoundingClientRect().top === top)),
        );
      }),
  );
}

/** The vertical middle of an element, in page pixels. */
export async function middleOf(locator: Locator) {
  const box = (await locator.boundingBox())!;
  return box.y + box.height / 2;
}

/**
 * Presses the Enter that confirms an input method's word, as Safari reports it. Safari ends the
 * composition before this keydown, so `isComposing` is false, and only keyCode 229 marks the key.
 */
export async function confirmComposition(field: Locator) {
  await field.evaluate((element) => {
    const event = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    Object.defineProperty(event, "keyCode", { value: 229 });
    element.dispatchEvent(event);
  });
}
