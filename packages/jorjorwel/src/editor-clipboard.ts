import {
  $handlePlainTextDrop,
  caretFromPoint,
  type ExportMimeTypeConfig,
  type ImportMimeTypeConfig,
} from "@lexical/clipboard";
import { $isHorizontalRuleNode } from "@lexical/extension";
import { $generateNodesFromDOM } from "@lexical/html";
import { $createLinkNode, $isLinkNode, $toggleLink } from "@lexical/link";
import { $descendantsMatching, $findMatchingParent, mergeRegister } from "@lexical/utils";
import {
  $addUpdateTag,
  $createLineBreakNode,
  $createParagraphNode,
  $createRangeSelection,
  $createTextNode,
  $getEditor,
  $getNearestNodeFromDOMNode,
  // biome-ignore lint/suspicious/noDeprecatedImports: Lexical deprecates only the generic overload, which this file does not call.
  $getNodeByKey,
  $getSelection,
  $isElementNode,
  $isLineBreakNode,
  $isParagraphNode,
  $isRangeSelection,
  $isTextNode,
  $normalizeSelection__EXPERIMENTAL,
  $onUpdate,
  $setSelection,
  type BaseSelection,
  COMMAND_PRIORITY_NORMAL,
  CONTROLLED_TEXT_INSERTION_COMMAND,
  DROP_COMMAND,
  type LexicalEditor,
  type LexicalNode,
  PASTE_COMMAND,
  PASTE_TAG,
  type RangeSelection,
  SELECTION_INSERT_CLIPBOARD_NODES_COMMAND,
} from "lexical";
import { codeLanguage, safeStyle } from "x-govuk-ui/internal";
import { attachmentState, keepsPasted } from "./editor-attachment-state";
import {
  $isAttachmentNode,
  $isGallery,
  type AttachmentNode,
  EmbedNode,
} from "./editor-attachments";
import { $checkPastedColours } from "./editor-colours";
import { $insertAtCursor, $insertBesideNestedBlock, $replaceInLink } from "./editor-commands";
import type { EditorLinkPaste, EditorMarkdownPaste } from "./editor-context";
import {
  $decodeSpaces,
  $inCodeBlock,
  addBlockSpacing,
  formatPastedHtml,
  isAutolinkableUrl,
  isPlainParagraph,
  isPlainParagraphs,
  parseHtml,
  pastedMarkdownToHtml,
} from "./editor-html";

type ClipboardOptions = {
  markdown: boolean;
  /** Whether pasted Markdown's task lists become checklists. */
  checkLists: boolean;
  /**
   * Takes more than one line. Without it, a paste or a drop goes in on one line, as `oneLine` says.
   */
  multiLine: boolean;
  attachments: boolean;
  /** Stores files and puts them at the caret, with a description for an image copied alone. */
  upload: (files: File[], altText?: string) => void;
  onLinkPaste: (paste: EditorLinkPaste) => void;
  onMarkdownPaste: (paste: EditorMarkdownPaste) => void;
};

const LEXICAL_TYPE = "application/x-lexical-editor";
/** The marker Lexical puts on a drag from one of its editors. */
const LEXICAL_DRAG_TYPE = "application/x-lexical-drag";

/** The Lexical JSON each editor last copied, cut or dragged out, whose colours are its own. */
const copiedJson = new WeakMap<LexicalEditor, string>();

/** Whether Lexical is reading JSON that the editor itself wrote, from a paste or a drop. */
let readingOwnJson = false;

/**
 * How the editor writes its text for the clipboard and for a drag. It writes Lexical's JSON as
 * Lexical does, and remembers it, so it can tell its own text from another Editor's when that text
 * is pasted or dropped.
 * @internal
 */
export const clipboardExports: ExportMimeTypeConfig = {
  [LEXICAL_TYPE]: [
    (_selection, next) => {
      const json = next();
      if (json) {
        copiedJson.set($getEditor(), json);
      }
      return json;
    },
  ],
};

/**
 * How the editor reads what Lexical inserts from a paste or a drop. That is a drag from a Lexical
 * editor, and whatever the paste handler leaves, such as Lexical's JSON. Lexical's own importer
 * reads the JSON. While that JSON is what the editor itself last wrote, its text keeps its colours.
 * HTML goes in through `$insertHtml`, as HTML that the paste handler takes does. Such HTML comes
 * beside JSON from a Lexical editor of another namespace, which Lexical cannot read. @internal
 */
export const clipboardImports: ImportMimeTypeConfig = {
  [LEXICAL_TYPE]: [
    (data, _selection, $next) => {
      readingOwnJson = data === copiedJson.get($getEditor());
      try {
        return $next();
      } finally {
        readingOwnJson = false;
      }
    },
  ],
  "text/html": [
    (data, selection) => {
      $insertHtml(parseHtml(data), selection);
      return true;
    },
  ],
};

/**
 * Pasted or dropped HTML, as nodes, once `formatPastedHtml` has cleaned it up. As its nodes read
 * the HTML, they leave out what the editor does not take, such as attachments without onUpload.
 * Loose text stays loose, to join the line it goes into.
 *
 * Lexical tags a paste's update as a paste, but not a drop's, so the tag is added here. The
 * editor's nodes read it as they go in, so a dropped image that is data is stored, as a pasted one
 * is. The tag also gives a drop its own step in the history.
 */
function $readHtml(doc: Document) {
  $addUpdateTag(PASTE_TAG);
  formatPastedHtml(doc);
  const nodes = $generateNodesFromDOM($getEditor(), doc);
  $decodeSpaces(nodes);
  return nodes;
}

/** Puts pasted or dropped HTML in at the selection, as `$readHtml` reads it. */
function $insertHtml(doc: Document, selection: BaseSelection | null) {
  const nodes = $readHtml(doc);
  const handled =
    selection !== null &&
    $getEditor().dispatchCommand(SELECTION_INSERT_CLIPBOARD_NODES_COMMAND, { nodes, selection });
  if (!handled) {
    $insertAtCursor(nodes);
  }
}

/**
 * Pasting, after Lexxy's. Into code, anything goes in as plain text. A web address alone goes in as
 * a link, or as the link of the selected words. Plain text is read as Markdown, unless it is only a
 * paragraph. Plain text that goes in as text takes the formatting and colours at the caret, as
 * typed text does, and keeps its line breaks, with a new paragraph after each blank line. Markdown
 * and HTML keep only their own formatting. HTML from another page or from Word is cleaned up first.
 * Code copied from VS Code goes in as a code block. Files go in as attachments. A drop from outside
 * the editor goes in as a paste of the same data does. Without `multiLine`, text goes in on one
 * line.
 */
export function registerClipboard(editor: LexicalEditor, options: ClipboardOptions) {
  const lines = (text: string) => (options.multiLine ? text : oneLine(text));
  const linkPasted = (key: string, url: string) =>
    options.onLinkPaste({
      url,
      replaceWith: (html, { attachment = false } = {}) =>
        editor.update(() => {
          const node = $getNodeByKey(key);
          if (!node) {
            return;
          }
          const selection = $getSelection();
          const selected =
            $isRangeSelection(selection) &&
            selection.getNodes().some((each) => each.is(node) || each.getParent()?.is(node));
          if (selected) {
            $setSelection(null);
          }
          const replacement = $htmlNode(editor, html, attachment);
          node.replace(replacement);
          if (selected) {
            replacement.selectEnd();
          }
        }),
      insertBelow: (html, { attachment = false } = {}) =>
        editor.update(() => {
          const node = $getNodeByKey(key);
          if (!node) {
            return;
          }
          (node.getTopLevelElement() ?? node).insertAfter($htmlNode(editor, html, attachment));
        }),
    });

  const pasteUrl = (url: string) => {
    // An address that starts www. is a web page's address, as the browser would read it, not a
    // path.
    const href = /^www\./iu.test(url) ? `https://${url}` : url;
    // A paste or a drop is already an update, so this one runs only once the handler returns. The
    // link's key is therefore known only inside it, and the page is told once the link is in.
    editor.update(
      () => {
        const key = $linkSelection(href, url, options.markdown);
        if (key) {
          $onUpdate(() => linkPasted(key, href));
        }
      },
      { tag: PASTE_TAG },
    );
  };

  /**
   * Puts paragraphs of plain text in at the caret. Their text takes the formatting and colours at
   * the caret, as typed text does, so its colours are the editor's own, and are not checked.
   * Several paragraphs go in beside a paragraph in a quotation, as pasted HTML does.
   */
  const $insertAsTyped = (paragraphs: LexicalNode[]) => {
    const selection = $getSelection();
    const format = $isRangeSelection(selection) ? selection.format : 0;
    const style = $isRangeSelection(selection) ? selection.style : "";
    for (const node of $descendantsMatching(paragraphs, $isTextNode)) {
      node.setFormat(format).setStyle(style);
    }
    if (!($isRangeSelection(selection) && $insertBesideNestedBlock(selection, paragraphs))) {
      $insertAtCursor(paragraphs);
    }
  };

  const pasteText = (text: string) =>
    editor.update(
      () => {
        if ($pastedInLink($getSelection(), lines(text))) {
          return;
        }
        const paragraphs = plainParagraphs(lines(text)).map((paragraph) => {
          const block = $createParagraphNode();
          for (const [index, line] of paragraph.entries()) {
            if (index > 0) {
              block.append($createLineBreakNode());
            }
            block.append($createTextNode(line));
          }
          return block;
        });
        $insertAsTyped(paragraphs);
      },
      { tag: PASTE_TAG },
    );

  /** Pastes HTML. With `asTyped`, it is plain paragraphs, which go in as `$insertAsTyped` says. */
  const pasteDocument = (doc: Document, asTyped = false) =>
    editor.update(() => {
      if (!asTyped) {
        $insertHtml(doc, $getSelection());
        return;
      }
      const nodes = $readHtml(doc);
      if (!options.multiLine) {
        $putOnOneLine(nodes);
      }
      $insertAsTyped(nodes);
    });

  const pasteMarkdown = (text: string) => {
    if (!text) {
      return;
    }
    const doc = parseHtml(pastedMarkdownToHtml(text, options.checkLists));
    // Markdown that writes nothing, such as a link's reference or a comment, goes in as its text.
    const empty = doc.body.children.length === 0 && !doc.body.textContent?.trim();
    if (empty || isPlainParagraph(doc)) {
      return pasteText(text);
    }
    options.onMarkdownPaste({
      markdown: text,
      document: doc,
      addBlockSpacing: () => addBlockSpacing(doc),
    });
    // Paragraphs of text alone have no formatting of their own, so they take the caret's, as plain
    // text does. They are judged as they go in, after the page has changed them.
    pasteDocument(doc, isPlainParagraphs(doc));
  };

  /** Keeps the page where it is, as Safari scrolls to the top after a pasted attachment. */
  const uploadKeepingScroll = (files: File[], altText?: string) => {
    const { scrollX, scrollY } = window;
    options.upload(files, altText);
    requestAnimationFrame(() => {
      window.scrollTo(scrollX, scrollY);
      editor.focus();
    });
  };

  /**
   * Puts in what a paste, or a drop from outside the editor, carries, as the whole of it decides.
   * Returns whether it took the data. Lexical inserts what it leaves, such as Lexical's JSON. It
   * runs inside the paste's or the drop's update, so it reads the selection there, which a drop has
   * already moved to the drop point. The insertions it starts are nested updates, which Lexical
   * runs straight after, in the same update.
   */
  const $insertTransfer = (data: DataTransfer) => {
    const types = [...data.types];
    const lexical = types.includes(LEXICAL_TYPE);
    const selection = $getSelection();
    if ($isRangeSelection(selection) && $inCodeBlock(selection.anchor.getNode())) {
      const text = data.getData("text/plain");
      if (text) {
        editor.update(
          () => {
            const selection = $getSelection();
            if ($isRangeSelection(selection)) {
              selection.insertRawText(lines(text));
            }
          },
          { tag: PASTE_TAG },
        );
      }
      return true;
    }
    const plainOnly = types.length === 1 && types[0] === "text/plain";
    const mode = vsCodeMode(data);
    const prose = mode !== null && vsCodeProse.has(mode);
    if (plainOnly || isUrlOnly(data, lexical) || prose) {
      const text = data.getData("text/plain") || data.getData("text/uri-list");
      const url = text.trim();
      if (isAutolinkableUrl(url)) {
        pasteUrl(url);
      } else if (options.markdown) {
        pasteMarkdown(text);
      } else {
        // As text, as with `markdown` on. Lexical would read VS Code's HTML as a code block.
        pasteText(text);
      }
      return true;
    }
    // Code from VS Code is a code block by what VS Code says it is. Lexical would make one of VS
    // Code's HTML only where its font is monospace, which a font chosen in VS Code may not name.
    if (mode !== null && data.getData("text/plain")) {
      pasteDocument(vsCodeBlock(data.getData("text/plain"), mode));
      return true;
    }
    const html = data.getData("text/html");
    const files = [...data.files];
    // An image copied from a page comes as its file and its HTML, and the file is stored.
    const image = options.attachments && files.length ? copiedImage(html) : null;
    if (image) {
      uploadKeepingScroll(files, image.getAttribute("alt") ?? undefined);
      return true;
    }
    // HTML is cleaned up whether or not the editor takes attachments, because most HTML pasted
    // from Word, Outlook and Gmail has no attachments.
    if (html && !lexical) {
      pasteDocument(parseHtml(html));
      return true;
    }
    if (options.attachments && files.length) {
      uploadKeepingScroll(files);
      return true;
    }
    return false;
  };

  return mergeRegister(
    editor.registerCommand(
      PASTE_COMMAND,
      (event) => {
        const data = (event as ClipboardEvent).clipboardData;
        if (!data || !$insertTransfer(data)) {
          return false;
        }
        event.preventDefault();
        return true;
      },
      COMMAND_PRIORITY_NORMAL,
    ),
    // A drop from outside the editor goes in as a paste of the same data would. The browser puts
    // in text and HTML from another app or page with an `insertFromDrop`, at the drop point. Files
    // are dropped without one, so the editor puts the caret at the drop point itself, as Lexical
    // does for files. A drag from a Lexical editor, such as text moved within this one, is left to
    // Lexical, which moves it.
    editor.registerCommand(
      CONTROLLED_TEXT_INSERTION_COMMAND,
      (input) => {
        const data = typeof input === "string" ? null : input.dataTransfer;
        if (
          typeof input === "string" ||
          input.inputType !== "insertFromDrop" ||
          !data ||
          fromLexical(data) ||
          !$insertTransfer(data)
        ) {
          return false;
        }
        input.preventDefault();
        return true;
      },
      COMMAND_PRIORITY_NORMAL,
    ),
    editor.registerCommand(
      DROP_COMMAND,
      (event) => {
        const data = event.dataTransfer;
        if (!data?.files.length || fromLexical(data)) {
          return false;
        }
        $selectDropPoint(editor, event);
        if (!$insertTransfer(data)) {
          return false;
        }
        event.preventDefault();
        return true;
      },
      COMMAND_PRIORITY_NORMAL,
    ),
    // A link copied alone, such as from a page, goes in as a link to its address, with the address
    // as its text. It tells the page, as a link typed as text does. Blocks copied from an editor
    // go in beside a paragraph in a quotation, as pasted HTML does. Lexical inserts dropped text
    // here too.
    editor.registerCommand(
      SELECTION_INSERT_CLIPBOARD_NODES_COMMAND,
      ({ nodes, selection }) => {
        $removeRefusedAttachments(editor, nodes);
        if (!options.multiLine) {
          $putOnOneLine(nodes);
        }
        // After the line is made, so the spaces put in it have their colours checked too.
        $keepOnlyColours(nodes, !readingOwnJson);
        if (!$isRangeSelection(selection)) {
          return false;
        }
        const url = bareUrl(nodes);
        if (!url) {
          return $insertBesideNestedBlock(selection, nodes);
        }
        const key = $linkSelection(url, url, options.markdown, selection);
        if (key) {
          $onUpdate(() => linkPasted(key, url));
        }
        return true;
      },
      COMMAND_PRIORITY_NORMAL,
    ),
  );
}

/**
 * Puts plain text pasted over words of a link in the link, as typed text goes. Text of several
 * lines makes lines of its own, which a link does not hold, so it goes in as before.
 */
function $pastedInLink(selection: BaseSelection | null, text: string) {
  return (
    $isRangeSelection(selection) &&
    !selection.isCollapsed() &&
    !/[\r\n]/u.test(text) &&
    $replaceInLink(selection, text) !== null
  );
}

/** Whether a drag comes from a Lexical editor, which marks its drags. */
function fromLexical(data: DataTransfer) {
  return data.types.includes(LEXICAL_DRAG_TYPE);
}

/**
 * Puts the caret where a drop lands, as Lexical does for dropped files. Where the point finds no
 * caret, such as in the editor's padding, the caret stays where it was.
 */
function $selectDropPoint(editor: LexicalEditor, event: DragEvent) {
  const point = caretFromPoint(event.clientX, event.clientY, editor.getRootElement());
  const node = point && $getNearestNodeFromDOMNode(point.node);
  if (!point || !node) {
    return;
  }
  const selection = $createRangeSelection();
  if ($isTextNode(node)) {
    selection.anchor.set(node.getKey(), point.offset, "text");
    selection.focus.set(node.getKey(), point.offset, "text");
  } else {
    const parent = node.getParentOrThrow().getKey();
    const offset = node.getIndexWithinParent() + 1;
    selection.anchor.set(parent, offset, "element");
    selection.focus.set(parent, offset, "element");
  }
  $setSelection($normalizeSelection__EXPERIMENTAL(selection));
}

/**
 * Takes out of pasted nodes each attachment the editor does not keep, at any depth, as in a
 * gallery. Every Editor shares one Lexical namespace. What one Editor copies, another therefore
 * reads from Lexical's JSON, which skips the checks made as HTML is read. Lexical inserts this same
 * array when no handler claims the paste, so the array is changed in place.
 */
function $removeRefusedAttachments(editor: LexicalEditor, nodes: LexicalNode[]) {
  const state = attachmentState(editor);
  const refused = new Set<LexicalNode>(
    $descendantsMatching(
      nodes,
      (node): node is AttachmentNode => $isAttachmentNode(node) && !keepsPasted(state, node.__data),
    ),
  );
  for (const node of refused) {
    node.remove();
  }
  nodes.splice(0, nodes.length, ...nodes.filter((node) => !refused.has(node)));
}

/**
 * Plain text's paragraphs, each as its lines, as Markdown reads plain text. A blank line, or a run of
 * them, starts a new paragraph, and any other line break stays a line break, where the text broke
 * its line. Lexical makes a paragraph of each line instead. Text pasted with `markdown` on or off
 * therefore goes in the same way.
 */
function plainParagraphs(text: string) {
  return text
    .replace(/\r\n?/gu, "\n")
    .split(/\n(?:[ \t]*\n)+/u)
    .map((paragraph) => paragraph.split("\n"));
}

/**
 * Pasted text, on one line, for an editor without `multiLine`. That editor takes no Enter, so its
 * document is one line. Each run of line breaks becomes one space, and those at either end go. A
 * text input puts a space for each line break. Here a blank line between paragraphs leaves one
 * space, as it does between paragraphs of pasted HTML.
 */
function oneLine(text: string) {
  return text.replace(/^[\r\n]+|[\r\n]+$/gu, "").replace(/[\r\n]+/gu, " ");
}

/**
 * Puts pasted or dropped nodes on one line, for an editor without `multiLine`, as `oneLine` puts
 * text. That includes text that Lexical puts in itself, such as text dragged from another Editor.
 * Lexical inserts this same array when no handler claims the paste, so the array is changed in
 * place.
 */
function $putOnOneLine(nodes: LexicalNode[]) {
  nodes.splice(0, nodes.length, ...$oneLineOf(nodes));
}

/**
 * Nodes on one line. Each block, such as a paragraph, heading, list item or table cell, gives its
 * text to the line. A space goes between blocks, and in place of each line break and divider. It
 * takes the formatting and colours of the text on both sides where they match, so a highlight has
 * no gap. Text keeps its formatting and links. A link can hold blocks too, as a link around a
 * heading does, and they go on one line inside it. Attachments and galleries stay blocks, because
 * they never sit on a line, and dropping them would lose the files.
 */
function $oneLineOf(nodes: LexicalNode[]) {
  const line: LexicalNode[] = [];
  let apart = false;
  const $add = (node: LexicalNode) => {
    if ($isLineBreakNode(node) || $isHorizontalRuleNode(node)) {
      apart = true;
      return;
    }
    if ($isElementNode(node) && !node.isInline() && !$isGallery(node)) {
      apart = true;
      for (const child of node.getChildren()) {
        $add(child);
      }
      apart = true;
      return;
    }
    if ($isElementNode(node) && node.isInline()) {
      const children = $oneLineOf(node.getChildren());
      node.clear().append(...children);
    }
    const previous = line.at(-1);
    if (apart && previous?.isInline() && node.isInline()) {
      const space = $createTextNode(" ");
      if (
        $isTextNode(previous) &&
        $isTextNode(node) &&
        previous.getFormat() === node.getFormat() &&
        previous.getStyle() === node.getStyle()
      ) {
        space.setFormat(node.getFormat()).setStyle(node.getStyle());
      }
      line.push(space);
    }
    apart = false;
    line.push(node);
  };
  for (const node of nodes) {
    $add(node);
  }
  return line;
}

/**
 * Pastes text on one line, as `oneLine` gives it, in a plain text editor without `multiLine`, and
 * drops it so too. Lexical's plain text would put in each line break. Text from another app or page
 * is dropped with the browser's `insertFromDrop`.
 *
 * Lexical puts in text dragged from one of its editors itself, as the drop happens, and removes it
 * from where it was dragged. A drop's data cannot be changed, so Lexical is given a copy of the
 * drop, with the text on one line, and does all the rest as it would. @internal
 */
export function registerOneLinePlainText(editor: LexicalEditor) {
  const insert = (data: DataTransfer | null | undefined) => {
    const text = data?.getData("text/plain") || data?.getData("text/uri-list");
    if (!text) {
      return false;
    }
    editor.update(
      () => {
        const selection = $getSelection();
        if ($isRangeSelection(selection)) {
          selection.insertRawText(oneLine(text));
        }
      },
      { tag: PASTE_TAG },
    );
    return true;
  };
  return mergeRegister(
    editor.registerCommand(
      PASTE_COMMAND,
      (event) => {
        if (!insert((event as ClipboardEvent).clipboardData)) {
          return false;
        }
        event.preventDefault();
        return true;
      },
      COMMAND_PRIORITY_NORMAL,
    ),
    editor.registerCommand(
      CONTROLLED_TEXT_INSERTION_COMMAND,
      (input) => {
        if (
          typeof input === "string" ||
          input.inputType !== "insertFromDrop" ||
          !insert(input.dataTransfer)
        ) {
          return false;
        }
        input.preventDefault();
        return true;
      },
      COMMAND_PRIORITY_NORMAL,
    ),
    editor.registerCommand(
      DROP_COMMAND,
      (event) => {
        const data = event.dataTransfer;
        const text = data?.getData("text/plain") || data?.getData("text/uri-list");
        if (!(data && text && fromLexical(data))) {
          return false;
        }
        const flat = new DataTransfer();
        flat.setData(LEXICAL_DRAG_TYPE, data.getData(LEXICAL_DRAG_TYPE));
        flat.setData("text/plain", oneLine(text));
        const copy = new DragEvent("drop", {
          dataTransfer: flat,
          clientX: event.clientX,
          clientY: event.clientY,
        });
        if (!$handlePlainTextDrop(copy, editor)) {
          return false;
        }
        event.preventDefault();
        return true;
      },
      COMMAND_PRIORITY_NORMAL,
    ),
  );
}

/**
 * Leaves pasted or dropped text only its colours, as Rich text keeps them. Lexical's JSON keeps a
 * text's whole style, and Lexical draws every property in it. Any page can put JSON in the Editor's
 * namespace on the clipboard, in its own copy event, with a style that loads an image or covers the
 * page.
 *
 * With `check`, the colours are also checked against the ones the editor offers or permits. Text is
 * checked unless it comes as JSON that the editor itself wrote as it copied, cut or dragged. JSON
 * from another Editor can hold colours this editor does not offer. The editor's own text keeps its
 * colours, because its value can give it colours it does not offer.
 */
function $keepOnlyColours(nodes: LexicalNode[], check: boolean) {
  for (const node of $descendantsMatching(nodes, $isTextNode)) {
    node.setStyle(safeStyle(node.getStyle()));
    if (check) {
      $checkPastedColours(node);
    }
  }
}

/**
 * Links the selected words to an address. With nothing selected, it puts the address in as a link,
 * with `text` as its words. With `markdown` on, `text` goes in as text instead straight after a
 * Markdown link's `[text](`. Lexical's link shortcut reads only text, so the `)` typed next makes
 * the link. Returns the new link's key, or nothing where no link was put in.
 */
function $linkSelection(
  href: string,
  text: string,
  markdown: boolean,
  selection = $getSelection(),
) {
  if (!$isRangeSelection(selection)) {
    return null;
  }
  if (!selection.isCollapsed()) {
    $toggleLink(null);
    $toggleLink(href);
    return null;
  }
  if (markdown && $afterMarkdownLinkStart(selection)) {
    selection.insertText(text);
    return null;
  }
  const link = $createLinkNode(href).append($createTextNode(text));
  $insertAtCursor([link]);
  return link.getKey();
}

/**
 * Whether the caret follows a Markdown link's `[text](` in the same text. The text in the brackets
 * is matched as Lexical's link shortcut matches it, with one level of brackets inside.
 */
function $afterMarkdownLinkStart(selection: RangeSelection) {
  const node = selection.anchor.getNode();
  if (!$isTextNode(node) || $findMatchingParent(node, $isLinkNode)) {
    return false;
  }
  const before = node.getTextContent().slice(0, selection.anchor.offset);
  return /\[[^[\]]*(?:\[[^[\]]*\][^[\]]*)*\]\($/u.test(before);
}

/** HTML from the page itself, as nodes, or whole as an embed that cannot be edited. */
function $htmlNode(editor: LexicalEditor, html: string, attachment: boolean): LexicalNode {
  if (attachment) {
    return new EmbedNode(html);
  }
  const [first] = $generateNodesFromDOM(editor, parseHtml(html));
  return first ?? $createParagraphNode();
}

/**
 * Whether what was copied is a web address alone, in whichever form the browser gives it. That may
 * be a URI list, plain text, or HTML that is only a link to it.
 */
function isUrlOnly(data: DataTransfer, lexical: boolean) {
  if (lexical) {
    return false;
  }
  const types = [...data.types];
  if (types.includes("text/uri-list")) {
    return types.every((type) => type === "text/plain" || type === "text/uri-list");
  }
  if (data.files.length) {
    return false;
  }
  const text = data.getData("text/plain").trim();
  if (!isAutolinkableUrl(text)) {
    return false;
  }
  const html = data.getData("text/html");
  if (!html) {
    return true;
  }
  const doc = parseHtml(html);
  if (doc.body.textContent?.trim() !== text) {
    return false;
  }
  const links = doc.body.querySelectorAll("a");
  return links.length === 0 || (links.length === 1 && links[0]?.getAttribute("href") === text);
}

/**
 * The language of the file that VS Code, or an editor built on it such as Cursor, copied text from,
 * as VS Code names it, such as `typescript`. VS Code names it in `vscode-editor-data`, which only
 * Chromium's browsers pass on to the page. It is null for a copy from anywhere else.
 */
function vsCodeMode(data: DataTransfer) {
  if (!data.types.includes("vscode-editor-data")) {
    return null;
  }
  try {
    const { mode } = JSON.parse(data.getData("vscode-editor-data"));
    return typeof mode === "string" ? mode : null;
  } catch {
    // Any app can write the type, so it may not be VS Code's JSON.
    return null;
  }
}

/** VS Code's languages whose text is pasted as text, to be read as Markdown. */
const vsCodeProse = new Set(["markdown", "plaintext"]);

/**
 * Code copied from VS Code, as a code block in its language, where sugar-high colours it. The text
 * is the code, as VS Code's HTML holds nothing more but its colours.
 */
function vsCodeBlock(text: string, mode: string) {
  const doc = document.implementation.createHTMLDocument("");
  const pre = doc.createElement("pre");
  const language = codeLanguage(mode);
  if (language) {
    pre.dataset.language = language;
  }
  pre.textContent = text.replace(/\r\n?/gu, "\n");
  doc.body.append(pre);
  return doc;
}

function copiedImage(html: string) {
  if (!html) {
    return null;
  }
  const children = [...parseHtml(html).body.children];
  return children.length === 1 && children[0]?.tagName === "IMG" ? children[0] : null;
}

/** The address of a link pasted alone whose text is its address. */
function bareUrl(nodes: LexicalNode[]) {
  if (nodes.length !== 1) {
    return null;
  }
  let node: LexicalNode | undefined = nodes[0];
  if ($isParagraphNode(node)) {
    const children = node.getChildren();
    node = children.length === 1 ? children[0] : undefined;
  }
  if (!$isLinkNode(node)) {
    return null;
  }
  const url = node.getURL();
  return url && node.getTextContent() === url ? url : null;
}
