import { $createCodeNode, $isCodeHighlightNode } from "@lexical/code-core";
import {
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

/** Whether a text node was pasted with its colours, which are checked against the editor's. */
const pastedStyles = new WeakSet<TextNode>();

/** Marks text as pasted, for its colours to be checked. @internal */
export function markPasted(node: TextNode) {
  pastedStyles.add(node);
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

/**
 * Turns a colour a page wrote another way, such as rgb() for a hex, into the colour as the editor
 * offers it, by how the browser reads each. Colours the editor neither offers nor permits are
 * dropped, and so is a value the browser cannot read as a colour.
 */
function canonicaliser(property: "color" | "background-color", allowed: readonly string[]) {
  const known = new Map<string, string | null>(allowed.map((value) => [value, value]));
  let computed: (string | null)[] | null = null;
  const compute = (values: readonly string[]) => {
    const holder = document.createElement("div");
    holder.style.display = "none";
    const elements = values.map((value) => {
      const element = document.createElement("span");
      element.style.setProperty(property, value);
      holder.append(element);
      return element;
    });
    document.body.append(holder);
    // The browser ignores a value it cannot read, such as `foo`. The span then takes the colour
    // around it, or no background, and either can match a colour the editor offers or permits.
    const result = elements.map((element) =>
      element.style.getPropertyValue(property)
        ? getComputedStyle(element).getPropertyValue(property)
        : null,
    );
    holder.remove();
    return result;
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
  const colour = canonicaliser("color", allowed.text);
  const background = canonicaliser("background-color", allowed.background);
  const $sync = (node: TextNode) => {
    const styles = getStyleObjectFromCSS(node.getStyle());
    const pasted = pastedStyles.delete(node);
    const style = pasted
      ? colourStyle(colour(styles.color), background(styles["background-color"]))
      : colourStyle(styles.color, styles["background-color"]);
    if (style !== node.getStyle()) {
      node.setStyle(style);
    }
    if (hasColours(node.getStyle()) !== node.hasFormat("highlight")) {
      node.toggleFormat("highlight");
    }
  };
  return editor.registerNodeTransform(TextNode, (node) => {
    // Code is coloured only by its syntax.
    if (!$isCodeHighlightNode(node)) {
      $sync(node);
    }
  });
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
  if ($hasUpdateTag(PASTE_TAG)) {
    markPasted(node);
  }
  if (styles) {
    node.setStyle(`${node.getStyle()} ${styles}`.trim());
  }
  return node;
}
