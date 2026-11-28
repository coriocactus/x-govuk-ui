import { $isCodeHighlightNode, CodeNode } from "@lexical/code-core";
import { $isAutoLinkNode, $isLinkNode, AutoLinkNode, LinkNode } from "@lexical/link";
import { $isListItemNode, $isListNode, ListItemNode, ListNode } from "@lexical/list";
import { $isHeadingNode, $isQuoteNode, HeadingNode, QuoteNode } from "@lexical/rich-text";
import {
  $findCellNode,
  $isTableCellNode,
  $isTableNode,
  $isTableRowNode,
  $isTableSelection,
} from "@lexical/table";
import { $getNearestNodeOfType, IS_APPLE, mergeRegister } from "@lexical/utils";
import {
  $addUpdateTag,
  $caretFromPoint,
  $createLineBreakNode,
  $createParagraphNode,
  $createRangeSelectionFromDom,
  $createTextNode,
  $findMatchingParent,
  $getChildCaret,
  $getNearestNodeFromDOMNode,
  // biome-ignore lint/suspicious/noDeprecatedImports: deprecated only with a type argument
  $getNodeByKey,
  $getPreviousSelection,
  $getRoot,
  $getSelection,
  $hasUpdateTag,
  $isDecoratorNode,
  $isElementNode,
  $isParagraphNode,
  $isRangeSelection,
  $isRootOrShadowRoot,
  $isSiblingCaret,
  $isTextNode,
  $normalizeCaret,
  $onUpdate,
  $setPointFromCaret,
  $setSelection,
  $splitNode,
  CLICK_COMMAND,
  COMMAND_PRIORITY_CRITICAL,
  COMMAND_PRIORITY_HIGH,
  COMMAND_PRIORITY_LOW,
  COMMAND_PRIORITY_NORMAL,
  CONTROLLED_TEXT_INSERTION_COMMAND,
  DELETE_CHARACTER_COMMAND,
  type ElementNode,
  HISTORY_MERGE_TAG,
  INDENT_CONTENT_COMMAND,
  INSERT_LINE_BREAK_COMMAND,
  INSERT_PARAGRAPH_COMMAND,
  isDOMNode,
  KEY_ARROW_DOWN_COMMAND,
  KEY_ARROW_LEFT_COMMAND,
  KEY_ARROW_RIGHT_COMMAND,
  KEY_ARROW_UP_COMMAND,
  KEY_BACKSPACE_COMMAND,
  KEY_DOWN_COMMAND,
  KEY_ENTER_COMMAND,
  KEY_TAB_COMMAND,
  type LexicalEditor,
  type LexicalNode,
  type NodeKey,
  OUTDENT_CONTENT_COMMAND,
  ParagraphNode,
  type RangeSelection,
  RootNode,
  SELECTION_CHANGE_COMMAND,
  SKIP_DOM_SELECTION_TAG,
  TextNode,
} from "lexical";
import { composing } from "x-govuk-ui/internal";
import {
  $createNodeSelectionWith,
  $isBlankNode,
  $isCursorOnLastLine,
  $isListItemEmpty,
  $normalizeBlockContainerSelection,
  $replaceInLink,
  $singleSelectedNode,
  $trimTrailingBlankNodes,
} from "./editor-commands";
import type { EditorLabels } from "./editor-controls";
import { isAutolinkableUrl } from "./editor-html";
import { $isProvisionalParagraphNode, ProvisionalParagraphNode } from "./editor-nodes";

// How the editor behaves as users write, after Lexxy's extensions. Each is registered on the
// Lexical editor, and each returns its own function to unregister it.

/**
 * Ctrl or Cmd with Enter is left to the page, such as to send a form. One line takes no Enter.
 *
 * An Enter can also come without its key. An input method that ends its word with a new line sends
 * Lexical's Enter command with no event. Android's keyboards send a beforeinput alone, which Lexical
 * reads as a paragraph or a line break, past its Enter command. Without `multiLine`, those two
 * commands are refused, which also refuses Control O on a Mac. An empty document still takes the
 * paragraph Lexical gives it, as after deleting a table that filled it.
 */
export function registerEnter(editor: LexicalEditor, multiLine: boolean) {
  const enter = editor.registerCommand(
    KEY_ENTER_COMMAND,
    (event) => {
      if (multiLine && !(event?.ctrlKey || event?.metaKey)) {
        return false;
      }
      event?.preventDefault();
      return true;
    },
    COMMAND_PRIORITY_NORMAL,
  );
  if (multiLine) {
    return enter;
  }
  const $refuse = () => !$getRoot().isEmpty();
  return mergeRegister(
    enter,
    editor.registerCommand(INSERT_PARAGRAPH_COMMAND, $refuse, COMMAND_PRIORITY_CRITICAL),
    editor.registerCommand(INSERT_LINE_BREAK_COMMAND, $refuse, COMMAND_PRIORITY_CRITICAL),
  );
}

// Moving around decorators, such as attachments and dividers, which the caret cannot go into.

function $collapsedAnchor() {
  const selection = $getSelection();
  if (!$isRangeSelection(selection) || !selection.isCollapsed()) {
    return null;
  }
  return { node: selection.anchor.getNode(), offset: selection.anchor.offset };
}

function $nextSiblingUp(node: LexicalNode | null) {
  let current = node;
  while (current && current.getNextSibling() === null) {
    current = current.getParent();
  }
  return current?.getNextSibling() ?? null;
}

function $previousSiblingUp(node: LexicalNode | null) {
  let current = node;
  while (current && current.getPreviousSibling() === null) {
    current = current.getParent();
  }
  return current?.getPreviousSibling() ?? null;
}

/** The node just after the caret, if the caret is at the end of what it is in. */
function $nodeAfterCaret() {
  const at = $collapsedAnchor();
  if (!at) {
    return null;
  }
  const { node, offset } = at;
  if ($isTextNode(node)) {
    if (offset !== node.getTextContentSize()) {
      return null;
    }
    const next = node.getNextSibling();
    if ($isDecoratorNode(next)) {
      return next;
    }
    if (next) {
      return null;
    }
    return node.getParent()?.getNextSibling() ?? null;
  }
  if ($isElementNode(node)) {
    return offset < node.getChildrenSize() ? node.getChildAtIndex(offset) : $nextSiblingUp(node);
  }
  return $nextSiblingUp(node);
}

/** The node just before the caret, if the caret is at the start of what it is in. */
function $nodeBeforeCaret() {
  const at = $collapsedAnchor();
  if (!at) {
    return null;
  }
  const { node, offset } = at;
  if ($isTextNode(node)) {
    if (offset !== 0) {
      return null;
    }
    const previous = node.getPreviousSibling();
    if ($isDecoratorNode(previous)) {
      return previous;
    }
    if (previous) {
      return null;
    }
    return node.getParent()?.getPreviousSibling() ?? null;
  }
  if ($isElementNode(node)) {
    return offset > 0 ? node.getChildAtIndex(offset - 1) : $previousSiblingUp(node);
  }
  return $previousSiblingUp(node);
}

/** The edge of the selection's DOM range, for telling which line of a block the caret is on. */
function caretRect(editor: LexicalEditor) {
  const selection = editor.getRootElement()?.ownerDocument.getSelection();
  if (!selection?.rangeCount) {
    return null;
  }
  const rect = selection.getRangeAt(0).getBoundingClientRect();
  return rect.width === 0 && rect.height === 0 ? null : rect;
}

/** Whether the caret is on the first or last line of the block it is in, as it is drawn. */
function $onEdgeLine(editor: LexicalEditor, node: LexicalNode, edge: "first" | "last") {
  const top = node.getTopLevelElement();
  const element = top && editor.getElementByKey(top.getKey());
  if (!element) {
    return false;
  }
  const caret = caretRect(editor);
  if (!caret) {
    return false;
  }
  const walker = element.ownerDocument.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let text: Text | null = null;
  if (edge === "first") {
    text = walker.nextNode() as Text | null;
  } else {
    while (walker.nextNode()) {
      text = walker.currentNode as Text;
    }
  }
  if (!text?.length) {
    return false;
  }
  const range = element.ownerDocument.createRange();
  range.setStart(text, edge === "first" ? 0 : text.length - 1);
  range.setEnd(text, edge === "first" ? 1 : text.length);
  const rect = range.getBoundingClientRect();
  return Math.abs(caret.top - rect.top) < (rect.height > 0 ? rect.height / 2 : 5);
}

function $topLevelBeforeCaret(editor: LexicalEditor) {
  const at = $collapsedAnchor();
  if (!at) {
    return null;
  }
  const { node, offset } = at;
  if ($isTextNode(node)) {
    if (offset === 0) {
      return $nodeBeforeCaret();
    }
    return $onEdgeLine(editor, node, "first")
      ? (node.getTopLevelElement()?.getPreviousSibling() ?? null)
      : null;
  }
  return $nodeBeforeCaret();
}

function $topLevelAfterCaret(editor: LexicalEditor) {
  const at = $collapsedAnchor();
  if (!at) {
    return null;
  }
  const { node, offset } = at;
  if ($isTextNode(node)) {
    if (offset === node.getTextContentSize()) {
      return $nodeAfterCaret();
    }
    return $onEdgeLine(editor, node, "last")
      ? (node.getTopLevelElement()?.getNextSibling() ?? null)
      : null;
  }
  return $nodeAfterCaret();
}

/**
 * Selects a whole decorator, as a node selection. A move that changes only the selection takes no
 * step in the history, but a move that deletes as it goes does.
 */
function $selectDecorator(node: LexicalNode | null, move = true) {
  if (!$isDecoratorNode(node)) {
    return false;
  }
  if (move) {
    $addUpdateTag(HISTORY_MERGE_TAG);
  }
  $setSelection($createNodeSelectionWith(node));
  return true;
}

/**
 * With the caret beside a decorator, the arrow keys select it, and from a selected decorator they
 * move on. Backspace and Delete select a decorator before they remove it, so nothing is removed by
 * surprise.
 */
export function registerDecoratorSelection(editor: LexicalEditor) {
  // Whether focus is on something other than the document and the page's body, such as the toolbar.
  const elsewhere = () => {
    const root = editor.getRootElement();
    const active = root?.ownerDocument.activeElement;
    return Boolean(root && active && active !== root.ownerDocument.body && !root.contains(active));
  };
  // Whether an update has changed the document without drawing its selection, since the document
  // last had focus.
  let undrawn = false;
  // An arrow key, without Shift, moves on from a wholly selected node, or selects the decorator
  // beside the caret. With Shift, it extends the selection, which is left to Lexical.
  const arrow =
    (moveFrom: (node: LexicalNode) => void, beside: () => LexicalNode | null) =>
    (event: KeyboardEvent | null): boolean => {
      if (!event || event.shiftKey) {
        return false;
      }
      const node = $singleSelectedNode();
      let handled: boolean;
      if (node) {
        moveFrom(node);
        handled = true;
      } else {
        handled = $selectDecorator(beside());
      }
      if (handled) {
        event.preventDefault();
      }
      return handled;
    };
  return mergeRegister(
    editor.registerCommand(
      KEY_ARROW_LEFT_COMMAND,
      arrow((node) => node.selectPrevious(), $nodeBeforeCaret),
      COMMAND_PRIORITY_LOW,
    ),
    editor.registerCommand(
      KEY_ARROW_RIGHT_COMMAND,
      arrow((node) => node.selectNext(0, 0), $nodeAfterCaret),
      COMMAND_PRIORITY_LOW,
    ),
    editor.registerCommand(
      KEY_ARROW_UP_COMMAND,
      arrow(
        (node) => (node.getTopLevelElement() ?? node).selectPrevious(),
        () => $topLevelBeforeCaret(editor),
      ),
      COMMAND_PRIORITY_LOW,
    ),
    editor.registerCommand(
      KEY_ARROW_DOWN_COMMAND,
      arrow(
        (node) => (node.getTopLevelElement() ?? node).selectNext(0, 0),
        () => $topLevelAfterCaret(editor),
      ),
      COMMAND_PRIORITY_LOW,
    ),
    editor.registerCommand(
      DELETE_CHARACTER_COMMAND,
      (backwards) => {
        if (backwards && $removeEmptyListItem()) {
          return true;
        }
        const node = backwards ? $nodeBeforeCaret() : $nodeAfterCaret();
        if (!$isDecoratorNode(node)) {
          return false;
        }
        if ($collapseListItemToParagraph(node)) {
          return true;
        }
        const anchor = $getSelection()?.getNodes()[0];
        if ($isElementNode(anchor) && anchor.isEmpty() && !$isRootOrShadowRoot(anchor)) {
          anchor.remove();
        }
        return $selectDecorator(node, false);
      },
      COMMAND_PRIORITY_LOW,
    ),
    // Lexical's list plugin takes Backspace at the start of an item before it becomes
    // DELETE_CHARACTER_COMMAND, and makes the item a paragraph between two lists. Backspace in a
    // list is therefore handled here first, as Lexxy handles it. An empty item among others is
    // removed. An item after another joins the end of the item before, as a paragraph joins the
    // paragraph before it. The join uses DELETE_CHARACTER_COMMAND, which Lexical's rich text turns
    // Backspace into, so the editor's other rules for Backspace still apply. The first item, and
    // any item in a nested list, are left to Lexical. Lexical makes the first item a paragraph,
    // and lifts a nested item out of its list.
    editor.registerCommand(
      KEY_BACKSPACE_COMMAND,
      (event) => {
        const selection = $getSelection();
        if (!$isRangeSelection(selection)) {
          return false;
        }
        const item = $getNearestNodeOfType(selection.anchor.getNode(), ListItemNode);
        if (!item || item.getIndent() > 0) {
          return false;
        }
        if ($removeEmptyListItem()) {
          event.preventDefault();
          return true;
        }
        if (!item.getPreviousSibling() || !$isCaretAtStartOf(item)) {
          return false;
        }
        event.preventDefault();
        return editor.dispatchCommand(DELETE_CHARACTER_COMMAND, true);
      },
      COMMAND_PRIORITY_LOW,
    ),
    // Typing while a node is wholly selected, such as an attachment or a divider, types after it.
    // Lexical ignores the keys, and the browser has no caret in text to type at. The letters would
    // be lost, or would go in at the document's start where something has put the browser's caret
    // in the text without a press. A character is therefore put in after the node here. Firefox
    // would lose a character typed at a caret moved as its key went down. A dead key or an input
    // method types for itself, at the caret moved after the node.
    editor.registerCommand(
      KEY_DOWN_COMMAND,
      (event) => {
        if (!typesText(event)) {
          return false;
        }
        // AltGr, which Windows reports as Ctrl and Alt, types characters such as @ and €. Alt on a
        // Mac also types, but elsewhere it is a shortcut, such as a menu's.
        const altGraph = event.getModifierState("AltGraph");
        if (
          event.metaKey ||
          (event.ctrlKey && !altGraph) ||
          (event.altKey && !altGraph && !IS_APPLE)
        ) {
          return false;
        }
        const node = $singleSelectedNode();
        if (!node) {
          return false;
        }
        $caretAfter(node);
        if ([...event.key].length !== 1) {
          return false;
        }
        event.preventDefault();
        // In an update of its own, once the caret's move is done, so it is one step in the history
        // with the letters typed after it, as typing in a new line is.
        const text = event.key;
        $onUpdate(() =>
          editor.update(() => {
            const selection = $getSelection();
            if ($isRangeSelection(selection)) {
              selection.insertText(text);
            }
          }),
        );
        return true;
      },
      COMMAND_PRIORITY_LOW,
    ),
    // A press on text after an attachment was selected puts the caret where the press was. Lexical
    // would leave no selection. A selection of table cells is left alone: the press that ends a drag
    // across cells comes as a click, and the cells must stay selected.
    editor.registerCommand(
      CLICK_COMMAND,
      () => {
        const selection = $getSelection();
        if ($isRangeSelection(selection) || $isTableSelection(selection)) {
          return false;
        }
        const root = editor.getRootElement();
        const dom = root?.ownerDocument.getSelection() ?? null;
        const anchor = dom?.anchorNode;
        if (!root || !dom || !anchor || !root.contains(anchor)) {
          return false;
        }
        const element = anchor instanceof Element ? anchor : anchor.parentElement;
        if (element?.closest('[contenteditable="false"]')) {
          return false;
        }
        const range = $createRangeSelectionFromDom(dom, editor);
        if (!range) {
          return false;
        }
        // The browser's selection is already where the press was, so it is not set again. Setting
        // it again would swallow the next key that moves it.
        $addUpdateTag(SKIP_DOM_SELECTION_TAG);
        $setSelection(range);
        return false;
      },
      COMMAND_PRIORITY_LOW,
    ),
    // After Tab has taken focus to the toolbar, or to another field, a selection change would pull
    // focus back if it were drawn. It is drawn only when the editor is being given focus.
    //
    // A command run while focus is elsewhere, such as from a menu, can replace the text that holds
    // the page's selection. The browser then moves the page's selection, often to the line's start,
    // and Lexical would take the move for the user's. Until the document has focus again, such a
    // move is undone. A move that comes before any such command is kept, because the browser can
    // report the user's own selection after focus has left.
    editor.registerCommand(
      SELECTION_CHANGE_COMMAND,
      () => {
        // Lexical tags the update that gives the editor focus "focus", but does not export the tag.
        if ($hasUpdateTag("focus") || !elsewhere()) {
          return false;
        }
        $addUpdateTag(SKIP_DOM_SELECTION_TAG);
        const previous = $getPreviousSelection();
        // Lexical reads the event the same way, as the update has no event of its own.
        const event = editor.getRootElement()?.ownerDocument.defaultView?.event;
        if (undrawn && previous && event?.type === "selectionchange") {
          $setSelection(previous.clone());
        }
        return false;
      },
      COMMAND_PRIORITY_CRITICAL,
    ),
    editor.registerUpdateListener(({ tags, dirtyElements, dirtyLeaves }) => {
      if (tags.has(SKIP_DOM_SELECTION_TAG) && dirtyElements.size + dirtyLeaves.size > 0) {
        undrawn ||= elsewhere();
      }
    }),
    // Tab back to the document, such as from the toolbar after a control run by a key, finds the
    // page's selection where the browser moved it. The next key would act there, and over a
    // selection it would delete words that users never selected. The editor's own selection is
    // drawn instead. Focus that comes any other way keeps the page's selection, which a press or a
    // script has just set.
    editor.registerRootListener((root) => {
      if (!root) {
        return;
      }
      const page = root.ownerDocument;
      let tabbed = false;
      const key = (event: KeyboardEvent) => {
        tabbed = event.key === "Tab";
      };
      const press = () => {
        tabbed = false;
      };
      const focus = () => {
        if (undrawn && tabbed) {
          editor.update(
            () => {
              const selection = $getSelection();
              if (selection) {
                $setSelection(selection.clone());
              }
            },
            { discrete: true },
          );
        }
        undrawn = false;
        tabbed = false;
      };
      page.addEventListener("keydown", key, true);
      page.addEventListener("pointerdown", press, true);
      root.addEventListener("focus", focus);
      return () => {
        page.removeEventListener("keydown", key, true);
        page.removeEventListener("pointerdown", press, true);
        root.removeEventListener("focus", focus);
      };
    }),
    // Chrome sends the caret out of the editor when Up is pressed on Lexical's own caret beside a
    // decorator at the top. It goes to whatever is above. Down at the bottom sends it below.
    editor.registerRootListener((root) => {
      if (!root) {
        return;
      }
      const keydown = (event: KeyboardEvent) => {
        if (event.key !== "ArrowUp" && event.key !== "ArrowDown") {
          return;
        }
        const caret = root.querySelector("[data-lexical-cursor]");
        if (!caret) {
          return;
        }
        const step = (element: Element | null) =>
          event.key === "ArrowUp" ? element?.previousElementSibling : element?.nextElementSibling;
        let sibling = step(caret);
        while (sibling?.hasAttribute("data-lexical-cursor")) {
          sibling = step(sibling);
        }
        if (!sibling) {
          event.preventDefault();
        }
      };
      root.addEventListener("keydown", keydown, true);
      return () => root.removeEventListener("keydown", keydown, true);
    }),
  );
}

/**
 * Lexical removes the browser's selection while a node is wholly selected, so a screen reader reads
 * whatever is beside it. The selection is put on a hidden label inside the node instead, which says
 * what the node is. It uses the node's own `label`, as an attachment, an embed and a mention have,
 * so a node of yours with a `label` is named too. An attachment with nothing said of it is named
 * as an attachment.
 * @internal
 */
export function registerSelectionLabel(editor: LexicalEditor, labels: () => EditorLabels) {
  const label = document.createElement("span");
  label.className = "x-govuk-ui-editor-fake-selection";
  // The node the selection was last put on. The selection is put there once, as the node is
  // selected, and never pulled back from where the user has since moved it.
  let parked: string | null = null;
  return mergeRegister(
    editor.registerUpdateListener(({ editorState }) => {
      const target = editorState.read(
        () => {
          const node = $singleSelectedNode();
          if (!node || !("label" in node) || typeof node.label !== "string") {
            return null;
          }
          return { key: node.getKey(), label: node.label };
        },
        { editor },
      );
      const container = target && editor.getElementByKey(target.key);
      if (!target || !container) {
        label.remove();
        parked = null;
        return;
      }
      const text = target.label || labels().attachment;
      if (label.textContent !== text) {
        label.textContent = text;
      }
      if (label.parentNode !== container) {
        container.append(label);
      }
      const root = editor.getRootElement();
      if (parked === target.key || !root || root.ownerDocument.activeElement !== root) {
        return;
      }
      const node = label.firstChild;
      if (!node) {
        return;
      }
      parked = target.key;
      const range = root.ownerDocument.createRange();
      range.setStart(node, 0);
      range.setEnd(node, text.length);
      const selection = root.ownerDocument.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    }),
    () => label.remove(),
  );
}

/**
 * Whether a key types. It does for a character, a dead key that starts one, or a key an input
 * method takes, as a phone's keyboard sends every key.
 */
function typesText(event: KeyboardEvent) {
  return [...event.key].length === 1 || event.key === "Dead" || composing(event);
}

/** Whether a node contains a line of text, as a paragraph, heading or list item does. @internal */
export function $holdsText(node: LexicalNode | null) {
  return (
    $isParagraphNode(node) || $isHeadingNode(node) || $isQuoteNode(node) || $isListItemNode(node)
  );
}

/**
 * Puts the caret after a wholly selected node, where typing continues. After a node in a line, such
 * as a mention, that is the same line. After a block, such as an attachment, a divider or an
 * image's gallery, it is the empty line already there, or a new one. The letters then start a line
 * of their own, instead of joining the next. @internal
 */
export function $caretAfter(node: LexicalNode) {
  const parent = node.getParent();
  if (node.isInline() && $holdsText(parent)) {
    node.selectNext(0, 0);
    return;
  }
  const block = node.isInline() && parent ? parent : node;
  const next = block.getNextSibling();
  if ($isParagraphNode(next) && next.isEmpty()) {
    next.selectStart();
    return;
  }
  // A line of its own would not belong inside a list item, for example, so the caret moves on.
  if (!$isRootOrShadowRoot(block.getParent())) {
    block.selectNext(0, 0);
    return;
  }
  const line = $createParagraphNode();
  block.insertAfter(line);
  line.select();
}

/**
 * Backspace in an empty list item with items after it removes it, and the caret goes to the end
 * of the item before, instead of the item becoming a paragraph above the list. At the top of a
 * list, it becomes a paragraph above the list, as users expect. Inside a quotation, it is removed.
 */
function $removeEmptyListItem() {
  const selection = $getSelection();
  if (!$isRangeSelection(selection) || !selection.isCollapsed()) {
    return false;
  }
  const item = $getNearestNodeOfType(selection.anchor.getNode(), ListItemNode);
  if (!item || !$isListItemEmpty(item)) {
    return false;
  }
  const next = item.getNextSibling();
  const list = $getNearestNodeOfType(item, ListNode);
  if (!next || !list) {
    return false;
  }
  const previous = item.getPreviousSibling();
  if (previous) {
    previous.selectEnd();
  } else if ($isQuoteNode(list.getParent())) {
    next.selectStart();
  } else {
    const paragraph = $createParagraphNode();
    list.insertBefore(paragraph);
    paragraph.selectStart();
  }
  item.remove();
  return true;
}

/**
 * Whether the caret is before everything in the block it is in. Lexical's list plugin asks the same
 * of a list item before it takes Backspace.
 */
function $isCaretAtStartOf(block: ElementNode) {
  const at = $collapsedAnchor();
  if (at?.offset !== 0) {
    return false;
  }
  let node = at.node;
  while (!node.is(block)) {
    if (node.getPreviousSibling()) {
      return false;
    }
    node = node.getParentOrThrow();
  }
  return true;
}

/**
 * Backspace at the start of a list that follows an attachment makes the item a paragraph. It does
 * not select the attachment. A list after an attachment can then be undone.
 */
function $collapseListItemToParagraph(decorator: LexicalNode) {
  const anchor = $getSelection()?.getNodes()[0];
  const item = anchor && $getNearestNodeOfType(anchor, ListItemNode);
  if (!item || item.isParentOf(decorator)) {
    return false;
  }
  const list = $getNearestNodeOfType(item, ListNode);
  if (!list) {
    return false;
  }
  const paragraph = $createParagraphNode().append(...item.getChildren());
  list.insertBefore(paragraph);
  if (list.getChildrenSize() === 1) {
    list.remove();
  } else {
    item.remove();
  }
  paragraph.selectStart();
  return true;
}

/**
 * The keys that format as users type. Right at the end of inline code leaves the code. Tab indents
 * a list item, and Shift Tab lifts a nested one. Enter in a quotation of paragraphs finds a
 * paragraph to go in.
 */
export function registerKeys(editor: LexicalEditor) {
  return mergeRegister(
    editor.registerCommand(
      KEY_ARROW_RIGHT_COMMAND,
      (event) => {
        const selection = $getSelection();
        if (!$isRangeSelection(selection) || !selection.isCollapsed()) {
          return false;
        }
        if (!selection.hasFormat("code")) {
          return false;
        }
        const anchor = selection.anchor.getNode();
        if ($getNearestNodeOfType(anchor, CodeNode)) {
          return false;
        }
        if (!$isTextNode(anchor) || selection.anchor.offset !== anchor.getTextContentSize()) {
          return false;
        }
        if (anchor.getNextSibling() !== null) {
          return false;
        }
        event?.preventDefault();
        selection.toggleFormat("code");
        return true;
      },
      COMMAND_PRIORITY_NORMAL,
    ),
    editor.registerCommand(
      KEY_TAB_COMMAND,
      (event) => {
        const selection = $getSelection();
        if (!$isRangeSelection(selection)) {
          return false;
        }
        const anchor = selection.anchor.getNode();
        if (!$getNearestNodeOfType(anchor, ListItemNode)) {
          return false;
        }
        const list = $getNearestNodeOfType(anchor, ListNode);
        const nested = list?.getParent() && $isListItemNode(list.getParent());
        if (event.shiftKey && !nested) {
          return false;
        }
        event.preventDefault();
        return editor.dispatchCommand(
          event.shiftKey ? OUTDENT_CONTENT_COMMAND : INDENT_CONTENT_COMMAND,
          undefined,
        );
      },
      COMMAND_PRIORITY_NORMAL,
    ),
    editor.registerCommand(
      INSERT_LINE_BREAK_COMMAND,
      () => {
        $normalizeBlockContainerSelection();
        return false;
      },
      COMMAND_PRIORITY_HIGH,
    ),
    editor.registerCommand(
      INSERT_PARAGRAPH_COMMAND,
      () => {
        $normalizeBlockContainerSelection();
        return false;
      },
      COMMAND_PRIORITY_HIGH,
    ),
    // Lexical keeps the code format on the caret after the last code character is deleted, so what
    // is typed next would be code. The format is removed once no code text remains.
    editor.registerUpdateListener(({ editorState, tags }) => {
      if (tags.has(HISTORY_MERGE_TAG) || tags.has(SKIP_DOM_SELECTION_TAG)) {
        return;
      }
      const stale = editorState.read(() => {
        const selection = $getSelection();
        if (
          !$isRangeSelection(selection) ||
          !selection.isCollapsed() ||
          !selection.hasFormat("code")
        ) {
          return false;
        }
        const anchor = selection.anchor.getNode();
        return (
          !$getNearestNodeOfType(anchor, CodeNode) &&
          !($isTextNode(anchor) && anchor.hasFormat("code"))
        );
      });
      if (!stale) {
        return;
      }
      setTimeout(() =>
        editor.update(() => {
          const selection = $getSelection();
          if ($isRangeSelection(selection) && selection.hasFormat("code")) {
            const anchor = selection.anchor.getNode();
            if (!($isTextNode(anchor) && anchor.hasFormat("code"))) {
              selection.toggleFormat("code");
            }
          }
        }),
      );
    }),
  );
}

/**
 * Leaving a quotation, a code block and formatted text as users expect. Enter on a blank line in a
 * quotation leaves it, splitting it if lines follow, and Enter at its start puts a paragraph before
 * it. Enter at the start of formatted text puts a plain paragraph before it. Down on a code block's
 * last line, with nothing after it, adds a paragraph to go to.
 */
export function registerEscapes(editor: LexicalEditor) {
  return mergeRegister(
    editor.registerCommand(
      INSERT_PARAGRAPH_COMMAND,
      () => $escapeBeforeQuote() || $escapeBlankQuoteLine() || $escapeBeforeFormattedText(),
      COMMAND_PRIORITY_HIGH,
    ),
    editor.registerCommand(
      KEY_ARROW_DOWN_COMMAND,
      (event) => {
        const selection = $getSelection();
        if (!$isRangeSelection(selection) || !selection.isCollapsed()) {
          return false;
        }
        const code = $getNearestNodeOfType(selection.anchor.getNode(), CodeNode);
        if (!code || code.getNextSibling() || !$isCursorOnLastLine(selection)) {
          return false;
        }
        event?.preventDefault();
        const paragraph = $createParagraphNode();
        code.insertAfter(paragraph);
        paragraph.selectEnd();
        return true;
      },
      COMMAND_PRIORITY_NORMAL,
    ),
    editor.registerNodeTransform(QuoteNode, (quote) => {
      if (!quote.isEmpty()) {
        return;
      }
      const paragraph = $createParagraphNode();
      quote.append(paragraph);
      const selection = $getSelection();
      if ($isRangeSelection(selection) && quote.isParentOf(selection.anchor.getNode())) {
        paragraph.select();
      }
    }),
  );
}

function $escapeBeforeQuote() {
  const selection = $getSelection();
  if (!$isRangeSelection(selection) || !selection.isCollapsed() || selection.anchor.offset !== 0) {
    return false;
  }
  const paragraph = $getNearestNodeOfType(selection.anchor.getNode(), ParagraphNode);
  if (!paragraph || $isBlankNode(paragraph) || paragraph.getPreviousSibling()) {
    return false;
  }
  const quote = paragraph.getParent();
  if (!$isQuoteNode(quote)) {
    return false;
  }
  quote.insertBefore($createParagraphNode());
  return true;
}

function $escapeBlankQuoteLine() {
  const selection = $getSelection();
  if (!$isRangeSelection(selection)) {
    return false;
  }
  const paragraph = $getNearestNodeOfType(selection.anchor.getNode(), ParagraphNode);
  if (!paragraph || !$isBlankNode(paragraph)) {
    return false;
  }
  const quote = paragraph.getParent();
  if (!$isQuoteNode(quote)) {
    return false;
  }
  const following = paragraph.getNextSiblings().filter((sibling) => !$isBlankNode(sibling));
  if (following.length > 0) {
    const parts = $splitNode(quote, paragraph.getIndexWithinParent());
    parts[0]?.insertAfter(paragraph);
    for (const part of parts) {
      if (part) {
        $trimTrailingBlankNodes(part);
      }
    }
    paragraph.selectEnd();
  } else {
    quote.insertAfter(paragraph);
    paragraph.selectStart();
  }
  return true;
}

/**
 * Enter at the start of a paragraph moves its text to a new paragraph below. Lexical leaves the
 * paragraph itself above, empty. The paragraph keeps the text format and style that Lexical
 * recorded from its text, so typing in it would come out bold or coloured, for example. A
 * new paragraph is put above instead, with the block's alignment and direction but no text format
 * or style. The caret stays before the formatted text, so typing there keeps its format. The indent
 * is not copied, because `registerFlushBlocks` keeps every paragraph's indent at 0.
 */
function $escapeBeforeFormattedText() {
  const selection = $getSelection();
  if (!$isRangeSelection(selection) || !selection.isCollapsed() || selection.anchor.offset !== 0) {
    return false;
  }
  const anchor = selection.anchor.getNode();
  const paragraph = $getNearestNodeOfType(anchor, ParagraphNode);
  if (
    !paragraph ||
    $isBlankNode(paragraph) ||
    (!anchor.is(paragraph) && !anchor.is(paragraph.getFirstDescendant())) ||
    (paragraph.getTextFormat() === 0 && paragraph.getTextStyle() === "")
  ) {
    return false;
  }
  paragraph.insertBefore(
    $createParagraphNode()
      .setFormat(paragraph.getFormatType())
      .setDirection(paragraph.getDirection()),
  );
  return true;
}

/**
 * Keeps paragraphs, headings and quotations flush with the text. The editor indents only list
 * items, and the value writes no other indent. Lexical gives a paragraph an indent when it replaces
 * an item of a nested list, and pasted HTML can give one, which the editor would draw but not keep.
 */
export function registerFlushBlocks(editor: LexicalEditor) {
  const flush = (node: ElementNode) => {
    if (node.getIndent() !== 0) {
      node.setIndent(0);
    }
  };
  return mergeRegister(
    editor.registerNodeTransform(ParagraphNode, flush),
    editor.registerNodeTransform(HeadingNode, flush),
    editor.registerNodeTransform(QuoteNode, flush),
  );
}

/** Puts in and takes out the provisional paragraphs the caret needs between blocks. */
export function registerProvisionalParagraphs(editor: LexicalEditor) {
  const $all = () => $getRoot().getChildren().filter($isProvisionalParagraphNode);
  return mergeRegister(
    editor.registerNodeTransform(RootNode, (root) => {
      const selection = $getSelection();
      const anchor = $isRangeSelection(selection) ? selection.anchor : null;
      const beforeCaret =
        anchor && $isRootOrShadowRoot(anchor.getNode())
          ? root.getChildAtIndex(anchor.offset - 1)
          : null;
      if (ProvisionalParagraphNode.neededBetween(null, root.getFirstChild())) {
        root.getFirstChild()?.insertBefore(new ProvisionalParagraphNode());
      }
      for (const node of root.getChildren()) {
        if (!ProvisionalParagraphNode.neededBetween(node, node.getNextSibling())) {
          continue;
        }
        node.insertAfter(new ProvisionalParagraphNode());
        if (beforeCaret && node.is(beforeCaret)) {
          node.selectNext();
        }
      }
      for (const paragraph of $all()) {
        paragraph.removeUnlessRequired();
      }
    }),
    // Whether one shows depends on the selection. The selection changes without the document
    // changing, so this is drawn only on the page. Marking the paragraphs as changed would merge
    // each edit's step in the history into the step before. Lexical reports a new selection in the
    // update that made it.
    editor.registerUpdateListener(({ editorState }) =>
      editorState.read(
        () => {
          const selection = $getSelection();
          for (const paragraph of $all()) {
            editor
              .getElementByKey(paragraph.getKey())
              ?.toggleAttribute("data-hidden", !paragraph.isSelected(selection));
          }
        },
        { editor },
      ),
    ),
  );
}

/**
 * A line separator in text, such as the one macOS text replacement types, becomes a line break. A
 * separator inside text would survive nowhere else.
 */
export function registerLineSeparators(editor: LexicalEditor) {
  const separators = /\r\n|[\n\r\u2028\u2029]/u;
  return editor.registerNodeTransform(TextNode, (node) => {
    if ($isCodeHighlightNode(node) || $getNearestNodeOfType(node, CodeNode)) {
      return;
    }
    const match = node.getTextContent().match(separators);
    if (!match || match.index === undefined) {
      return;
    }
    const parts =
      match.index === 0
        ? node.splitText(match[0].length)
        : node.splitText(match.index, match.index + match[0].length);
    const separator = match.index === 0 ? parts[0] : parts[1];
    separator?.replace($createLineBreakNode());
  });
}

/**
 * Cmd or Ctrl with a press opens a link in the document in a new tab, as does the middle button.
 * While the key is held, the box is marked, so its stylesheet can show that links can be opened.
 */
export function registerLinkOpener(editor: LexicalEditor, box: () => HTMLElement | null) {
  const modified = (event: MouseEvent | KeyboardEvent) =>
    IS_APPLE ? event.metaKey : event.ctrlKey;
  const $open = (target: EventTarget | null) => {
    if (!isDOMNode(target)) {
      return false;
    }
    const node = $getNearestNodeFromDOMNode(target);
    const link = node && $findMatchingParent(node, $isLinkNode);
    if (!link) {
      return false;
    }
    window.open(link.sanitizeUrl(link.getURL()), "_blank", "noopener,noreferrer");
    return true;
  };
  const mark = (event: KeyboardEvent | MouseEvent) =>
    box()?.toggleAttribute("data-links-openable", modified(event));
  window.addEventListener("keydown", mark);
  window.addEventListener("keyup", mark);
  return mergeRegister(
    editor.registerCommand(
      CLICK_COMMAND,
      (event) => modified(event) && $open(event.target),
      COMMAND_PRIORITY_NORMAL,
    ),
    editor.registerRootListener((root) => {
      if (!root) {
        return;
      }
      const auxclick = (event: MouseEvent) => {
        if (event.button === 1) {
          editor.read(() => $open(event.target));
        }
      };
      root.addEventListener("auxclick", auxclick);
      return () => root.removeEventListener("auxclick", auxclick);
    }),
    () => {
      window.removeEventListener("keydown", mark);
      window.removeEventListener("keyup", mark);
    },
  );
}

/**
 * A link takes in the link after it when both go to the same address, so words linked beside a link
 * to its own address make one link with it. The value keeps a link's address and title, and no
 * other attribute. Lexical's own merge also compares `rel`. The Link control sets `rel`, and the
 * value drops it, so Lexical's merge would keep a link read from the value apart from words linked
 * beside it.
 *
 * The merge keeps the selection where it was, as Lexical's own merge does. Deleting the words
 * between two links leaves the caret between them, as an offset in their paragraph. Once the next
 * link goes, the same offset would put the caret after the joined link.
 */
/**
 * The links that have taken in a link after them, by editor, until the update ends. A join is no
 * change to a link's words, so `registerLinkAddresses` leaves the address of such a link alone.
 */
const joinedLinks = new WeakMap<LexicalEditor, Set<NodeKey>>();

export function registerLinkMerging(editor: LexicalEditor) {
  return editor.registerNodeTransform(LinkNode, (link) => {
    const next = link.getNextSibling();
    if (
      !$isLinkNode(next) ||
      $isAutoLinkNode(next) ||
      next.getURL() !== link.getURL() ||
      next.getTitle() !== link.getTitle()
    ) {
      return;
    }
    const selection = $getSelection();
    const points = $isRangeSelection(selection) ? [selection.anchor, selection.focus] : [];
    // A point between the links goes to the start of the next link's words, where the two links'
    // words meet. Each point is held as a caret, which names the node beside it, and as that caret
    // turned round, which names the node on its other side. A caret can name the next link itself,
    // such as before a mention that starts it. When that link goes, the other caret still finds
    // the point.
    const meeting = $normalizeCaret($getChildCaret(next, "next"));
    const held = points.map((point) => {
      const caret = $caretFromPoint(point, "next");
      const kept = $isSiblingCaret(caret) && caret.origin.is(link) ? meeting : caret;
      return [kept, kept.getFlipped()];
    });
    link.append(...next.getChildren());
    next.remove();
    const joined = joinedLinks.get(editor) ?? new Set();
    joinedLinks.set(editor, joined);
    joined.add(link.getKey());
    $onUpdate(() => joined.clear());
    for (const [index, point] of points.entries()) {
      const caret = held[index]?.find((each) => each.origin.isAttached());
      if (caret) {
        $setPointFromCaret(point, $normalizeCaret(caret));
      }
    }
  });
}

/**
 * Makes each checklist a bulleted list in an editor without `checkLists`. Each item keeps its box as
 * text, as in `[x] Done`, as Markdown's `- [x] Done` reads, typed or as the value. Lexical reads a
 * checklist from HTML, or from another editor's copy, whatever the editor takes, and the editor
 * would have nothing to tick it with.
 */
export function registerPlainChecklists(editor: LexicalEditor) {
  return editor.registerNodeTransform(ListNode, (list) => {
    if (list.getListType() !== "check") {
      return;
    }
    for (const item of list.getChildren()) {
      if (!$isListItemNode(item)) {
        continue;
      }
      // An item that holds only a nested list is drawn as part of the item before it, with no box.
      const first = item.getFirstChild();
      if (!$isListNode(first)) {
        const box = $createTextNode(item.getChecked() ? "[x] " : "[ ] ");
        if (first) {
          first.insertBefore(box);
        } else {
          item.append(box);
        }
      }
      item.setChecked(undefined);
    }
    list.setListType("bullet");
  });
}

/**
 * Keeps a link whose words are its address going to the address its words show. As its words
 * change, such as when words are typed over part of them, its address changes with them, as
 * Lexical's auto-links do. Words that no longer read as an address leave the link at the address it
 * had, where Lexical would unlink them. Such words show no address, so they mislead no one, and
 * users keep the link they made.
 *
 * Only a link whose words were its address before the change follows them. A link whose words
 * read as an address but go elsewhere, as a service may write one, keeps its address. A change to
 * the address alone, from the link popover, leaves the words as they are. A link that takes in the
 * link after it, by `registerLinkMerging`, keeps its address, because the two go to one address.
 */
export function registerLinkAddresses(editor: LexicalEditor) {
  const $follow = (link: LinkNode) => {
    const key = link.getKey();
    const before = editor.getEditorState().read(() => {
      const node = $getNodeByKey(key);
      return $isLinkNode(node) ? { words: node.getTextContent(), url: node.getURL() } : null;
    });
    const words = link.getTextContent();
    if (
      !before ||
      words === before.words ||
      addressOf(before.words) !== before.url ||
      joinedLinks.get(editor)?.has(key)
    ) {
      return;
    }
    const url = addressOf(words);
    if (url && url !== link.getURL()) {
      link.setURL(url);
    }
  };
  const $text = (node: TextNode) => {
    const parent = node.getParent();
    if ($isLinkNode(parent)) {
      $follow(parent);
    }
  };
  return mergeRegister(
    editor.registerNodeTransform(LinkNode, $follow),
    editor.registerNodeTransform(AutoLinkNode, $follow),
    editor.registerNodeTransform(TextNode, $text),
  );
}

/** The address that words read as, as a pasted address is read, or null when they read as none. */
function addressOf(words: string) {
  const text = words.trim();
  if (!isAutolinkableUrl(text)) {
    return null;
  }
  return /^www\./iu.test(text) ? `https://${text}` : text;
}

/**
 * Words typed over words of a link stay in the link. Lexical puts text typed at either end of a
 * link outside it, so that a caret placed at a link's end types after the link. Typing over the
 * link's first or last words removes them first, which leaves the caret at that end. The new words
 * went outside, and the link lost the words they replaced. Words typed over the whole link still
 * replace the link, as in Lexical.
 *
 * Once words are typed over a link's last words, the caret is at the link's end, where Lexical
 * would put the next letters after the link. They go on in the link until users move the caret. A
 * key that moves the caret ends them at once. Any other move ends them when the browser reports a
 * selection change, which it may not do for a quick move away and back.
 */
export function registerLinkTyping(editor: LexicalEditor) {
  // The link whose last words users are typing over.
  let typing: NodeKey | null = null;
  return mergeRegister(
    editor.registerCommand(
      CONTROLLED_TEXT_INSERTION_COMMAND,
      (input) => {
        const selection = $getSelection();
        if (typeof input !== "string" || !$isRangeSelection(selection)) {
          return false;
        }
        if (selection.isCollapsed()) {
          const link = typing === null ? null : $getNodeByKey(typing);
          const last = $isLinkNode(link) ? link.getLastDescendant() : null;
          if (!$isLinkNode(link) || !$isTextNode(last) || !$atEndOf(link, selection)) {
            return false;
          }
          last.spliceText(last.getTextContentSize(), 0, input, true);
          return true;
        }
        const replaced = $replaceInLink(selection, input);
        if (!replaced) {
          return false;
        }
        if (replaced.atEnd) {
          typing = replaced.link.getKey();
        }
        return true;
      },
      COMMAND_PRIORITY_LOW,
    ),
    editor.registerCommand(
      KEY_DOWN_COMMAND,
      (event) => {
        if (/^(?:Arrow|Home$|End$|Page)/u.test(event.key)) {
          typing = null;
        }
        return false;
      },
      COMMAND_PRIORITY_CRITICAL,
    ),
    editor.registerCommand(
      SELECTION_CHANGE_COMMAND,
      () => {
        // Lexical reads the event the same way, as the update has no event of its own.
        const event = editor.getRootElement()?.ownerDocument.defaultView?.event;
        if (event?.type === "selectionchange") {
          typing = null;
        }
        return false;
      },
      COMMAND_PRIORITY_CRITICAL,
    ),
  );
}

/**
 * Whether a caret is at the end of a link, or at the start of the text after it, where Lexical
 * puts a caret at a link's end.
 */
function $atEndOf(link: LinkNode, selection: RangeSelection) {
  const { anchor } = selection;
  const node = anchor.getNode();
  return (
    (node.is(link.getLastDescendant()) && anchor.offset === node.getTextContentSize()) ||
    (anchor.offset === 0 && node.is(link.getNextSibling()))
  );
}

/**
 * Lexical selects a whole block on a triple press, which breaks headings. The browser's own
 * selection, of the pressed paragraph, is kept instead. A table cell is the exception, because
 * Lexical's table plugin cancels the browser's selection there. The plugin selects only a block
 * that is the cell's own child, so the pressed block is selected here, such as a list item.
 */
export function registerTripleClick(editor: LexicalEditor) {
  return mergeRegister(
    editor.registerRootListener((root) => {
      if (!root) {
        return;
      }
      const click = (event: MouseEvent) => {
        if (event.detail !== 3) {
          return;
        }
        // Only this editor's cells, as the editor can sit in a table of the page's own.
        const cell = (event.target as Element | null)?.closest?.("td, th");
        if (!cell || !root.contains(cell)) {
          event.stopPropagation();
        }
      };
      root.addEventListener("click", click, true);
      return () => root.removeEventListener("click", click, true);
    }),
    editor.registerCommand(
      CLICK_COMMAND,
      (event) => {
        // A selection of cells, or a press on an attachment, is left as it is.
        if (event.detail < 3 || !$isRangeSelection($getSelection())) {
          return false;
        }
        const node = isDOMNode(event.target) ? $getNearestNodeFromDOMNode(event.target) : null;
        if (!node || $isDecoratorNode(node) || $isTablePart(node)) {
          return false;
        }
        const cell = $findCellNode(node);
        const block =
          cell && $findMatchingParent(node, (each) => $isElementNode(each) && !each.isInline());
        if (!$isElementNode(block) || block.is(cell)) {
          return false;
        }
        block.select(0, block.getChildrenSize());
        return true;
      },
      COMMAND_PRIORITY_LOW,
    ),
  );
}

function $isTablePart(node: LexicalNode) {
  return $isTableNode(node) || $isTableRowNode(node) || $isTableCellNode(node);
}
