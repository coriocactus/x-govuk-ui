import { $isCodeNode, CodeHighlightNode } from "@lexical/code-core";
import {
  $createHorizontalRuleNode,
  $isHorizontalRuleNode,
  HorizontalRuleNode,
} from "@lexical/extension";
import { $generateHtmlFromNodes, $generateNodesFromDOM } from "@lexical/html";
import {
  $convertFromMarkdownString,
  $convertToMarkdownString,
  CHECK_LIST,
  type ElementTransformer,
  HEADING,
  type MultilineElementTransformer,
  TRANSFORMERS,
  type Transformer,
} from "@lexical/markdown";
import { $createHeadingNode, type HeadingTagType } from "@lexical/rich-text";
import {
  $createParagraphNode,
  $getRoot,
  $isDecoratorNode,
  $isElementNode,
  $isLineBreakNode,
  $isTextNode,
  type DOMExportOutput,
  type ElementNode,
  getStyleObjectFromCSS,
  type LexicalEditor,
  type LexicalNode,
  TextNode,
} from "lexical";
import { Marked, type Token, type TokenizerExtension, type Tokens, type TokensList } from "marked";
import { safeStyle } from "x-govuk-ui/internal";
import type { EditorValueFormat } from "./editor-context";

// Reading the value into the document, and writing the document out as the value. The value is
// HTML, as Lexxy writes it, without the classes and styles the editor draws with, or Markdown.

/**
 * A text node's HTML. Lexical draws bold as strong and italic as em, then wraps them again in b and
 * i. It draws strikethrough and underline as spans with only the editor's classes. Here each is
 * written once, as the element that means it, and the spans are removed. A line is drawn in the
 * colour of the element that declares it. Strikethrough and underline therefore go inside the
 * element that has the text's colours, a mark or inline code, so their lines take its colour, as in
 * the editor.
 */
function exportText(editor: LexicalEditor, node: LexicalNode): DOMExportOutput {
  const text = node as TextNode;
  const element = text.createDOM(editor._config, editor);
  // createDOM writes the text as one text node, inside any elements for its formats.
  const content = document.createTreeWalker(element, NodeFilter.SHOW_TEXT).nextNode() as Text;
  content.data = $encodeSpaces(content.data, text);
  // The browser writes a colour back as rgb(), so the style is kept as the node stores it.
  if (text.getStyle()) {
    element.setAttribute("style", text.getStyle());
  }
  let result: HTMLElement = element;
  const wrap = (tag: string) => {
    const wrapper = document.createElement(tag);
    wrapper.append(result);
    result = wrapper;
  };
  const wrapLine = (tag: string) => {
    if (!text.getStyle()) {
      wrap(tag);
      return;
    }
    const wrapper = document.createElement(tag);
    wrapper.append(...element.childNodes);
    element.append(wrapper);
  };
  if (text.hasFormat("bold") && !contains(element, "strong")) {
    wrap("b");
  }
  if (text.hasFormat("italic") && !contains(element, "em")) {
    wrap("i");
  }
  if (text.hasFormat("strikethrough")) {
    wrapLine("s");
  }
  if (text.hasFormat("underline")) {
    wrapLine("u");
  }
  return { element: unwrapSpans(result) as HTMLElement };
}

function contains(element: HTMLElement, tag: string) {
  return element.tagName === tag.toUpperCase() || element.querySelector(tag) !== null;
}

/** The element with its spans unwrapped, or only the text when it is all a span. */
function unwrapSpans(element: HTMLElement): Node {
  if (element.tagName === "SPAN" && !element.getAttribute("style")) {
    return element.firstChild ?? element;
  }
  for (const span of element.querySelectorAll("span")) {
    span.replaceWith(...span.childNodes);
  }
  return element;
}

// HTML collapses a run of spaces to one, and drops a space that starts a line. Lexical does the same
// as it reads HTML. The value therefore writes each such space as a non-breaking space, as Lexxy
// does, so the value reads back as it was typed. A run alternates non-breaking and plain spaces, so
// its line can still wrap. A code block keeps its spaces as they are, because `<pre>` collapses none.

const NBSP = "\u00a0";

/** A text node's text, with the spaces HTML would collapse written as non-breaking spaces. */
function $encodeSpaces(text: string, node: TextNode) {
  if ($inCodeBlock(node)) {
    return text;
  }
  const encoded = text.replace(/ {2,}/gu, (run) =>
    `${NBSP} `.repeat(Math.ceil(run.length / 2)).slice(0, run.length),
  );
  return $startsCollapsed(node) ? encoded.replace(/^ /u, NBSP) : encoded;
}

/**
 * Turns the non-breaking spaces that `$encodeSpaces` writes back into plain spaces, so they edit as
 * typed spaces do. Those are the spaces of a run that has a plain space in it, and a non-breaking
 * space where a plain one would collapse. A run of only non-breaking spaces, and a non-breaking
 * space between words, belong to the text, so they stay. Pasted text with no block around it, such
 * as a link, keeps its first non-breaking space too. It has no line yet to show whether a plain
 * space there would collapse. @internal
 */
export function $decodeSpaces(nodes: LexicalNode[]) {
  for (const node of nodes) {
    if ($isTextNode(node)) {
      const text = node.getTextContent();
      let decoded = text.replace(/[ \u00a0]{2,}/gu, (run) =>
        run.includes(" ") ? " ".repeat(run.length) : run,
      );
      if ($inLine(node) && $startsCollapsed(node)) {
        decoded = decoded.replace(/^\u00a0/u, " ");
      }
      if (decoded !== text) {
        node.setTextContent(decoded);
      }
    } else if ($isElementNode(node) && !$isCodeNode(node)) {
      $decodeSpaces(node.getChildren());
    }
  }
}

/** Whether HTML would collapse a space at the node's start, at the start of a line or after a space. */
function $startsCollapsed(node: LexicalNode) {
  let current = node;
  let parent = current.getParent();
  // The first text in a link follows what comes before the link.
  while (current.getPreviousSibling() === null && $isInlineElement(parent)) {
    current = parent;
    parent = current.getParent();
  }
  const previous = current.getPreviousSibling();
  return (
    previous === null || $isLineBreakNode(previous) || /[ \t\n]$/u.test(previous.getTextContent())
  );
}

/** Whether the node is in a block, such as a paragraph, and not only in inline elements. */
function $inLine(node: LexicalNode) {
  let parent = node.getParent();
  while ($isInlineElement(parent)) {
    parent = parent.getParent();
  }
  return parent !== null;
}

function $isInlineElement(node: LexicalNode | null): node is ElementNode {
  return $isElementNode(node) && node.isInline();
}

/** The HTML export of every node the editor writes as text. @internal */
export const htmlExports = new Map([
  [TextNode, exportText],
  [CodeHighlightNode, exportText],
]);

/** The styles the value keeps, which are a text's colours. The rest is the editor's own drawing. */
const keptStyles = ["color", "background-color"];

/**
 * The document's HTML, without the editor's drawing, which is its classes, directions, white space
 * styles and Lexical's own attributes. A code block's line breaks become its lines again, and a
 * table loses the widths the editor gave its columns.
 */
function cleanHtml(html: string) {
  const template = document.createElement("template");
  template.innerHTML = html;
  const content = template.content;
  for (const element of content.querySelectorAll<HTMLElement>("*")) {
    element.removeAttribute("class");
    element.removeAttribute("dir");
    element.removeAttribute("spellcheck");
    element.removeAttribute("data-lexical-text");
    element.removeAttribute("data-highlight-language");
    element.removeAttribute("tabindex");
    element.removeAttribute("value");
    // Links open in the page they are on, as GOV.UK's do.
    if (element.tagName === "A") {
      element.removeAttribute("rel");
      element.removeAttribute("target");
    }
    for (const name of element.getAttributeNames()) {
      if (name.startsWith("data-lexical") || name.startsWith("__")) {
        element.removeAttribute(name);
      }
    }
    const style = element.getAttribute("style");
    if (style !== null) {
      // Read as written, so a colour stays the hex it was chosen as, not the browser's rgb() form.
      // Only colours that Rich text keeps are kept, as `$applyElementColours` reads them.
      const declared = getStyleObjectFromCSS(safeStyle(style));
      const kept = keptStyles
        .map((property) => [property, declared[property]] as const)
        .filter(([, value]) => value);
      if (kept.length && ["MARK", "SPAN", "CODE"].includes(element.tagName)) {
        element.setAttribute(
          "style",
          kept.map(([property, value]) => `${property}: ${value}`).join("; "),
        );
      } else {
        element.removeAttribute("style");
      }
    }
    if (element.tagName === "LI" && element.getAttribute("role") === "checkbox") {
      element.removeAttribute("role");
      element.parentElement?.setAttribute("data-checklist", "");
    } else if (element.tagName === "LI") {
      element.removeAttribute("aria-checked");
    }
    if (element.tagName === "TD" || element.tagName === "TH") {
      element.removeAttribute("width");
      if (element.getAttribute("colspan") === "1") {
        element.removeAttribute("colspan");
      }
      if (element.getAttribute("rowspan") === "1") {
        element.removeAttribute("rowspan");
      }
    }
  }
  for (const group of content.querySelectorAll("colgroup")) {
    group.remove();
  }
  for (const pre of content.querySelectorAll("pre")) {
    for (const lineBreak of pre.querySelectorAll("br")) {
      lineBreak.replaceWith("\n");
    }
  }
  for (const span of content.querySelectorAll("span:not([style]):not([data-mention])")) {
    span.replaceWith(...span.childNodes);
  }
  content.normalize();
  return template.innerHTML;
}

/** Whether the document is empty, with no text, attachment, divider or table. */
export function $isDocumentEmpty() {
  const root = $getRoot();
  const visit = (node: LexicalNode): boolean => {
    if ($isDecoratorNode(node)) {
      return false;
    }
    if ($isTextNode(node)) {
      return node.getTextContent().trim() === "";
    }
    if ($isElementNode(node)) {
      if (node.getType() === "table" || node.getType() === "editor-table") {
        return false;
      }
      return node.getChildren().every(visit);
    }
    return true;
  };
  return visit(root);
}

/** A heading shortcut that makes only the headings the editor offers. */
function headingTransformer(headings: readonly HeadingTagType[]): ElementTransformer {
  return {
    ...HEADING,
    replace: (parent, children, match, isImport) => {
      const tag = `h${match[1]?.length ?? 1}` as HeadingTagType;
      if (!isImport && !headings.includes(tag)) {
        return false;
      }
      const node = headings.includes(tag) ? $createHeadingNode(tag) : $createParagraphNode();
      node.append(...children);
      parent.replace(node);
      if (!isImport) {
        node.select(0, 0);
      }
    },
  } as ElementTransformer;
}

/** Three dashes on a line make a divider, like Markdown's rule. */
const DIVIDER: MultilineElementTransformer = {
  type: "multiline-element",
  dependencies: [HorizontalRuleNode],
  regExpStart: /^-{3,}\s?$/u,
  export: (node) => ($isHorizontalRuleNode(node) ? "---" : null),
  replace: (parent, _children, _start, _end, _lines, isImport) => {
    const rule = $createHorizontalRuleNode();
    parent.replace(rule);
    if (!isImport) {
      const paragraph = $createParagraphNode();
      rule.insertAfter(paragraph);
      paragraph.select();
    }
  },
};

/** The Markdown the editor reads, writes and turns into formatting as it is typed. @internal */
export function markdownTransformers(
  headings: readonly HeadingTagType[],
  checkLists = false,
): Transformer[] {
  return [
    ...(checkLists ? [CHECK_LIST] : []),
    ...TRANSFORMERS.map((transformer) =>
      transformer === HEADING ? headingTransformer(headings) : transformer,
    ),
    DIVIDER,
  ];
}

/** Parses HTML into a document, inertly, so nothing in it runs. */
export function parseHtml(html: string) {
  return new DOMParser().parseFromString(html, "text/html");
}

/**
 * The document's nodes from HTML, without the white space between its blocks, and with loose text
 * put in paragraphs, because the root takes only blocks. Trix's blank lines become empty
 * paragraphs, and a table's caption becomes a paragraph before the table.
 */
export function $nodesFromHtml(editor: LexicalEditor, html: string) {
  const doc = parseHtml(html || "<p></p>");
  trimCodeBlockEnds(doc);
  trimLinkAddresses(doc);
  keepTableCaptions(doc);
  keepTrixBlankLines(doc);
  const nodes = $generateNodesFromDOM(editor, doc);
  $decodeSpaces(nodes);
  return nodes
    .filter(
      (node) =>
        !$isLineBreakNode(node) && !($isTextNode(node) && node.getTextContent().trim() === ""),
    )
    .map((node) =>
      $isTextNode(node) || ($isDecoratorNode(node) && node.isInline())
        ? $createParagraphNode().append(node)
        : node,
    );
}

/**
 * Removes the newline that ends a code block's text. Markdown renderers end each `<pre>` with one,
 * and Lexical would read it as a blank last line. The editor writes a blank last line of its own as
 * two newlines, so one is left. A newline followed by a `<br>` is a line of its own, and stays.
 * @internal
 */
export function trimCodeBlockEnds(doc: Document) {
  for (const pre of doc.querySelectorAll("pre")) {
    let last: Node = pre;
    while (last.lastChild) {
      last = last.lastChild;
    }
    if (last.nodeType === Node.TEXT_NODE && last.nodeValue?.endsWith("\n")) {
      last.nodeValue = last.nodeValue.slice(0, -1);
    }
  }
}

/**
 * Removes the spaces around each link's address. A browser ignores them, but Lexical puts
 * `https://` before an address that does not start with a scheme, so ` https://www.gov.uk` would
 * become `https:// https://www.gov.uk`, which goes nowhere.
 */
function trimLinkAddresses(doc: Document) {
  for (const anchor of doc.querySelectorAll("a[href]")) {
    anchor.setAttribute("href", anchor.getAttribute("href")!.trim());
  }
}

/**
 * Makes each blank line that Trix writes, a div that holds only a line break, an empty paragraph, as
 * the editor writes a blank line. Lexical reads no div, and drops a line break that is the only
 * thing in its block, so the blank line would go. A div in a quotation stays as it is. Lexical reads
 * the quotation's other divs as lines of text, and a paragraph cannot go between them.
 */
function keepTrixBlankLines(doc: Document) {
  for (const div of doc.querySelectorAll("div")) {
    const children = [...div.childNodes].filter((node) => !ignorable(node));
    if (children.length === 1 && children[0]?.nodeName === "BR" && !div.closest("blockquote")) {
      const paragraph = doc.createElement("p");
      paragraph.append(doc.createElement("br"));
      div.replaceWith(paragraph);
    }
  }
}

/**
 * Puts each table's caption before the table, in a block of its own, which Lexical reads as a
 * paragraph. The editor's tables have no caption, as Lexxy's have none. Lexical drops anything in a
 * table outside its rows, so the caption's words would go.
 */
function keepTableCaptions(doc: Document) {
  for (const caption of doc.querySelectorAll("table > caption")) {
    const block = doc.createElement("div");
    block.append(...caption.childNodes);
    caption.parentElement?.before(block);
    caption.remove();
  }
}

/** Whether a node shows nothing, as a comment or white space between elements does. */
function ignorable(node: Node) {
  return (
    node.nodeType === Node.COMMENT_NODE ||
    (node.nodeType === Node.TEXT_NODE && !node.textContent?.trim())
  );
}

/** Replaces the document with the value, in its format. */
export function $setValue(
  editor: LexicalEditor,
  value: string,
  format: EditorValueFormat,
  transformers: Transformer[],
) {
  const root = $getRoot();
  root.clear();
  if (format === "markdown") {
    $convertFromMarkdownString(value, transformers);
  } else if (typeof DOMParser !== "undefined") {
    const nodes = $nodesFromHtml(editor, value);
    if (nodes.length) {
      root.append(...nodes);
    }
  }
  if (root.getChildrenSize() === 0) {
    root.append($createParagraphNode());
  }
}

/** The document as its value, or nothing when it is empty, as an empty field submits. */
export function $getValue(
  editor: LexicalEditor,
  format: EditorValueFormat,
  transformers: Transformer[],
) {
  if ($isDocumentEmpty()) {
    return "";
  }
  if (format === "markdown") {
    return $convertToMarkdownString(transformers);
  }
  return cleanHtml($generateHtmlFromNodes(editor, null));
}

// Pasted content.

/**
 * Pasted HTML, made fit for the document before Lexical reads it.
 *
 * - Style sheets are dropped, after the paragraph spacing Word declares in them is copied onto its
 *   paragraphs.
 * - The browser's marker of a selection's last line break is removed.
 * - A code block loses the newline that ends it.
 * - Each link's address loses the spaces around it, and placeholder links are unwrapped.
 * - The tables that email lays out a message with become what their cells hold.
 * - Each other table's caption becomes a paragraph before the table.
 * - Table cells lose their colours, so they take the theme.
 * - Word's and Outlook's paragraphs of bullets become lists again.
 * - Lists that other sources nest wrongly are put right.
 * - A line break just before a block, as Outlook writes before a list, adds no blank line.
 * - Trix's blank lines become empty paragraphs.
 * - Gmail's emoji images become emoji.
 */
export function formatPastedHtml(doc: Document) {
  inlineParagraphSpacing(doc);
  for (const style of doc.querySelectorAll("style")) {
    style.remove();
  }
  for (const lineBreak of doc.querySelectorAll("br.Apple-interchange-newline")) {
    if (atEndOfBody(doc, lineBreak)) {
      lineBreak.remove();
    }
  }
  trimCodeBlockEnds(doc);
  trimLinkAddresses(doc);
  for (const anchor of doc.querySelectorAll("a")) {
    const href = anchor.getAttribute("href") ?? "";
    if (href === "" || href === "#") {
      anchor.replaceWith(...anchor.childNodes);
    }
  }
  unwrapLayoutTables(doc);
  keepTableCaptions(doc);
  for (const cell of doc.querySelectorAll<HTMLElement>("td, th")) {
    cell.style.removeProperty("background-color");
    cell.style.removeProperty("background");
    cell.style.removeProperty("color");
  }
  rebuildOfficeLists(doc);
  for (const list of doc.querySelectorAll("ol, ul")) {
    let wrapper = wrappedListChild(list);
    while (wrapper) {
      wrapper.replaceWith(...wrapper.childNodes);
      wrapper = wrappedListChild(list);
    }
  }
  for (const list of doc.querySelectorAll("ol, ul")) {
    for (const child of [...list.children]) {
      if (child.tagName !== "OL" && child.tagName !== "UL") {
        continue;
      }
      const previous = child.previousElementSibling;
      if (previous?.tagName === "LI") {
        previous.append(child);
      }
    }
  }
  for (const list of doc.querySelectorAll("ol, ul")) {
    let stray = strayListChild(list);
    while (stray) {
      if (stray instanceof Element && stray.querySelector("li")) {
        stray.replaceWith(...stray.childNodes);
      } else {
        stray.remove();
      }
      stray = strayListChild(list);
    }
  }
  removeBreaksBeforeBlocks(doc);
  keepTrixBlankLines(doc);
  for (const image of doc.querySelectorAll<HTMLImageElement>("img[data-emoji]")) {
    const emoji = image.dataset.emoji;
    if (emoji && emoji === image.alt) {
      image.replaceWith(emoji);
    }
  }
  return doc;
}

function atEndOfBody(doc: Document, node: Node) {
  for (
    let current: Node | null = node;
    current && current !== doc.body;
    current = current.parentNode
  ) {
    for (let sibling = current.nextSibling; sibling; sibling = sibling.nextSibling) {
      if (!ignorable(sibling)) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Unwraps the tables that email lays out a message with, as Gmail and Apple Mail do. Such a message
 * is a full-width table around a fixed-width one, with a row for each part, often nested several
 * deep. Read as tables, they would paste as a table inside a table that the author never wrote.
 *
 * A layout table often says so with its role. One that holds another table is layout too, unless
 * header cells or a table role say it holds data. Inside a layout table, a table of one column is
 * one more layout row. Pasted alone, it may be a column copied from a spreadsheet, so it stays.
 * Tables are unwrapped from the outside in. Each table is therefore judged while it still holds the
 * tables inside it, and those are judged as tables inside a layout.
 */
function unwrapLayoutTables(doc: Document) {
  const inLayout = new Set<HTMLTableElement>();
  const isLayout = (table: HTMLTableElement) => {
    const role = table.getAttribute("role");
    if (role === "presentation" || role === "none") {
      return true;
    }
    if (
      role === "table" ||
      role === "grid" ||
      role === "treegrid" ||
      ownCells(table).some((cell) => cell.tagName === "TH")
    ) {
      return false;
    }
    return (
      table.querySelector("table") !== null ||
      (inLayout.has(table) && [...table.rows].every((row) => row.cells.length <= 1))
    );
  };
  let table = [...doc.querySelectorAll("table")].find(isLayout);
  while (table) {
    for (const nested of table.querySelectorAll("table")) {
      inLayout.add(nested);
    }
    // The caption and each cell become a block of their own, so the text of neighbouring cells
    // does not run together. A cell that shows nothing is a spacer, and goes.
    const parts = [
      ...[...table.children].filter((child) => child.tagName === "CAPTION"),
      ...ownCells(table),
    ];
    table.replaceWith(
      ...parts.filter(showsSomething).map((part) => {
        const block = doc.createElement("div");
        block.append(...part.childNodes);
        return block;
      }),
    );
    table = [...doc.querySelectorAll("table")].find(isLayout);
  }
}

/** A table's own cells, without those of the tables inside them. */
function ownCells(table: HTMLTableElement) {
  return [...table.querySelectorAll("td, th")].filter((cell) => cell.closest("table") === table);
}

/**
 * Whether a cell shows something. A spacer cell holds only white space, line breaks and empty
 * wrappers, such as spans and paragraphs. Any other element, such as an image, is content.
 */
function showsSomething(cell: Element) {
  return (
    Boolean(cell.textContent?.trim()) ||
    [...cell.querySelectorAll("*")].some((element) => !SPACER_ELEMENTS.has(element.tagName))
  );
}

/** Elements that show nothing when they hold no text, as in a spacer cell. */
const SPACER_ELEMENTS = new Set([
  "A",
  "B",
  "BR",
  "CENTER",
  "DIV",
  "EM",
  "FONT",
  "I",
  "P",
  "SPAN",
  "STRONG",
  "U",
]);

function wrappedListChild(list: Element) {
  for (const child of list.children) {
    if (
      child.tagName !== "LI" &&
      child.tagName !== "OL" &&
      child.tagName !== "UL" &&
      child.querySelector("li")
    ) {
      return child;
    }
  }
  return null;
}

/**
 * Removes the line break that ends a line just before a block. Outlook writes one before each list
 * and nested list. The block starts a new line anyway, so the browser shows no blank line there, but
 * Lexical would read the break as one.
 *
 * A line break with nothing before it on its line shows an empty line. After an earlier break, it
 * goes, because that break makes the line. Otherwise it becomes an empty paragraph, because a
 * paragraph that holds only a line break shows two lines. A list item cannot hold a paragraph, so
 * there it stays. A quotation shows its breaks as they are, so there it stays too.
 */
function removeBreaksBeforeBlocks(doc: Document) {
  for (const lineBreak of doc.querySelectorAll("br")) {
    if (!blockFollows(doc, lineBreak)) {
      continue;
    }
    const quoted = lineBreak.closest("blockquote") !== null;
    if (contentBefore(doc, lineBreak, false) || (!quoted && contentBefore(doc, lineBreak, true))) {
      lineBreak.remove();
    } else if (!(quoted || lineBreak.closest("li"))) {
      lineBreak.replaceWith(doc.createElement("p"));
    }
  }
}

/**
 * Whether a block comes straight after a line break, through inline elements such as spans. A line
 * break after it is content, because it ends a line of its own.
 */
function blockFollows(doc: Document, lineBreak: Element) {
  for (let node: Node = lineBreak; node !== doc.body && !isBlock(node); node = node.parentNode!) {
    for (let sibling = node.nextSibling; sibling; sibling = sibling.nextSibling) {
      const edge = lineEdge(sibling, "start", true);
      if (edge) {
        return edge === "block";
      }
    }
  }
  return false;
}

/**
 * Whether text or media comes before a line break on its line, through inline elements such as
 * spans, which may be empty. Earlier line breaks count as content only when `breaks` is true.
 */
function contentBefore(doc: Document, lineBreak: Element, breaks: boolean) {
  for (let node: Node = lineBreak; node !== doc.body && !isBlock(node); node = node.parentNode!) {
    for (let sibling = node.previousSibling; sibling; sibling = sibling.previousSibling) {
      const edge = lineEdge(sibling, "end", breaks);
      if (edge) {
        return edge === "content";
      }
    }
  }
  return false;
}

/**
 * What a node shows first or last on its line. That is content, a block, which starts a line of its
 * own, or nothing. A line break is content when `breaks` is true.
 */
function lineEdge(node: Node, edge: "start" | "end", breaks: boolean): "content" | "block" | null {
  if (isBlock(node)) {
    return "block";
  }
  if (node.nodeType === Node.TEXT_NODE) {
    // HTML collapses spaces, tabs and newlines, but a non-breaking space holds its line open.
    return /^[ \t\n\r\f]*$/u.test(node.textContent ?? "") ? null : "content";
  }
  if (!(node instanceof Element) || HIDDEN_ELEMENTS.has(node.nodeName)) {
    return null;
  }
  if (node.nodeName === "BR") {
    return breaks ? "content" : null;
  }
  if (INLINE_CONTENT.has(node.nodeName.toUpperCase())) {
    return "content";
  }
  const children = [...node.childNodes];
  if (edge === "end") {
    children.reverse();
  }
  for (const child of children) {
    const found = lineEdge(child, edge, breaks);
    if (found) {
      return found;
    }
  }
  return null;
}

/**
 * Whether a node is an element that starts a line of its own. As in the browser, its inline display
 * style decides first, so a span shown as a block is one.
 */
function isBlock(node: Node) {
  if (!(node instanceof Element)) {
    return false;
  }
  const { display } = (node as HTMLElement).style;
  if (display) {
    return !display.startsWith("inline") && display !== "contents" && display !== "none";
  }
  return BLOCK_ELEMENTS.has(node.nodeName);
}

/** Elements that start a line of their own, unless a style shows them inline. */
const BLOCK_ELEMENTS = new Set([
  "ADDRESS",
  "ARTICLE",
  "ASIDE",
  "BLOCKQUOTE",
  "CAPTION",
  "CENTER",
  "DD",
  "DETAILS",
  "DIALOG",
  "DIV",
  "DL",
  "DT",
  "FIELDSET",
  "FIGCAPTION",
  "FIGURE",
  "FOOTER",
  "FORM",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "HEADER",
  "HGROUP",
  "HR",
  "LEGEND",
  "LI",
  "MAIN",
  "MENU",
  "NAV",
  "OL",
  "P",
  "PRE",
  "SEARCH",
  "SECTION",
  "SUMMARY",
  "TABLE",
  "TD",
  "TH",
  "UL",
]);

/** Elements that show something on a line with no text inside them. */
const INLINE_CONTENT = new Set([
  "ACTION-TEXT-ATTACHMENT",
  "AUDIO",
  "EMBED",
  "IFRAME",
  "IMG",
  "OBJECT",
  "PICTURE",
  "SVG",
  "VIDEO",
]);

/** Elements whose text never shows. */
const HIDDEN_ELEMENTS = new Set(["LINK", "META", "SCRIPT", "STYLE", "TEMPLATE", "TITLE"]);

function strayListChild(list: Element) {
  for (const child of list.childNodes) {
    if (child.nodeType !== Node.ELEMENT_NODE || (child as Element).tagName !== "LI") {
      return child as ChildNode;
    }
  }
  return null;
}

/**
 * Word declares paragraph spacing in its style sheet, never inline. The spacing is therefore copied
 * onto each paragraph before the sheet goes, unless the matching rules disagree about it.
 */
function inlineParagraphSpacing(doc: Document) {
  const css = [...doc.querySelectorAll("style")].map((style) => style.textContent).join("\n");
  if (!css.trim() || typeof CSSStyleSheet === "undefined") {
    return;
  }
  const sheet = new CSSStyleSheet();
  try {
    sheet.replaceSync(css);
  } catch {
    return;
  }
  const rules = [...sheet.cssRules].filter(
    (rule): rule is CSSStyleRule => rule instanceof CSSStyleRule,
  );
  for (const paragraph of doc.querySelectorAll<HTMLElement>("p")) {
    for (const property of ["margin-top", "margin-bottom"]) {
      if (paragraph.style.getPropertyValue(property)) {
        continue;
      }
      const declared = new Set<string>();
      for (const rule of rules) {
        const value = rule.style.getPropertyValue(property);
        try {
          if (value && paragraph.matches(rule.selectorText)) {
            declared.add(value);
          }
        } catch {}
      }
      if (declared.size !== 1) {
        continue;
      }
      // Appended, not set through the style, so Word's own mso- declarations stay for the lists.
      const style = paragraph.getAttribute("style");
      const declaration = `${property}:${[...declared][0]}`;
      paragraph.setAttribute(
        "style",
        style?.trim() ? `${style.replace(/;\s*$/u, "")};${declaration}` : declaration,
      );
    }
  }
}

/**
 * Word and Outlook write a list as paragraphs. Each declares its depth in its style, and has its
 * bullet or number as text. Each run of them becomes a list, nested by the declared depths, from
 * the run's own shallowest depth.
 */
function rebuildOfficeLists(doc: Document) {
  const level = (element: Element) => {
    const match = /mso-list:[^;"']*\blevel(?<level>\d+)/u.exec(element.getAttribute("style") ?? "");
    return match ? Number.parseInt(match.groups!.level ?? "", 10) : null;
  };
  const claimed = new Set<Element>();
  const runs: Element[][] = [];
  for (const paragraph of doc.querySelectorAll("p[style*='mso-list']")) {
    if (claimed.has(paragraph) || level(paragraph) === null) {
      continue;
    }
    const run: Element[] = [];
    let node: Element | null = paragraph;
    while (node) {
      run.push(node);
      claimed.add(node);
      let sibling: Node | null = node.nextSibling;
      while (sibling && ignorable(sibling)) {
        sibling = sibling.nextSibling;
      }
      node = sibling instanceof Element && level(sibling) !== null ? sibling : null;
    }
    runs.push(run);
  }
  for (const run of runs) {
    const levels = run.map((paragraph) => level(paragraph) ?? 1);
    // Found in one pass, because a long pasted list has more levels than a spread can pass as
    // arguments.
    const base = levels.reduce((lowest, each) => Math.min(lowest, each), Number.POSITIVE_INFINITY);
    const roots: Element[] = [];
    const stack: Element[] = [];
    for (const [index, paragraph] of run.entries()) {
      const depth = (levels[index] ?? base) - base + 1;
      const marker = paragraph.querySelector("[style*='mso-list:Ignore']")?.textContent ?? "";
      // A bare letter is Courier New's bullet. A counter has a stop or bracket after it.
      const tag = /\d/u.test(marker) || /^\(?[A-Za-z]+[.)]/u.test(marker) ? "OL" : "UL";
      while (stack.length > depth) {
        stack.pop();
      }
      if (stack.length === depth && stack[depth - 1]?.tagName !== tag) {
        stack.pop();
      }
      while (stack.length < depth) {
        const list = doc.createElement(tag);
        const parent = stack.at(-1);
        if (parent) {
          if (!parent.lastElementChild) {
            parent.append(doc.createElement("li"));
          }
          parent.lastElementChild?.append(list);
        } else {
          roots.push(list);
        }
        stack.push(list);
      }
      for (const ignored of paragraph.querySelectorAll("[style*='mso-list:Ignore']")) {
        ignored.remove();
      }
      const item = doc.createElement("li");
      item.append(...paragraph.childNodes);
      stack.at(-1)?.append(item);
    }
    run[0]?.replaceWith(...roots);
    for (const paragraph of run.slice(1)) {
      paragraph.remove();
    }
  }
}

/**
 * Pasted plain text as Markdown, read by a Marked of its own. Line breaks are kept. Indented lines
 * are not taken as code, because nobody indents a note to mean code. A tag that names no element,
 * such as a subtitle's speaker, is kept as text.
 *
 * HTML that holds an element Lexical keeps nothing of, such as a script, a style or an iframe, is
 * code to show, such as an embed code. Every piece of HTML in the paste then goes in as the text
 * copied. A block of it is a code block of HTML, which keeps its indents and spaces, and HTML within
 * a line is inline code. The Markdown around it is still read.
 *
 * A task list's items, as in `- [x] Done`, are read as the editor's Markdown value reads them,
 * line by line. Where the editor takes checklists, each run of them in a bulleted list is a
 * checklist of its own, with each item ticked or not, and the other items between them are
 * bulleted lists. Anywhere else, such as in a numbered list, an item keeps its box as text.
 */
function pasteMarked(checkLists: boolean) {
  const marked: Marked = new Marked({
    breaks: true,
    renderer: {
      html: (token: Tokens.HTML | Tokens.Tag) => {
        if (snippets.has(token)) {
          return token.block
            ? `<pre data-language="html"><code>${escapeHtml(token.text.replace(/\n+$/u, ""))}</code></pre>`
            : `<code>${escapeHtml(token.text)}</code>`;
        }
        return token.text.replace(htmlTag, (lexeme, name: string) =>
          knownElement(name) ? lexeme : escapeHtml(lexeme),
        );
      },
      // Marked draws the box as a disabled checkbox, which Lexical reads only in GitHub's markup.
      checkbox: ({ raw }) => escapeHtml(raw),
      list(token) {
        if (!checkLists || token.ordered || !token.items.some((item) => item.task)) {
          return false;
        }
        const runs: Tokens.ListItem[][] = [];
        for (const item of token.items) {
          const run = runs.at(-1);
          if (run?.[0]?.task === item.task) {
            run.push(item);
          } else {
            runs.push([item]);
          }
        }
        const drawn = (item: Tokens.ListItem) =>
          item.task
            ? `<li aria-checked="${item.checked === true}">${this.parser.parse(withoutBox(item.tokens))}</li>\n`
            : this.listitem(item);
        return runs.map((run) => `<ul>\n${run.map(drawn).join("")}</ul>\n`).join("");
      },
    },
  }).use({
    extensions: [inlineSnippet()],
    tokenizer: { code: () => undefined },
    hooks: { processAllTokens: (tokens) => markSnippets(marked, tokens) },
  });
  return marked;
}

/** A task item's tokens without its box, which Marked puts first, or first in its paragraph. */
function withoutBox(tokens: Token[]): Token[] {
  const [first, ...rest] = tokens;
  if (first?.type === "checkbox") {
    return rest;
  }
  if (first && "tokens" in first && first.tokens?.[0]?.type === "checkbox") {
    return [{ ...first, tokens: first.tokens.slice(1) } as Token, ...rest];
  }
  return tokens;
}

const pasteMarkdownPlain = pasteMarked(false);
const pasteMarkdownChecklists = pasteMarked(true);

const htmlTag = /<\/?(?<name>[a-zA-Z][a-zA-Z0-9-]*)(?:"[^"]*"|'[^']*'|[^'">])*>/gu;

/** Elements that Lexical drops with their content, or that hold nothing it keeps. */
const snippetElements = new Set([
  "embed",
  "iframe",
  "link",
  "meta",
  "noscript",
  "object",
  "script",
  "style",
  "template",
]);

/** The HTML in a paste that holds a snippet, which goes in as the text copied. */
const snippets = new WeakSet<Tokens.HTML | Tokens.Tag>();

function markSnippets(marked: Marked, tokens: Token[] | TokensList) {
  const html: (Tokens.HTML | Tokens.Tag)[] = [];
  // The callback returns nothing, so there is no promise to wait for.
  void marked.walkTokens(tokens, (token) => {
    if (token.type === "html") {
      html.push(token as Tokens.HTML | Tokens.Tag);
    }
  });
  const snippet = html.some((token) =>
    [...token.text.matchAll(htmlTag)].some((tag) =>
      snippetElements.has(tag.groups!.name!.toLowerCase()),
    ),
  );
  if (snippet) {
    for (const token of html) {
      snippets.add(token);
    }
  }
  return tokens;
}

/**
 * Reads a snippet's element within a line whole, with what is inside it. Marked would read only its
 * tags as HTML, and what is between them as Markdown, so a script's backticks would become code. A
 * script, a style or an iframe holds raw text, so the first end tag of its name ends it. The others
 * can nest, so they end at the end tag that balances the start tag.
 */
function inlineSnippet(): TokenizerExtension {
  const names = "iframe|noscript|object|script|style|template";
  // The name ends at a space, a slash or the tag's end, so `</script-widget>` is no script's end.
  const rest = `(?=[\\s/>])(?:"[^"]*"|'[^']*'|[^'">])*>`;
  const anyStartTag = new RegExp(`<(?:${names})(?=[\\s/>])`, "iu");
  const startTag = new RegExp(`^<(?<name>${names})${rest}`, "iu");
  const rawText = new Set(["iframe", "script", "style"]);
  return {
    name: "inlineSnippet",
    level: "inline",
    start: (src) => anyStartTag.exec(src)?.index,
    tokenizer: (src) => {
      const start = startTag.exec(src);
      if (!start) {
        return;
      }
      const name = start.groups!.name!.toLowerCase();
      const tags = new RegExp(`<(?<end>/?)${name}${rest}`, "giu");
      tags.lastIndex = start[0].length;
      let depth = 1;
      for (let tag = tags.exec(src); tag; tag = tags.exec(src)) {
        if (tag.groups!.end) {
          depth--;
        } else if (!rawText.has(name)) {
          depth++;
        }
        if (depth === 0) {
          const raw = src.slice(0, tags.lastIndex);
          return { type: "html", raw, text: raw, block: false, inLink: false, inRawBlock: false };
        }
      }
    },
  };
}

function escapeHtml(text: string) {
  return text.replace(/&/gu, "&amp;").replace(/</gu, "&lt;").replace(/>/gu, "&gt;");
}

function knownElement(name: string) {
  const tag = name.toLowerCase();
  return !tag.includes("-") && !(document.createElement(tag) instanceof HTMLUnknownElement);
}

/** Markdown as HTML, read as pasted Markdown is, with task lists as checklists if `checkLists`. */
export function pastedMarkdownToHtml(text: string, checkLists: boolean) {
  const marked = checkLists ? pasteMarkdownChecklists : pasteMarkdownPlain;
  return marked.parse(text, { async: false }) as string;
}

/**
 * Whether Markdown made only one paragraph of the text. If so, the text is pasted as it was, with
 * its runs of spaces and backslashes kept, as in a Windows path.
 */
export function isPlainParagraph(doc: Document) {
  return doc.body.children.length === 1 && isPlainParagraphs(doc);
}

/** Whether a document is only paragraphs of text and line breaks, with no formatting. */
export function isPlainParagraphs(doc: Document) {
  const elements = [...doc.body.children];
  return (
    elements.length > 0 &&
    elements.every(
      (paragraph) =>
        paragraph.nodeName === "P" &&
        [...paragraph.childNodes].every(
          (node) => node.nodeType === Node.TEXT_NODE || node.nodeName === "BR",
        ),
    )
  );
}

/** Puts a blank paragraph between pasted blocks, except after headings, for `addBlockSpacing`. */
export function addBlockSpacing(doc: Document) {
  const selector =
    "body > :not(h1, h2, h3, h4, h5, h6) + *, blockquote > :not(h1, h2, h3, h4, h5, h6) + *";
  for (const block of doc.querySelectorAll(selector)) {
    const spacer = doc.createElement("p");
    spacer.append(doc.createElement("br"));
    block.before(spacer);
  }
}

/** Whether text is a single web address, as a link pasted alone is. Other schemes stay text. */
export function isAutolinkableUrl(text: string) {
  return /^(?:https?:\/\/|www\.)[^\s]+$/iu.test(text);
}

/** Whether the node is inside a code block. @internal */
export function $inCodeBlock(node: LexicalNode | null) {
  for (let current = node; current; current = current.getParent()) {
    if ($isCodeNode(current)) {
      return true;
    }
  }
  return false;
}

// The source, set out to read.

/**
 * HTML set out to read, as the source shows it. The editor writes it all on one line, so each block
 * goes on a line of its own, indented by how deep it sits, such as a list's items inside the list.
 * The content of a block of text, which is its words and inline markup such as `<strong>` and
 * links, is kept as written, on the block's line. A `<pre>` keeps its lines as they are.
 */
export function formatHtml(html: string, indent = "  "): string {
  type Element = { tag: string; open: string; close: string; children: Node[] };
  type Node = Element | string;
  const root: Element = { tag: "", open: "", close: "", children: [] };
  const stack = [root];
  for (const match of html.matchAll(
    /<!--[\s\S]*?-->|<(?<closing>\/?)(?<name>[a-zA-Z][\w-]*)(?:"[^"]*"|'[^']*'|[^'">])*>|[^<]+|</gu,
  )) {
    const [token] = match;
    const { closing, name } = match.groups!;
    const top = stack.at(-1) ?? root;
    if (!name) {
      top.children.push(token);
      continue;
    }
    const tag = name.toLowerCase();
    if (closing) {
      // An end tag closes the nearest element of its name, and any elements left open inside it.
      let open = stack.length - 1;
      while (open > 0 && stack[open]?.tag !== tag) {
        open--;
      }
      const element = stack[open];
      if (open > 0 && element) {
        element.close = token;
        stack.length = open;
      }
      continue;
    }
    const element: Element = { tag, open: token, close: "", children: [] };
    top.children.push(element);
    if (!SOURCE_VOIDS.has(tag) && !token.endsWith("/>")) {
      stack.push(element);
    }
  }

  const isBlock = (node: Node): node is Element =>
    typeof node !== "string" && SOURCE_BLOCKS.has(node.tag);
  const inline = (node: Node): string =>
    typeof node === "string" ? node : node.open + node.children.map(inline).join("") + node.close;
  const lines: string[] = [];
  const write = (nodes: readonly Node[], depth: number) => {
    const pad = indent.repeat(depth);
    let run = "";
    // Words between blocks, if any, take a line of their own. Space between blocks is dropped.
    const flush = () => {
      const text = run.trim();
      if (text) {
        lines.push(pad + text);
      }
      run = "";
    };
    for (const node of nodes) {
      if (!isBlock(node)) {
        run += inline(node);
        continue;
      }
      flush();
      if (node.tag === "pre" || !node.children.some(isBlock)) {
        lines.push(pad + inline(node));
      } else {
        lines.push(pad + node.open);
        write(node.children, depth + 1);
        if (node.close) {
          lines.push(pad + node.close);
        }
      }
    }
    flush();
  };
  write(root.children, 0);
  return lines.join("\n");
}

/** Elements that take a line of their own in the source. */
const SOURCE_BLOCKS = new Set([
  "address",
  "article",
  "aside",
  "audio",
  "blockquote",
  "dd",
  "details",
  "div",
  "dl",
  "dt",
  "figcaption",
  "figure",
  "footer",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "header",
  "hr",
  "li",
  "main",
  "nav",
  "ol",
  "p",
  "pre",
  "section",
  "summary",
  "table",
  "tbody",
  "td",
  "tfoot",
  "th",
  "thead",
  "tr",
  "ul",
  "video",
]);

/** Elements that have no end tag. */
const SOURCE_VOIDS = new Set([
  "area",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "source",
  "track",
  "wbr",
]);
