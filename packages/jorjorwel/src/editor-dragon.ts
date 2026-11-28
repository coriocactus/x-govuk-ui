import {
  $createRangeSelectionFromDom,
  $getSelection,
  $isRangeSelection,
  $setSelection,
  type DOMSelectionBoundaryPoints,
  type LexicalEditor,
  type TextFormatType,
} from "lexical";

// Dictation with Dragon NaturallySpeaking, after Lexxy's. Dragon's web extension asks for each
// change in a window message. The message gives offsets in the field's text as the extension reads
// it from the DOM. Lexical's own handler, in `@lexical/dragon`, applies them to the text node at the
// caret instead, so the editor uses this one in its place. The handling of the messages is adapted
// from `@lexical/dragon`, as Lexxy's is.

/** Lexical's format for each command the extension sends, which it names as `execCommand` does. */
const formats = new Map<unknown, TextFormatType>([
  ["bold", "bold"],
  ["italic", "italic"],
  ["strikeThrough", "strikethrough"],
  ["subscript", "subscript"],
  ["superscript", "superscript"],
  ["underline", "underline"],
]);

/**
 * A change the extension asks for. Offsets are in the field's text, as `domPointAt` reads it. A
 * `text` of -1 changes only the selection, as a correction or a move by voice does.
 */
type DragonChange = {
  start: number;
  length: number;
  text: string | -1;
  selectionStart: number;
  selectionLength: number;
  format: TextFormatType | undefined;
};

/**
 * Makes the changes the extension asks for while the document has focus. While a field inside the
 * editor has focus, such as the link's address, the extension changes the field itself. One line
 * takes a new line as a space, and plain text takes no format.
 * @internal
 */
export function registerDragon(
  editor: LexicalEditor,
  { multiLine, richText }: { multiLine: boolean; richText: boolean },
) {
  const listen = (event: MessageEvent) => {
    const root = editor.getRootElement();
    const focused = root !== null && root.ownerDocument.activeElement === root;
    if (!focused || event.origin !== window.location.origin) {
      return;
    }
    const args = makeChangesArguments(event.data);
    if (!args) {
      return;
    }
    // The extension's listener would change the DOM itself, and Lexical would not see the change.
    // It would do so even for a request the editor cannot read.
    event.stopImmediatePropagation();
    const change = dragonChange(args);
    if (change) {
      applyChange(editor, change, multiLine, richText);
    }
  };
  // It captures, as Lexical's listener does, so it runs before any listener on the window that
  // does not.
  window.addEventListener("message", listen, true);
  return () => window.removeEventListener("message", listen, true);
}

/** The arguments of the extension's `makeChanges` request, or null for any other message. */
function makeChangesArguments(data: unknown): unknown {
  if (typeof data !== "string" || !data.includes("nuanria_messaging")) {
    return null;
  }
  try {
    const message = JSON.parse(data);
    const request =
      message?.protocol === "nuanria_messaging" &&
      message.type === "request" &&
      message.payload?.functionId === "makeChanges";
    return request ? message.payload.args : null;
  } catch {
    return null;
  }
}

/** The change a request's arguments ask for, or null when they are not as the protocol has them. */
function dragonChange(args: unknown): DragonChange | null {
  if (!Array.isArray(args)) {
    return null;
  }
  const [start, length, text, selectionStart, selectionLength, format] = args;
  if (
    ![start, length, selectionStart, selectionLength].every(Number.isFinite) ||
    !(typeof text === "string" || text === -1 || text === null)
  ) {
    return null;
  }
  // The extension takes null as empty text.
  return {
    start,
    length,
    text: text ?? "",
    selectionStart,
    selectionLength,
    format: formats.get(format),
  };
}

/**
 * Makes one change. The text changes in an update of its own, drawn at once, because the final
 * selection's offsets are found in the DOM of the changed text.
 */
function applyChange(
  editor: LexicalEditor,
  change: DragonChange,
  multiLine: boolean,
  richText: boolean,
) {
  editor.update(
    () => {
      const { start, length, text } = change;
      // As with the extension, a range outside the field changes neither the selection nor the
      // text. Otherwise the text would replace whatever was selected.
      if (start >= 0 && length >= 0 && !$select(editor, start, start + length)) {
        return;
      }
      const selection = $getSelection();
      if (typeof text !== "string" || !$isRangeSelection(selection)) {
        return;
      }
      if (text === "") {
        // Deleting by voice sends empty text. Lexical's `insertRawText("")` would leave the range.
        if (length > 0) {
          selection.removeText();
        }
        return;
      }
      const lines = text.replace(/\r\n?/gu, "\n");
      selection.insertRawText(multiLine ? lines : lines.replace(/\n/gu, " "));
    },
    { discrete: true },
  );
  editor.update(() => {
    const { selectionStart, selectionLength, format } = change;
    // A negative length collapses the selection. A range backwards would be replaced by the next
    // text typed.
    if (!$select(editor, selectionStart, selectionStart + Math.max(selectionLength, 0))) {
      return;
    }
    const selection = $getSelection();
    // A range of no length is collapsed, and so is one that falls only on a line feed between
    // blocks. A format there would apply to the next text typed instead.
    if (richText && format && $isRangeSelection(selection) && !selection.isCollapsed()) {
      selection.formatText(format);
    }
  });
}

/** Selects from one offset to another in the field's text, and says whether it could. */
function $select(editor: LexicalEditor, from: number, to: number) {
  const root = editor.getRootElement();
  const anchor = root && domPointAt(root, from);
  const focus = root && domPointAt(root, to);
  if (!anchor || !focus) {
    return false;
  }
  const points: DOMSelectionBoundaryPoints = {
    anchorNode: anchor.node,
    anchorOffset: anchor.offset,
    focusNode: focus.node,
    focusOffset: focus.offset,
  };
  // Lexical takes a selection without `getComposedRanges` as these four points alone.
  const selection = $createRangeSelectionFromDom(points as Selection, editor);
  if (!selection) {
    return false;
  }
  $setSelection(selection);
  return true;
}

/** The elements the extension reads as blocks, with a line feed between their text and the rest. */
const blockTags = new Set([
  "P",
  "DIV",
  "UL",
  "LI",
  "OL",
  "BLOCKQUOTE",
  "TH",
  "TR",
  "TD",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
]);

/** The elements whose text the extension reads. */
const readTags = new Set([
  ...blockTags,
  "BR",
  "SPAN",
  "I",
  "B",
  "U",
  "A",
  "S",
  "FONT",
  "EM",
  "STRONG",
  "SMALL",
  "TABLE",
  "TBODY",
  "CENTER",
]);

/** The elements the extension leaves out without a placeholder. */
const skippedTags = new Set(["SCRIPT", "STYLE"]);

/** What the extension counts in place of an element whose text it does not read. */
const placeholder = "[~]";

type DomPoint = { node: Node; offset: number };

/**
 * The DOM point at an offset in the field's text, as the extension reads the text, or null when the
 * offset is outside the field. The extension counts one line feed where a block starts or ends after
 * text, and one for each `<br>`. It counts "[~]" for each element it does not read, such as
 * `<mark>`, `<code>`, `<hr>` or an attachment, and skips its contents. Offsets count UTF-16 code
 * units, as DOM offsets do.
 */
function domPointAt(root: HTMLElement, offset: number): DomPoint | null {
  // The extension's line feed on macOS, and on Windows, where Dragon runs.
  const lineFeed = navigator.appVersion.includes("Mac") ? "\r" : "\r\n";
  let length = 0;
  // What the text read so far ends with. It decides whether a block adds a line feed, and whether
  // white space counts.
  let lastBreak: "start" | "block" | "br" | null = "start";
  let point: DomPoint | null = null;
  let passed = false;
  // Points come in document order, so the offset falls on the last point at or before it. The start
  // of a text comes after the end of the text before it, so it wins where both are at the offset.
  const mark = (node: Node, at: number) => {
    if (offset >= 0 && length <= offset) {
      point = { node, offset: at };
    } else {
      passed = true;
    }
  };
  const breakLine = () => {
    if (lastBreak === null) {
      length += lineFeed.length;
      lastBreak = "block";
    }
  };
  const visit = (parent: Node) => {
    for (const [index, node] of [...parent.childNodes].entries()) {
      if (passed) {
        return;
      }
      if (node instanceof Text) {
        for (let at = 0; at < node.data.length; at++) {
          const counted = countedLength(node.data[at]!, lastBreak);
          mark(node, at);
          length += counted;
          if (counted > 0) {
            lastBreak = null;
          }
          mark(node, at + 1);
        }
      } else if (!readTags.has(node.nodeName)) {
        if (!skippedTags.has(node.nodeName)) {
          mark(parent, index);
          length += placeholder.length;
          lastBreak = null;
          mark(parent, index + 1);
        }
      } else if (node.nodeName === "BR") {
        mark(parent, index);
        length += lineFeed.length;
        lastBreak = "br";
        mark(parent, index + 1);
      } else {
        const block = blockTags.has(node.nodeName);
        if (block) {
          breakLine();
        }
        visit(node);
        if (block) {
          breakLine();
        }
      }
    }
  };
  visit(root);
  return passed || length >= offset ? point : null;
}

/**
 * How many characters the extension counts for one of the DOM's. A no-break space counts as one,
 * and a zero-width space as none. Any other white space counts as one, unless the text so far is
 * empty or ends in a line feed. Then only a space counts, and only after a line feed.
 */
function countedLength(character: string, lastBreak: "start" | "block" | "br" | null) {
  if (character === "\u00a0") {
    return 1;
  }
  if (character === " " && (lastBreak === "block" || lastBreak === "br")) {
    return 1;
  }
  if (character === "\u200b") {
    return 0;
  }
  if (/\s/u.test(character)) {
    return lastBreak ? 0 : 1;
  }
  return 1;
}
