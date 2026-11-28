import { $createCodeNode, $isCodeHighlightNode } from "@lexical/code-core";
import { mergeRegister } from "@lexical/utils";
import {
  $getEditor,
  $hasUpdateTag,
  $isTextNode,
  type DOMConversionMap,
  getStyleObjectFromCSS,
  type LexicalEditor,
  type LexicalNode,
  PASTE_TAG,
  type TextFormatType,
  TextNode,
} from "lexical";
import { codeLanguage, safeStyle } from "x-govuk-ui/internal";

// Colour, after Lexxy's. Text and its background take the colours the editor offers or permits.
// They are drawn and written as a mark, and read back from the HTML of this editor and others.

/** Whether a style gives text a colour or a background. */
function hasColours(style: string | Record<string, string>) {
  const styles = typeof style === "string" ? getStyleObjectFromCSS(style) : style;
  return Boolean(styles.color || styles["background-color"]);
}

/** Each editor's check of a pasted style, which `registerColours` sets up. */
const pasteChecks = new WeakMap<LexicalEditor, (style: string) => string>();

/**
 * Checks a pasted text's colours against those the editor offers or permits, as the text is read
 * and before it goes in. Lexical joins text to text beside it of the same format and style, before
 * any transform runs. A check left to a transform could therefore meet the text joined to its
 * neighbour already. The text's colours would then go unchecked, or the neighbour's would be
 * checked and could be dropped. Only an editor with rich text reads pasted colours, and it sets up
 * its check as it starts. @internal
 */
export function $checkPastedColours(node: TextNode) {
  const check = pasteChecks.get($getEditor());
  node.setStyle(check ? check(node.getStyle()) : "");
}

/** A style for a text's colours, as the editor writes one, or nothing where it has none. */
function colourStyle(colour: string | null | undefined, background: string | null | undefined) {
  return [
    ["color", colour],
    ["background-color", background],
  ]
    .filter(([, value]) => value)
    .map(([property, value]) => `${property}: ${value};`)
    .join(" ");
}

/** The text colours of two holders, under which a colour taken from around it reads apart. */
const holderColours = ["rgb(1, 2, 3)", "rgb(4, 5, 6)"];

/**
 * A CSS-wide keyword, which gives text no colour of its own. The browser reads `initial` as its own
 * text colour, the same in any holder, so the keywords are dropped by name.
 */
const cssWideKeyword = /^\s*(?:inherit|initial|unset|revert|revert-layer)\s*$/iu;

/**
 * Turns a colour a page wrote another way, such as rgb() for a hex, into the colour as the editor
 * offers it, by how the browser reads each. Colours the editor neither offers nor permits are
 * dropped. A value with no colour of its own is dropped too. The browser works it out from the text
 * around it, which may be in the page's text colour, a colour the editor may offer. Such a value is
 * one the browser cannot read, such as `foo`, a CSS-wide keyword, such as `inherit`, or one that
 * takes the colour around it, such as `currentcolor` or `var()` of a property the page does not
 * define.
 */
function canonicaliser(allowed: readonly string[]) {
  const known = new Map<string, string | null>(allowed.map((value) => [value, value]));
  let computed: (string | null)[] | null = null;
  // Each value is read as a text colour under each holder, and kept only where both read it alike.
  // A background is read as a text colour too. Text inherits its colour, so a value that the
  // browser ignores, or a `var()` it cannot fill, reads as each holder's colour. A background does
  // not inherit, so it would read as transparent under both.
  const compute = (values: readonly string[]) => {
    const reads = holderColours.map((colour) => {
      const holder = document.createElement("div");
      holder.style.display = "none";
      holder.style.color = colour;
      const elements = values.map((value) => {
        const element = document.createElement("span");
        element.style.setProperty("color", value);
        holder.append(element);
        return element;
      });
      document.body.append(holder);
      const read = elements.map((element) => getComputedStyle(element).color);
      holder.remove();
      return read;
    });
    return values.map((value, index) => {
      const [first, second] = reads.map((read) => read[index]);
      return cssWideKeyword.test(value) || first !== second ? null : (first ?? null);
    });
  };
  return (value: string | undefined) => {
    if (!value) {
      return null;
    }
    if (known.has(value)) {
      return known.get(value) ?? null;
    }
    computed ??= compute(allowed);
    let index = computed.indexOf(value);
    if (index === -1) {
      const read = compute([value])[0];
      index = read ? computed.indexOf(read) : -1;
    }
    const canonical = index === -1 ? null : (allowed[index] ?? null);
    known.set(value, canonical);
    return canonical;
  };
}

/**
 * Coloured text is drawn as a mark, as Lexxy draws it, so the colours are written out on the mark.
 * The highlight format follows whether the text has colours. Pasted colours are kept only where the
 * editor offers or permits them, under the editor's name for each colour. Text copied within the
 * editor keeps its colours.
 *
 * Each text's style is written one way, as `colourStyle` writes it, and holds only the colours, as
 * the value does. Lexical joins text side by side only where the styles are the same string. The
 * toolbar, the value and the clipboard each write colours their own way, so text of one colour from
 * two of them would otherwise stay two marks.
 */
export function registerColours(
  editor: LexicalEditor,
  allowed: { text: readonly string[]; background: readonly string[] },
) {
  const colour = canonicaliser(allowed.text);
  const background = canonicaliser(allowed.background);
  pasteChecks.set(editor, (style) => {
    const styles = getStyleObjectFromCSS(style);
    return colourStyle(colour(styles.color), background(styles["background-color"]));
  });
  const $sync = (node: TextNode) => {
    const styles = getStyleObjectFromCSS(node.getStyle());
    const style = colourStyle(styles.color, styles["background-color"]);
    if (style !== node.getStyle()) {
      node.setStyle(style);
    }
    if (hasColours(node.getStyle()) !== node.hasFormat("highlight")) {
      node.toggleFormat("highlight");
    }
  };
  return mergeRegister(
    () => pasteChecks.delete(editor),
    editor.registerNodeTransform(TextNode, (node) => {
      // Code is coloured only by its syntax.
      if (!$isCodeHighlightNode(node)) {
        $sync(node);
      }
    }),
  );
}

/** The formats an element's own style gives its text, as a span from another editor does. */
function styledFormats(element: HTMLElement): TextFormatType[] {
  const formats: TextFormatType[] = [...(tagFormats[element.tagName] ?? [])];
  const { fontWeight, fontStyle, textDecoration, verticalAlign } = element.style;
  if (fontWeight === "bold" || Number.parseInt(fontWeight, 10) >= 600) {
    formats.push("bold");
  }
  if (fontStyle === "italic") {
    formats.push("italic");
  }
  if (textDecoration.includes("line-through")) {
    formats.push("strikethrough");
  }
  if (textDecoration.includes("underline")) {
    formats.push("underline");
  }
  if (verticalAlign === "sub") {
    formats.push("subscript");
  }
  if (verticalAlign === "super") {
    formats.push("superscript");
  }
  return formats;
}

const tagFormats: Record<string, TextFormatType[]> = {
  B: ["bold"],
  STRONG: ["bold"],
  EM: ["italic"],
  I: ["italic"],
  DEL: ["strikethrough"],
  S: ["strikethrough"],
  U: ["underline"],
  CODE: ["code"],
};

/**
 * Text in an element with colours keeps its formats and takes the colours, as Trix and Lexxy
 * write coloured text, and a deletion is struck through, as Trix writes it.
 */
function colouredText(always = false) {
  return (element: HTMLElement) => {
    if (!always && !element.style?.color && !element.style?.backgroundColor) {
      return null;
    }
    return {
      priority: 2 as const,
      conversion: (dom: HTMLElement) => ({
        node: null,
        forChild: (child: LexicalNode) => {
          if (!$isTextNode(child)) {
            return child;
          }
          for (const format of styledFormats(dom)) {
            if (!child.hasFormat(format)) {
              child.toggleFormat(format);
            }
          }
          return $applyElementColours(child, dom);
        },
      }),
    };
  };
}

/**
 * A code block's language, written another way than Lexical's `data-language`. Trix writes it as
 * `language` on the `<pre>`. Markdown renderers write it as `lang` on the `<pre>`, or as a
 * `language-` class on its `<code>`, as Marked does. A renderer passes on any word after a fence,
 * and `lang` may name a human language, so these are kept only where sugar-high colours them.
 */
function preLanguage(pre: HTMLElement) {
  if (pre.hasAttribute("language")) {
    return pre.getAttribute("language");
  }
  const code = pre.querySelector(":scope > code");
  const named = [...(code?.classList ?? [])].find((name) => name.startsWith("language-"));
  return (
    codeLanguage(pre.getAttribute("lang")) ?? codeLanguage(named?.slice("language-".length)) ?? null
  );
}

/**
 * What the editor reads of HTML beyond Lexical's own. That is coloured text, coloured inline code,
 * and a code block's language as Trix and Markdown renderers write it. Code of several lines is
 * left to Lexical, which reads it as a code block, and a code block is coloured only by its syntax.
 * @internal
 */
export const htmlImports: DOMConversionMap = {
  mark: colouredText(true),
  span: colouredText(),
  strong: colouredText(),
  b: colouredText(),
  em: colouredText(),
  i: colouredText(),
  del: colouredText(true),
  code: (element: HTMLElement) =>
    /\n/u.test(element.textContent ?? "") || element.querySelector("br")
      ? null
      : colouredText()(element),
  pre: (element: HTMLElement) =>
    !element.hasAttribute("data-language") && preLanguage(element)
      ? {
          priority: 2 as const,
          conversion: (dom: HTMLElement) => ({ node: $createCodeNode(preLanguage(dom)) }),
        }
      : null,
};

/**
 * Reads a mark's colours onto its text, as a highlight with its colours. They are read as the HTML
 * wrote them, because the browser would give a hex back as rgb(). Only colours that Rich text keeps
 * are read. Lexical's CSS parser and the browser end a value that has a backslash or a line break
 * in different places. To the browser, such a colour in the editor's value could be a background
 * image too. @internal
 */
export function $applyElementColours(node: TextNode, element: HTMLElement) {
  const declared = getStyleObjectFromCSS(safeStyle(element.getAttribute("style") ?? ""));
  const styles = colourStyle(declared.color, declared["background-color"]);
  if (styles) {
    node.setStyle(`${node.getStyle()} ${styles}`.trim());
  }
  if ($hasUpdateTag(PASTE_TAG)) {
    $checkPastedColours(node);
  }
  return node;
}
