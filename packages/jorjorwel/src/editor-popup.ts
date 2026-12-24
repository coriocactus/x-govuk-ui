"use client";

import type { LexicalEditor } from "lexical";
import { useState } from "react";
import { focusIsFree } from "x-govuk-ui/internal";
import { focusDocument } from "./editor-context";

/**
 * Where focus goes as a control's menu or popover closes. It goes back to the document, with the
 * caret where it was. If users came by the keyboard and pressed Escape, it goes back to the control
 * instead, as Lexxy's do. Users who press the control, or use Mod K, leave the caret in the
 * document, so Escape then gives focus back to the document too. The editor restores its own
 * selection, because the browser would put the caret at the document's start.
 *
 * Base UI asks where focus goes only once the popup has faded out, and the keys typed meanwhile
 * would be lost. A choice therefore gives focus back to the document at once, and so does Escape.
 * When Base UI asks, focus goes back only from the page's body. Focus anywhere else stays. In the
 * document, users may have just moved the caret, and the editor reads a new selection a moment
 * after the browser makes it. Restoring the editor's selection then would put the old one back.
 * Outside the document, users have moved focus elsewhere, such as to another control.
 *
 * Each popup has its own, because one can open while another fades out. It starts afresh as its
 * popup opens, because the popup can open again before Base UI asks.
 * @internal
 */
export function usePopupFocus(editor: LexicalEditor) {
  const [focus] = useState(() => {
    let chosen = false;
    let fromDocument = false;
    const free = () => focusIsFree(editor.getRootElement()?.ownerDocument ?? document);
    return {
      /** For the popup's control, whose press or key says how users came to the popup. */
      control: {
        onPointerDown: () => {
          fromDocument = true;
        },
        onKeyDown: (event: { key: string }) => {
          // Escape that closes the popup is no way of opening it.
          if (event.key !== "Escape") {
            fromDocument = false;
          }
        },
      },
      /** For a popup that opens without its control, which says itself how users came to it. */
      open: (came: { fromDocument: boolean }) => {
        chosen = false;
        fromDocument = came.fromDocument;
      },
      /**
       * For the popup's `onOpenChange`. Base UI calls it inside the event of the key that closes the
       * popup, wherever focus was then.
       */
      onOpenChange: (open: boolean) => {
        if (open) {
          chosen = false;
          return;
        }
        // Base UI passes the core DropdownMenu no event, so the event is read as Lexical reads it.
        const event = editor.getRootElement()?.ownerDocument.defaultView?.event;
        const escaped = event?.type === "keydown" && (event as KeyboardEvent).key === "Escape";
        if (escaped && fromDocument) {
          focusDocument(editor);
        }
      },
      /** Gives focus back to the document for a choice, once the choice has changed it. */
      choose: () => {
        chosen = true;
        focusDocument(editor);
      },
      /** For the popup's `finalFocus`. */
      finalFocus: (closeType: string) => {
        if (closeType === "keyboard" && !chosen && !fromDocument) {
          return true;
        }
        if (free()) {
          requestAnimationFrame(() => {
            if (free()) {
              focusDocument(editor);
            }
          });
        }
        return false;
      },
    };
  });
  return focus;
}
