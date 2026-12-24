"use client";

import { CodeNode } from "@lexical/code-core";
import { $generateNodesFromDOM } from "@lexical/html";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { $getNearestNodeOfType, mergeRegister } from "@lexical/utils";
import {
  $createTextNode,
  // biome-ignore lint/suspicious/noDeprecatedImports: Lexical deprecates only the generic overload, which this file does not call.
  $getNodeByKey,
  $getSelection,
  $isElementNode,
  $isNodeSelection,
  $isRangeSelection,
  $isTextNode,
  $setSelection,
  BLUR_COMMAND,
  COMMAND_PRIORITY_CRITICAL,
  COMMAND_PRIORITY_LOW,
  DecoratorNode,
  type DOMConversionMap,
  type DOMExportOutput,
  HISTORIC_TAG,
  INPUT_COMMAND,
  KEY_ARROW_DOWN_COMMAND,
  KEY_ARROW_UP_COMMAND,
  KEY_DOWN_COMMAND,
  KEY_ENTER_COMMAND,
  KEY_ESCAPE_COMMAND,
  KEY_SPACE_COMMAND,
  KEY_TAB_COMMAND,
  type LexicalEditor,
  type LexicalNode,
  type NodeKey,
  type SerializedLexicalNode,
  type Spread,
} from "lexical";
import {
  type ComponentPropsWithRef,
  type CSSProperties,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { ScrollArea, useMergedRef } from "x-govuk-ui";
import { chain, trackHighlight, useLatest } from "x-govuk-ui/internal";
import { $createNodeSelectionWith, $textBefore } from "./editor-commands";
import { useEditorContext, useStore } from "./editor-context";
import { parseHtml } from "./editor-html";

// Prompts, after Lexxy's. Typing a trigger, such as @, opens a menu of suggestions at the caret,
// which typing filters. The chosen suggestion goes into the document, as a mention or as text.

/** A mention as Lexical's JSON stores it, with its prompt's name, its value and its label. */
export type SerializedMentionNode = Spread<
  { kind: string; value: string; label: string },
  SerializedLexicalNode
>;

/**
 * A mention, as a prompt makes one, so a service can put one in itself, such as from a list of its
 * own, in an editor update. It takes the prompt's `name`, and the suggestion's value and label.
 */
export function $createMentionNode(kind: string, value: string, label: string) {
  return new MentionNode(kind, value, label);
}

/** Whether a node is a mention. */
export function $isMentionNode(node: unknown): node is MentionNode {
  return node instanceof MentionNode;
}

/**
 * Something a prompt put in the document, such as a mentioned person. It is drawn whole, as its
 * prompt draws it. It is written as a span that names its prompt and its value, with its label as
 * its text.
 */
export class MentionNode extends DecoratorNode<ReactNode> {
  readonly __kind: string;
  readonly __value: string;
  readonly __label: string;

  static getType() {
    return "mention";
  }

  static clone(node: MentionNode) {
    return new MentionNode(node.__kind, node.__value, node.__label, node.__key);
  }

  static importJSON(json: SerializedMentionNode) {
    return new MentionNode(json.kind, json.value, json.label);
  }

  exportJSON(): SerializedMentionNode {
    return {
      kind: this.__kind,
      value: this.__value,
      label: this.__label,
      type: "mention",
      version: 1,
    };
  }

  constructor(kind: string, value: string, label: string, key?: NodeKey) {
    super(key);
    this.__kind = kind;
    this.__value = value;
    this.__label = label;
  }

  static importDOM(): DOMConversionMap {
    return {
      span: (element: HTMLElement) =>
        element.hasAttribute("data-mention")
          ? {
              priority: 3,
              conversion: (span: HTMLElement) => ({
                node: new MentionNode(
                  span.getAttribute("data-mention") ?? "",
                  span.getAttribute("data-value") ?? "",
                  span.textContent?.trim() ?? "",
                ),
              }),
            }
          : null,
    };
  }

  exportDOM(): DOMExportOutput {
    const span = document.createElement("span");
    span.setAttribute("data-mention", this.__kind);
    span.setAttribute("data-value", this.__value);
    span.textContent = this.__label;
    return { element: span };
  }

  createDOM() {
    const span = document.createElement("span");
    span.className = "x-govuk-ui-editor-mention-slot";
    return span;
  }

  updateDOM() {
    return false;
  }

  isInline() {
    return true;
  }

  isKeyboardSelectable() {
    return true;
  }

  getTextContent() {
    return this.__label;
  }

  get label() {
    return this.__label;
  }

  decorate() {
    return (
      <Mention nodeKey={this.__key} kind={this.__kind} value={this.__value} label={this.__label} />
    );
  }
}

/** A mention as its prompt draws it, or as its label, in a chip. @internal */
function Mention({
  nodeKey,
  kind,
  value,
  label,
}: {
  nodeKey: NodeKey;
  kind: string;
  value: string;
  label: string;
}) {
  const [editor] = useLexicalComposerContext();
  const { mentions } = useEditorContext("Mention");
  const renderers = useStore(mentions);
  const [selected, setSelected] = useState(false);
  useEffect(
    () =>
      editor.registerUpdateListener(({ editorState }) =>
        setSelected(
          editorState.read(() => {
            const selection = $getSelection();
            return $isNodeSelection(selection) && selection.has(nodeKey);
          }),
        ),
      ),
    [editor, nodeKey],
  );
  const draw = renderers.get(kind);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: The arrow keys select a mention, as any node of the document.
    // biome-ignore lint/a11y/useKeyWithClickEvents: The arrow keys select a mention, as any node of the document.
    <span
      className="x-govuk-ui-editor-mention"
      data-mention={kind}
      data-selected={selected || undefined}
      onClick={() =>
        editor.update(() => {
          const node = $getNodeByKey(nodeKey);
          if (node) {
            $setSelection($createNodeSelectionWith(node));
          }
        })
      }
    >
      {draw ? draw({ value, label }) : label}
    </span>
  );
}

/** A suggestion a prompt offers. */
export type EditorPromptItem = {
  /** What it stands for, such as a person's id, written out with a mention. */
  value: string;
  /** Its name, as it goes into the document, and as the menu shows it unless it has `content`. */
  label: string;
  /** More words to find it by, such as a person's team, besides its label. */
  search?: string;
  /** How the menu shows it, such as with a picture. */
  content?: ReactNode;
  /** For a prompt that puts in text, the HTML it puts in, instead of its label. */
  html?: string;
};

/** The menu's surface takes the props. The list of suggestions inside it is the prompt's own. */
export type EditorPromptProps = Omit<ComponentPropsWithRef<"div">, "children"> & {
  /** What, typed, opens the prompt, such as "@" or "/". */
  trigger: string;
  /** The prompt's name, written on each mention it makes, such as "person". */
  name: string;
  /**
   * The suggestions, filtered as users type, by matching the start of words in each suggestion's
   * label and `search`. It can instead be a function that loads them once, when the prompt first
   * opens.
   */
  items?: readonly EditorPromptItem[] | (() => Promise<readonly EditorPromptItem[]>);
  /**
   * Finds the suggestions for what has been typed, such as from a service's search, instead of
   * `items`. It is called once typing pauses, and aborted when more is typed. The menu shows once
   * it answers. If it rejects, the menu says that nothing was found.
   */
  search?: (query: string, signal: AbortSignal) => Promise<readonly EditorPromptItem[]>;
  /**
   * What a chosen suggestion becomes. A `mention` is drawn whole and moved as one, as Lexxy's
   * attachments are. `text` goes in as its HTML, to edit like any other text.
   */
  insert?: "mention" | "text";
  /** Lets a search have spaces, such as for full names. Enter and Tab choose. */
  spaceInSearch?: boolean;
  /**
   * What must come before the trigger for it to open the prompt, as a regular expression. By
   * default, the start of a line or a space, then an opening bracket if there is one, as in
   * "(@Bonar Law)".
   */
  onlyAt?: string;
  /**
   * Where the menu opens. `auto` opens it below the caret, unless it would run off the window there
   * and there is more room above. `top` and `bottom` always open it above or below.
   */
  placement?: "auto" | "top" | "bottom";
  /** Shown when nothing matches. By default, the editor's `labels.nothingFound`. */
  emptyMessage?: string;
  /** Names the menu for screen readers, such as "Team members". By default, from `labels`. */
  label?: string;
  /** How a mention this prompt made is drawn in the document. By default, its label in a chip. */
  renderMention?: (mention: { value: string; label: string }) => ReactNode;
};

/**
 * Text as it is compared, in lower case, without its accents, and with a straight apostrophe for
 * each curly one or modifier letter apostrophe. Keyboards that make quotes curly type ’, and some
 * languages write names with ʼ.
 */
const normalise = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/gu, "")
    .replace(/[’ʼ‘]/gu, "'");

/** Where a search starts a word in text, or -1 where it starts none. */
export function matchPosition(text: string, query: string) {
  const wanted = normalise(query);
  if (!wanted) {
    return 0;
  }
  const match = normalise(text).match(
    new RegExp(`(?<![\\p{L}\\p{N}])${wanted.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")}`, "u"),
  );
  return match?.index ?? -1;
}

/** Whether a search starts a word in a suggestion's label or its `search`. */
const matches = (item: EditorPromptItem, query: string) =>
  [item.label, item.search ?? ""].some((text) => matchPosition(text, query) >= 0);

/** The punctuation that chooses the highlighted suggestion, and is typed after it. */
const CLOSING = [",", ".", "!", "?", ";", ":", ")", "'", "’"];

/**
 * Whether punctuation typed after a prompt's search chooses the highlighted suggestion, as in
 * Lexxy. The menu's list can lag behind the typing, as React shows it a moment later and a
 * service's search waits for a pause. A list found for the typed search is trusted, as a service's
 * search may match on other words. A list found for an older search is trusted only if its
 * highlighted suggestion matches the typed search. The punctuation chooses nothing where it
 * continues any of the `candidates`, as a full stop after "H" continues "H. H. Asquith". The
 * `candidates` are every suggestion the list was found from, beyond the 100 that the menu shows.
 * @internal
 */
export function punctuationChooses(
  punctuation: string,
  query: string,
  menu: {
    highlighted: EditorPromptItem;
    shownFor: string;
    candidates: readonly EditorPromptItem[];
  },
) {
  return (
    (menu.shownFor === query || matches(menu.highlighted, query)) &&
    !menu.candidates.some((item) => matches(item, query + punctuation))
  );
}

/** The most suggestions a menu shows. */
const most = 100;
/** How long typing pauses before a search is sent. */
const SEARCH_MS = 200;
/** The menu at its widest, as its styles set it, and the space it keeps from the window's edge. */
const MENU_WIDTH = 280;
const EDGE = 8;

/** The text being searched for, from the trigger to the caret, and on to the end of its word. */
function $queryAt(trigger: string, spaces: boolean) {
  const selection = $getSelection();
  if (!$isRangeSelection(selection) || !selection.isCollapsed()) {
    return null;
  }
  const node = selection.anchor.getNode();
  const offset = selection.anchor.offset;
  if (!$isTextNode(node) || $getNearestNodeOfType(node, CodeNode)) {
    return null;
  }
  const text = node.getTextContent();
  const before = text.slice(0, offset);
  const start = before.lastIndexOf(trigger);
  if (start === -1) {
    return null;
  }
  const typed = before.slice(start + trigger.length);
  if ((spaces ? /\n/u : /[ \n]/u).test(typed)) {
    return null;
  }
  // The search continues past the caret to the end of the word, so a trigger typed before a name
  // finds the name. Punctuation between letters, as in O'Connor, is part of the word. As in Lexxy,
  // an apostrophe that starts a possessive, as in Baldwin's, ends the word. A trigger typed before
  // McDonald's therefore searches for McDonald, and the 's stays after the suggestion chosen.
  let end = offset;
  while (end < text.length) {
    const char = text[end] ?? "";
    if (/\s/u.test(char)) {
      break;
    }
    if (
      /\p{P}/u.test(char) &&
      (/^['’]s(?![\p{L}\p{N}])/u.test(text.slice(end)) ||
        !(/[\p{L}\p{N}]/u.test(text[end - 1] ?? "") && /[\p{L}\p{N}]/u.test(text[end + 1] ?? "")))
    ) {
      break;
    }
    end++;
  }
  return { key: node.getKey(), start, query: text.slice(start + trigger.length, end), end };
}

/**
 * A prompt, such as for mentions or commands, after Lexxy's. Typing its trigger at the start of a
 * line or after a space, or after an opening bracket there, opens a menu of suggestions at the
 * caret, which typing filters. Up and Down move through them, and wrap round at the ends. Enter,
 * Tab or Space chooses one. Closing punctuation, such as a comma, a full stop or an apostrophe,
 * also chooses one, and is typed straight after it. It searches on instead where it continues a
 * suggestion, and the prompt's own trigger starts a new search. Straight after the trigger,
 * punctuation other than a comma closes the menu, so an emoticon such as :) stays as typed. Escape
 * closes the menu, and so does focus leaving the document. Focus stays in the document while the
 * menu is open, and screen readers hear the highlighted suggestion. The suggestions come from
 * `items`, or from a service's `search`.
 */
export function EditorPrompt({
  trigger,
  name,
  items,
  search,
  insert = "mention",
  spaceInSearch = false,
  onlyAt = "(?:^|[ \\n])\\(?",
  placement = "auto",
  emptyMessage,
  label,
  renderMention,
  className = "",
  style,
  ref,
  onMouseDown,
  ...props
}: EditorPromptProps) {
  const { editor, labels, mentions, options } = useEditorContext("EditorPrompt");
  const listId = `${useId()}-prompt`;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<readonly EditorPromptItem[] | null>(null);
  // The search that the results were found for, which can be older than the search typed.
  const [shownFor, setShownFor] = useState("");
  const [active, setActive] = useState(0);
  const [place, setPlace] = useState<{ x: number; y: number; above: boolean } | null>(null);
  const popup = useRef<HTMLDivElement>(null);
  const popupRef = useMergedRef(popup, ref);
  const list = useRef<HTMLUListElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const viewportRef = useMergedRef(viewport, followHighlight);
  const loaded = useRef<readonly EditorPromptItem[] | null>(null);
  // Every suggestion the results were found from, of which the menu shows the first 100.
  const candidates = useRef<readonly EditorPromptItem[]>([]);
  const state = useLatest({ open, results, shownFor, active, query });
  const settings = useLatest({ trigger, spaceInSearch, onlyAt, insert, name, items, search });

  useEffect(() => {
    if (!renderMention) {
      return;
    }
    mentions.set(new Map(mentions.get()).set(name, renderMention));
    return () => {
      const rest = new Map(mentions.get());
      rest.delete(name);
      mentions.set(rest);
    };
  }, [mentions, name, renderMention]);

  const close = useCallback(() => {
    setOpen(false);
    setResults(null);
    setPlace(null);
  }, []);

  /** Puts the suggestion in, replacing the trigger and what was typed after it. */
  const choose = (item: EditorPromptItem | undefined, after = "") => {
    close();
    if (!item) {
      return;
    }
    editor.update(() => {
      const at = $queryAt(settings.current.trigger, settings.current.spaceInSearch);
      if (!at) {
        return;
      }
      const node = $getNodeByKey(at.key);
      if (!$isTextNode(node)) {
        return;
      }
      const text = node.getTextContent();
      const rest = text.slice(at.end);
      // Text put in takes the formatting of the text it goes into, as typing would.
      const styled = (words: string) =>
        $createTextNode(words).setFormat(node.getFormat()).setStyle(node.getStyle());
      let made: LexicalNode[];
      if (settings.current.insert === "mention") {
        made = [new MentionNode(settings.current.name, item.value, item.label)];
      } else if (item.html === undefined) {
        made = [styled(item.label)];
      } else {
        made = $inlineNodesFromHtml(editor, item.html);
      }
      const head = styled(text.slice(0, at.start));
      // Punctuation goes straight after the suggestion, as in "Stanley Baldwin's". With nothing
      // after it, a space follows the suggestion, for the caret to go after.
      const following = `${after}${rest}`;
      const tail = styled(following || " ");
      node.replace(head);
      let previous: LexicalNode = head;
      for (const each of made) {
        previous = previous.insertAfter(each);
      }
      previous.insertAfter(tail);
      if (!head.getTextContent()) {
        head.remove();
      }
      const offset = following ? after.length : 1;
      tail.select(offset, offset);
    });
    editor.focus();
  };

  // The trigger, typed where it is allowed, opens the menu. Once open, the menu follows the caret's
  // search, and closes when the caret leaves it.
  useEffect(() => {
    // biome-ignore lint/style/useUnicodeRegex: The u flag would reject a service's onlyAt that is valid without it.
    const pattern = () => new RegExp(`(?:${settings.current.onlyAt})$`);
    return editor.registerUpdateListener(({ editorState, tags }) => {
      if (tags.has(HISTORIC_TAG)) {
        return;
      }
      const at = editorState.read(() =>
        $queryAt(settings.current.trigger, settings.current.spaceInSearch),
      );
      if (!state.current.open) {
        if (!at) {
          return;
        }
        const opened = editorState.read(() => {
          const selection = $getSelection();
          if (!$isRangeSelection(selection)) {
            return false;
          }
          const node = selection.anchor.getNode();
          const offset = selection.anchor.offset;
          if (
            node.getTextContent().slice(offset - settings.current.trigger.length, offset) !==
            settings.current.trigger
          ) {
            return false;
          }
          return pattern().test($textBefore(node, offset - settings.current.trigger.length));
        });
        if (!opened) {
          return;
        }
        setActive(0);
        // A trigger typed in front of a word searches for the word straight away.
        setQuery(at.query);
        setOpen(true);
        return;
      }
      if (at) {
        setQuery(at.query);
      } else {
        close();
      }
    });
  }, [editor, close]);

  // The menu follows the caret, so it closes once focus leaves the document, such as for a press
  // elsewhere. A press on the menu cancels its mousedown, which keeps focus in the document. Focus
  // that comes back finds the menu closed, as after Escape.
  useEffect(
    () =>
      editor.registerCommand(
        BLUR_COMMAND,
        () => {
          close();
          return false;
        },
        COMMAND_PRIORITY_LOW,
      ),
    [editor, close],
  );

  // The suggestions for the search, filtered here or found by the service.
  useEffect(() => {
    if (!open) {
      return;
    }
    const { items: source, search: find } = settings.current;
    const controller = new AbortController();
    const filter = (all: readonly EditorPromptItem[]) => {
      if (!query) {
        return all.slice(0, most);
      }
      return all
        .map((item) => ({
          item,
          at: Math.min(
            ...[item.label, item.search ?? ""]
              .map((text) => matchPosition(text, query))
              .filter((at) => at >= 0),
            Number.POSITIVE_INFINITY,
          ),
        }))
        .filter(({ at }) => Number.isFinite(at))
        .sort((a, b) => a.at - b.at)
        .slice(0, most)
        .map(({ item }) => item);
    };
    const show = (all: readonly EditorPromptItem[], found = filter(all)) => {
      if (controller.signal.aborted) {
        return;
      }
      candidates.current = all;
      setResults(found);
      setShownFor(query);
      setActive(0);
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (find) {
      timer = setTimeout(() => {
        find(query, controller.signal).then(
          (found) => show(found, found.slice(0, most)),
          () => show([]),
        );
      }, SEARCH_MS);
    } else if (typeof source === "function") {
      if (loaded.current) {
        show(loaded.current);
      } else {
        source().then(
          (all) => {
            loaded.current = all;
            show(all);
          },
          () => show([]),
        );
      }
    } else {
      show(source ?? []);
    }
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [open, query]);

  // While the menu shows, it handles the keys before Lexical does. It shows once its first
  // suggestions are found. Until then users see no menu, so the keys are the document's.
  useEffect(() => {
    if (!open) {
      return;
    }
    const handle = (run: (event: KeyboardEvent) => void) => (event: KeyboardEvent | null) => {
      if (!event || state.current.results === null) {
        return false;
      }
      event.preventDefault();
      event.stopPropagation();
      run(event);
      return true;
    };
    const chosen = () => state.current.results?.[state.current.active];
    // As in Lexxy, the highlight wraps round from the last suggestion to the first, and back.
    const move = (step: number) => {
      const count = state.current.results?.length ?? 0;
      if (count === 0) {
        return;
      }
      setActive((index) => (index + step + count) % count);
    };
    const registered = [
      editor.registerCommand(
        KEY_ARROW_DOWN_COMMAND,
        handle(() => move(1)),
        COMMAND_PRIORITY_CRITICAL,
      ),
      editor.registerCommand(
        KEY_ARROW_UP_COMMAND,
        handle(() => move(-1)),
        COMMAND_PRIORITY_CRITICAL,
      ),
      editor.registerCommand(
        KEY_ENTER_COMMAND,
        handle(() => choose(chosen())),
        COMMAND_PRIORITY_CRITICAL,
      ),
      editor.registerCommand(
        KEY_TAB_COMMAND,
        handle(() => choose(chosen())),
        COMMAND_PRIORITY_CRITICAL,
      ),
      editor.registerCommand(
        KEY_ESCAPE_COMMAND,
        (event) => {
          const handled = handle(close)(event);
          // A menu still looking for suggestions gives up, and Escape goes on to what is around it.
          if (!handled) {
            close();
          }
          return handled;
        },
        COMMAND_PRIORITY_CRITICAL,
      ),
      editor.registerCommand(
        KEY_DOWN_COMMAND,
        (event) => {
          // AltGr, which Windows reports as Control and Alt, types punctuation. Control or Command
          // without it makes a shortcut.
          const shortcut = (event.ctrlKey || event.metaKey) && !event.getModifierState("AltGraph");
          // The trigger starts a new search, as the search runs from the last trigger.
          if (!CLOSING.includes(event.key) || event.key === trigger || shortcut) {
            return false;
          }
          const highlighted = chosen();
          // The search as the document has it now, which React's state can lag behind.
          const typed = $queryAt(trigger, spaceInSearch)?.query ?? "";
          // As in Lexxy, punctuation straight after the trigger closes the menu and is typed, as
          // it more often makes an emoticon, such as :), than chooses. A comma there still chooses.
          if (!highlighted || (!typed && event.key !== ",")) {
            close();
            return false;
          }
          const menu = {
            highlighted,
            shownFor: state.current.shownFor,
            candidates: candidates.current,
          };
          if (!punctuationChooses(event.key, typed, menu)) {
            return false;
          }
          event.preventDefault();
          choose(highlighted, event.key);
          return true;
        },
        COMMAND_PRIORITY_CRITICAL,
      ),
    ];
    if (!spaceInSearch) {
      // With nothing to choose, such as when nothing matches, a space closes the menu and is typed.
      // A chosen suggestion would have a space after it too. Enter and Tab only close the menu,
      // because a new line or a move out of the document would not follow a choice.
      const typesSpace = () => {
        if (chosen()) {
          return false;
        }
        close();
        return true;
      };
      registered.push(
        editor.registerCommand(
          KEY_SPACE_COMMAND,
          (event) => !typesSpace() && handle(() => choose(chosen()))(event),
          COMMAND_PRIORITY_CRITICAL,
        ),
        // Android's keyboard types a space without a key event.
        editor.registerCommand(
          INPUT_COMMAND,
          (event) => {
            const input = event as InputEvent;
            if (input.inputType !== "insertText" || input.data !== " " || typesSpace()) {
              return false;
            }
            input.preventDefault();
            choose(chosen());
            return true;
          },
          COMMAND_PRIORITY_CRITICAL,
        ),
      );
    }
    return mergeRegister(...registered);
  });

  // The menu goes at the caret, below or above it. It is placed once its first suggestions are
  // drawn, because its height is 0 until then. Later suggestions keep its place, so it never jumps.
  useLayoutEffect(() => {
    if (!open || results === null) {
      return;
    }
    const root = editor.getRootElement();
    const selection = root?.ownerDocument.getSelection();
    if (!root || !selection?.rangeCount) {
      return;
    }
    const range = selection.getRangeAt(0).cloneRange();
    let rect = range.getBoundingClientRect();
    if (
      rect.width === 0 &&
      rect.height === 0 &&
      range.startContainer.nodeType === Node.TEXT_NODE &&
      range.startOffset > 0
    ) {
      range.setStart(range.startContainer, range.startOffset - 1);
      rect = range.getBoundingClientRect();
    }
    const height = popup.current?.offsetHeight ?? 0;
    // As in Lexxy, the menu goes above only when it would run off the window below, and there is
    // more room above the caret than below it.
    const above =
      placement === "top" ||
      (placement === "auto" &&
        rect.bottom + height + 8 > window.innerHeight &&
        rect.top > window.innerHeight - rect.bottom);
    setPlace(
      (previous) => previous ?? { x: rect.left, y: above ? rect.top - 4 : rect.bottom + 4, above },
    );
  }, [open, editor, placement, results]);

  // The document says which suggestion is highlighted, as a combobox's would.
  useEffect(() => {
    const root = editor.getRootElement();
    if (!root) {
      return;
    }
    if (!open || !results?.length) {
      root.removeAttribute("aria-controls");
      root.removeAttribute("aria-activedescendant");
      root.removeAttribute("aria-haspopup");
      return;
    }
    root.setAttribute("aria-controls", listId);
    root.setAttribute("aria-activedescendant", `${listId}-${active}`);
    root.setAttribute("aria-haspopup", "listbox");
    // The highlighted suggestion is scrolled into the menu's view, and only the menu scrolls. As in
    // Lexxy, the suggestions on each side of it come into view too, so users see what comes next.
    const option = list.current?.querySelector(`#${CSS.escape(`${listId}-${active}`)}`);
    const scroller = viewport.current;
    if (!option || !scroller) {
      return;
    }
    const view = scroller.getBoundingClientRect();
    const top = (option.previousElementSibling ?? option).getBoundingClientRect().top;
    const bottom = (option.nextElementSibling ?? option).getBoundingClientRect().bottom;
    // WebKit drops a scroll's fraction of a pixel, so each distance is rounded up, to bring the
    // whole suggestion into view.
    if (top < view.top) {
      scroller.scrollTop -= Math.ceil(view.top - top);
    } else if (bottom > view.bottom) {
      scroller.scrollTop += Math.ceil(bottom - view.bottom);
    }
  }, [open, results, active, editor, listId]);

  useEffect(() => () => close(), [close]);

  if (!open || results === null || typeof document === "undefined" || !options.richText) {
    return null;
  }
  return createPortal(
    // biome-ignore lint/a11y/noStaticElementInteractions: Pressing the menu keeps the caret in the document, as the keys stay there.
    <div
      {...props}
      ref={popupRef}
      className={`x-govuk-ui-floating x-govuk-ui-editor-prompt ${className}`.trim()}
      data-above={place?.above || undefined}
      data-empty={results.length === 0 || undefined}
      style={
        {
          ...style,
          left: Math.max(EDGE, Math.min(place?.x ?? 0, window.innerWidth - MENU_WIDTH - EDGE)),
          top: place?.y ?? 0,
          visibility: place ? undefined : "hidden",
        } as CSSProperties
      }
      onMouseDown={chain(onMouseDown, (event) => event.preventDefault())}
    >
      {/* The suggestions scroll in a Scroll area, which fades the edge with more beyond it. */}
      <ScrollArea viewportRef={viewportRef} className="x-govuk-ui-editor-prompt-scroll" fade>
        <span className="x-govuk-ui-editor-prompt-highlight" aria-hidden="true" />
        <ul
          ref={list}
          id={listId}
          // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: A listbox the document controls through aria-activedescendant, as focus stays in the document.
          role="listbox"
          aria-label={label ?? labels.suggestions}
          className="x-govuk-ui-editor-prompt-list"
        >
          {results.length === 0 ? (
            <li className="x-govuk-ui-editor-prompt-empty" role="presentation">
              {emptyMessage ?? labels.nothingFound}
            </li>
          ) : (
            results.map((item, index) => (
              // biome-ignore lint/a11y/useFocusableInteractive: Focus stays in the document, which names the highlighted option.
              // biome-ignore lint/a11y/useKeyWithClickEvents: The keys are the document's, which keeps focus.
              <li
                key={item.value}
                id={`${listId}-${index}`}
                // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: An option the document highlights through aria-activedescendant.
                role="option"
                aria-selected={index === active}
                data-highlighted={index === active || undefined}
                className="x-govuk-ui-editor-prompt-item"
                onPointerMove={() => setActive(index)}
                onClick={() => choose(item)}
              >
                {item.content ?? item.label}
              </li>
            ))
          )}
        </ul>
      </ScrollArea>
    </div>,
    document.body,
  );
}

/**
 * The highlight that glides to the suggestion under the pointer or the keys, in the menu's
 * viewport, as Combobox's, Select's and the menus' highlights do.
 */
function followHighlight(viewport: HTMLDivElement | null) {
  return trackHighlight(viewport, {
    indicator: ".x-govuk-ui-editor-prompt-highlight",
    item: ".x-govuk-ui-editor-prompt-item[data-highlighted]",
  });
}

/** HTML as inline nodes, to go into a line, as a paragraph's children instead of the paragraph. */
function $inlineNodesFromHtml(editor: LexicalEditor, html: string) {
  return $generateNodesFromDOM(editor, parseHtml(html)).flatMap((node) =>
    $isElementNode(node) && !node.isInline() ? node.getChildren() : [node],
  );
}
