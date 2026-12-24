# Changelog

All five x-govuk-ui packages are released together, at one version. A minor version, such as 0.3.0, can break what a service relies on. A patch version, such as 0.2.1, only fixes and adds. [Versions](https://github.com/coriocactus/x-govuk-ui#versions) says what counts as breaking.

## [Unreleased]

### Visual

- Changed EditorAISuggestion's panel to ease to the height of its content from rest, on the spring of `--x-govuk-ui-ease-glide`, as core's boxes that ease to their content now do. Before, it started at full speed.

### Fixed

- Fixed the Editor undoing a selection that users made as one of its menus or popovers, such as Colour, finished closing. The selection went back to where the choice had left it, so the next key typed or control chosen acted there instead. The new selection now stays.
- Fixed EditorPrompt taking keys before its menu showed, while a `search` or an `items` function had yet to answer. Enter started no line, and the arrow keys moved nothing. The keys are now the document's until the menu shows.
- Fixed EditorPrompt showing nothing when its `search` rejects, such as when the network drops, or going on showing the suggestions for an earlier search. The menu now says that nothing was found, as it does when an `items` function rejects.
- Fixed an image in the Editor going blank for a moment once its upload was stored. It now shows from the local file until the stored one has loaded.

## [0.8.0] - 2026-11-29

### Breaking Changes

- Changed EditorPrompt's default `onlyAt` from `^|[ \n]` to `(?:^|[ \n])\(?`, as in Lexxy, so a trigger typed after an opening bracket opens the menu, as in "(@Bonar Law)". The bracket must still be at the start of a line or after a space. To keep the old rule, set `onlyAt` to `^|[ \n]`.

### Visual

- Changed the tick of a ticked checklist item in the Editor to sit in the middle of its box, drawn as Checkboxes draws its tick. It sat low and to the left of the box's middle.
- Changed the icon of the Editor's Checklist control to line up with the icons of the other list controls. It sat lower than them.
- Changed an indented checklist in the Editor to draw one box for each item. Lexical holds an indented list in an item of its own, which drew an empty box beside the first indented item.

### Added

- Added `@lexical/extension` 0.52.0 to the dependencies. Lexical's other packages, such as `@lexical/react`, already depend on that version, so a service installs no new package.

### Changed

- Changed the Editor to build its Lexical editor from Lexical's extensions, as Lexical 0.52 deprecates `LexicalComposer`. The component that a node of yours from `nodes` draws now renders inside the Editor, where `useEditor` works, but outside its bound Field, whose hooks no longer reach it. Through `editorRef`, `INSERT_HORIZONTAL_RULE_COMMAND` now inserts a divider, and Undo turns off once `CLEAR_EDITOR_COMMAND` empties the history.
- Changed Up and Down in EditorPrompt's menu to wrap round from the last suggestion to the first, and back, as in Lexxy. They stopped at the ends. As they scroll the menu, the suggestion beyond the highlighted one now comes into view too, so users see what comes next.

### Fixed

- Fixed Backspace at the start of a list item that follows another in the Editor. It made the item a paragraph between two lists. It now joins the item to the end of the item before, as Lexxy does. An empty last item, which became a paragraph after the list, is now removed, and the caret goes to the end of the item before. Enter in an empty last item still leaves the list. Backspace at the start of the first item still makes it a paragraph, and an item of a nested list is still lifted out of it.
- Fixed the Editor dropping a run of spaces, or a space that starts a line, whenever it read its HTML value back. That happened when a saved document was edited again, when Source closed, when its form reset and when `value` changed. The value now writes each such space as a non-breaking space, alternating with plain spaces, so two spaces between words are written as `&nbsp;` and a space. Rich text therefore shows the spaces too. The Editor reads them back as plain spaces, from its value and from pasted HTML. A code block's spaces stay as they are.
- Fixed a list, quotation or code block chosen in the Editor straight after Shift Enter at the end of a line. It took in the line above as well. It now holds only the new line, where the caret is. A heading chosen there kept the end of the line above in the selection. In Safari, the next words typed replaced the selection and joined the two lines. They now go in the heading.
- Fixed text typed above formatted text in the Editor coming out formatted too. With the caret before bold or coloured text at the start of a paragraph, for example, Enter moves the text down. Typing in the empty paragraph above came out bold or coloured. It now comes out plain. Typing straight after Enter still continues the text's format.
- Fixed the Editor's Quotation control on part of a list. It put the whole list in the quotation, so the items after the selection, and anything typed in them, were quoted too. It now quotes only the selected items, or the item the caret is in. The items before and after go in lists of their own. A numbered list's items keep their numbers, so the list after the quotation starts where it was, as `<ol start="3">` does.
- Fixed images added to a list in the Editor. An image added in an item that held only a line break, made with Shift Enter, replaced the item. The item now stays, and the image goes after it. An image added inside a numbered list splits it, and the items after the image counted again from the list's first number. They now carry on from the items before the image, as `<ol start="3">` does.
- Fixed the HTML the Editor writes for coloured text that is struck through or underlined. It put `<s>` and `<u>` around the colour's `<mark>`, so Rich text drew their lines in the colour of the text around it, not in the mark's colour as the editor draws them. They now go inside the mark, as in `<mark style="color: #ca3535"><s>Done</s></mark>`.
- Fixed the Editor's Code control on a selection that ends at the start of formatted text, such as bold text after a mention. Making the selection inline code took the formatting off that text, though none of it was selected. The text now keeps its formatting.
- Fixed the Editor's Quotation, list and heading controls leaving the whole line selected. With only a caret in a paragraph, the next key replaced the line's text. That happened with Quotation, Bulleted list, Numbered list and Checklist, with a list control that turns a list back into paragraphs, and with Normal text and Heading 1 to Heading 6. Normal and each heading in the formatting menu did the same in Safari. In Chrome and Firefox, they put the caret at the start of the line. The caret, or the words users had selected, now stays where it was.
- Fixed the Editor's Code and Code block controls moving the caret. A code block made with the caret in a line, or with words selected across lines, put the caret at the end of the block, as in Lexxy, so the next key typed there. The caret, or the selected words, now stay where they were, as with the other block controls. So does making a code block a paragraph again.
- Fixed ticked items in an Editor with `checkLists` coming back unticked whenever the Editor read them. That happened to its own value, as in `<li aria-checked="true">`, such as when Source closed. It also happened to its value in Markdown, as in `- [x]`, to pasted HTML, such as Lexical's, and to `[x]` typed at the start of a line. Each item now stays ticked.
- Fixed a task list pasted into the Editor as Markdown, as in `- [x] Done`, losing its boxes. A pasted list now comes in as the Editor reads the same Markdown as its value. With `checkLists`, each run of task items in a bulleted list is a checklist, with each item ticked or not as written, and the other items between them are a bulleted list. Without `checkLists`, and in a numbered list, each item keeps its box as text, as in `[x] Done`. A Markdown suggestion from EditorAI reads task lists the same way.
- Fixed checklists in an Editor without `checkLists`, such as one read from its value, from Source or from pasted HTML. Each came in as a checklist that users could not tick. It now comes in as a bulleted list whose items keep their boxes as text, as in `[x] Done`. That is how the Editor reads `- [x] Done` from Markdown without `checkLists`.
- Fixed the Editor's Checklist control in a quotation, in an Editor without `checkLists`. Elsewhere the control does nothing without `checkLists`, but in a quotation it made a checklist that users could not tick. It now does nothing there too.
- Fixed the selection after the Editor's colour control, and after Clear formatting in its formatting menu. Once they changed the words' formatting, the caret went to the start of the line, so the next key typed there. In Firefox, a colour left it just before the coloured words. Safari kept the selection after Clear formatting chosen with the mouse. The words now stay selected, so typing replaces them. After a trailing Shift Enter, a heading chosen in Chrome or Firefox left the caret at the end of the line above, and now leaves it in the heading.
- Fixed Escape in the Editor's formatting menu when a press opened it. Focus went back to the menu's control, so in Chrome and Firefox the next key typed nothing. Focus now goes back to the document, with the caret where it was, as in Lexxy. Escape in the menu opened with the keyboard still gives focus back to the control.
- Fixed Tab back to the Editor's document after a toolbar control run with a key. The caret was where the browser had moved it, often at the start of the line, so typing went there. After Bold over words on two lines, typing deleted the wrong words, and in Chrome and Safari words that were never selected. The caret, or the selected words, are now where they were.
- Fixed Escape in the Editor's colour, link and table popups when a press opened them. Focus went back to the control that opened the popup, so in Chrome and Firefox the next key typed nothing. Focus now goes back to the document, with the caret where it was, as the formatting menu does. Escape in a popup opened with the keyboard still gives focus back to its control.
- Fixed keys typed straight after a choice in the Editor's colour, link and table popups, or after Escape in a popup that a press opened, as in the formatting menu. Focus came back to the document only once the popup had faded out. The keys typed meanwhile went nowhere, went to the wrong place, or went to the menu, where a space could choose Normal. Focus now comes back at once.
- Fixed an extra Tab stop in Firefox in an Editor with `maxRows`. Once the document was taller than its box, Tab from the toolbar went first to the box's scrolling body, `.x-govuk-ui-editor-body`, and only then to the document. Shift Tab stopped there on the way back too. Tab now goes straight to the document, which scrolls to the caret. In a read-only or disabled Editor, the body is still a Tab stop where the browser makes it one, as Chrome and Firefox do, so the keys can scroll it.
- Fixed EditorToolbar showing controls given in `controls` that the Editor could never use. A heading that `headings` leaves out, such as Heading 1 by default, and Image and File without `onUpload`, were always disabled. Checklist without `checkLists` looked ready but did nothing. Such controls are now left out, as the default toolbar already left out the ones it could not use. A Checklist part, from EditorControl, is now disabled without `checkLists`, as a part for a heading that `headings` leaves out already was.
- Fixed a web address pasted straight after a Markdown link's `[text](` in the Editor, as in `[the guidance](`. It went in as a link of its own, so typing `)` made no link, and the Markdown stayed as text. It now goes in as text, and typing `)` makes the link. A link copied alone from an Editor does the same. With `markdown` off, the address still goes in as a link.
- Fixed links with spaces around their address, as in `<a href=" https://www.gov.uk/">`, pasted into the Editor or read from its value. The Editor wrote the address as `https:// https://www.gov.uk/`, which goes nowhere. It now removes the spaces, as a browser ignores them. A pasted placeholder link with spaces around its `#` is now unwrapped, as one without them is.
- Fixed words in the Editor linked to the address of a link they start or end in. They became a second link to that address, beside the first. They now join it as one link. Links side by side with the same address and title, such as in a value or a paste, also become one link. Words linked to another address still leave the rest of the link at its own address.
- Fixed words typed over the first or last words of a link in the Editor. They went in beside the link, so the link lost the words they replaced. They now go in the link, as words typed over its middle do. The letters typed after them go on in the link until the caret moves. A caret placed at a link's end still types after the link, and words typed over a whole link still replace it.
- Fixed plain text pasted over the first or last words of a link in the Editor. It went in beside the link, so the link lost the words it replaced. It now goes in the link, as typed text does. Text of several lines, Markdown that has formatting, and HTML still go in as before. A pasted link stays a link of its own, beside the words it replaced, because a link cannot hold another.
- Fixed a link in the Editor whose words are its address, such as `www.gov.uk/visits`, keeping its old address as its words changed. Typing over part of its words left it showing an address it did not go to. Its address now changes with its words, as Lexical's auto-links do. Words that stop reading as an address, as with a space, leave the link at the address it last had. A link whose words were never its address keeps its address, and so do links that join, such as when the words between them go.
- Fixed plain text pasted inside bold, coloured or other formatted words in the Editor. It went in without their formatting, and split them around it. It now takes the formatting and colours at the caret, or of the words it replaces, as typed text does. Pasted Markdown with formatting of its own, such as `*urgent*`, keeps only its own, as pasted HTML does. With `markdown` off, plain text already took the formatting at the caret.
- Fixed paragraphs of plain text pasted into the Editor with `markdown` on going in without the formatting and colours at the caret. One paragraph took them, and so did several with `markdown` off. Several paragraphs now take them too, where Markdown gives the text no formatting of its own. Markdown with formatting of its own, such as `*urgent*`, still keeps only its own. `onMarkdownPaste` is still called for such paragraphs. They take the caret's formatting if its document still holds only paragraphs of text afterwards.
- Fixed plain text pasted into the Editor with `markdown` off making a paragraph of each line, and an empty paragraph of each blank line. It now goes in as with `markdown` on, as the text showed it. A line break stays a line break, and a blank line, or a run of them, starts a new paragraph. With `markdown` on, a blank line at the end of plain text now starts a new paragraph too, where it made two line breaks.
- Fixed Markdown copied from VS Code, or an editor built on it such as Cursor, going into the Editor as a code block. VS Code puts the code's HTML beside the text. The text of a Markdown or plain text file is now read as Markdown, or goes in as text with `markdown` off. Code copied from a file in another language still goes in as a code block. Only Chromium's browsers, such as Chrome and Edge, tell the page which kind of file the text came from.
- Fixed code copied from VS Code, or an editor built on it such as Cursor, going into the Editor as paragraphs where the font chosen in VS Code does not name `monospace`, as `'Fira Code'` does not. Code from a file in any language but Markdown or plain text now goes in as a code block whatever the font. The block takes the file's language where the Editor colours it, as in `<pre data-language="typescript">`. Only Chromium's browsers, such as Chrome and Edge, tell the page which kind of file the text came from.
- Fixed code blocks in the Editor losing their language when it was written as Markdown renderers write it. That happened to pasted Markdown, a Markdown suggestion from EditorAI, and HTML from Marked or commonmarker. The Editor now reads the language from a `language-` class on the `<code>`, as in `<pre><code class="language-ruby">`, or from `lang` on the `<pre>`. It keeps the language under sugar-high's name for it, such as `python` for `py`, and leaves out a language that sugar-high does not colour. `data-language` still comes first.
- Fixed blank lines from Trix going missing in the Editor, so the paragraphs around them ran together. Trix writes a blank line as `<div><br></div>`. Pasted, or read from the value, each is now an empty paragraph, as the Editor writes a blank line.
- Fixed a blank line added before each list and nested list pasted into the Editor from Outlook. Outlook ends the line before a list with a line break, which shows nothing, because the list starts a new line anyway. The Editor read it as a blank line, and now leaves it out. A line break with nothing before it on its line, just before a list, now pastes as the one empty line it shows, not two.
- Fixed an email pasted into the Editor from Gmail or Apple Mail coming in as tables inside tables. Email lays out a message with tables, and the Editor kept them. Each layout table now becomes what its cells hold, and a cell that shows nothing goes. A layout table has the role `presentation` or `none`, holds another table without header cells or a table role, or is a table of one column inside a layout table. Any other table stays a table, inside an email too.
- Fixed an HTML snippet, such as an embed code, pasted into the Editor as plain text going missing. The Editor read it as HTML and dropped its scripts, styles and iframes, so often nothing went in. HTML that holds a `script`, `style`, `iframe`, `noscript`, `template`, `object`, `embed`, `link` or `meta` element now goes in as the text copied, and so does all the other HTML in that paste. A block of it is a code block of HTML, which keeps its indents and spaces, and HTML within a line is inline code. The Markdown around it is still read, and HTML in a paste with no such element, such as `<b>`, is still read as formatting. A Markdown answer in `EditorAI` reads such HTML the same way.
- Fixed the caption of a table pasted into the Editor, or read from its value, going missing, as in `<table><caption>Fees</caption>`. The Editor's tables have no caption, as Lexxy's have none. The caption's words now go in a paragraph before the table, with their formatting.
- Fixed HTML dropped into the Editor from another page missing the clean-up that pasted HTML gets. An email's layout tables stayed tables, and Word's lists became paragraphs that start with their bullets. Trix's blank lines and a table's caption went missing. An image that is data went into the value whole, named after the end of its data, instead of being stored as a file. Dropped HTML now goes in as pasted HTML does. HTML pasted beside another Lexical editor's data, which the Editor cannot read, is now cleaned up too.
- Fixed a drop into the Editor from another app or page going in otherwise than a paste of the same data. Plain text went in as written, and was not read as Markdown. A web address alone stayed text, and did not become a link. Markdown copied from VS Code went in as written too. An image dragged from a page with its file lost the description its HTML gave it. Each now goes in as it does when pasted. Text dragged within the Editor still moves as it did, and text dragged from another Editor is still left to Lexical.
- Fixed the Editor's `onLinkPaste` never being called for a web address pasted alone, as text or as a link copied from a page. The address became a link, but a service could not replace it or put anything below it. `onLinkPaste` is now called once for each address pasted or dropped alone, once its link is in the document.
- Fixed text pasted into an Editor with `multiLine={false}` going in as several lines. Such an Editor takes no Enter, but pasted text kept its line breaks, and pasted HTML or Markdown made paragraphs, lists and other blocks. A paste now goes in on the line at the caret, in plain text too. Each run of line breaks becomes one space, and so does each break between blocks, such as paragraphs, headings and list items, and each divider. Line breaks at either end of the text go. The text keeps its formatting and links. Attachments still go in as blocks.
- Fixed text dropped into an Editor with `multiLine={false}` going in as several lines, where Lexical puts it in. That happened to text dragged from another Editor or moved within this one, and to anything dropped into a plain text Editor. Such text now goes in on one line, as a paste does. Text, HTML and Markdown dropped from another app or page into an Editor with `richText` go in as a paste of the same data, so on one line too.
- Fixed an Editor with `multiLine={false}` making a new line from an Enter that comes without its key. Android's keyboards send such an Enter, and so does an input method that ends its word with a new line. Control O on a Mac made a line break too. Each now does nothing, as a pressed Enter does.
- Fixed colours in the HTML an Editor reads that Lexical's CSS parser and the browser read differently, such as a colour with a backslash or a line break in it. The Editor wrote such a colour back into its value unchanged, where the browser could read part of it as another property, such as a `background-image` that loads an address. The Editor now keeps only a colour that can be read as nothing else, as Rich text does. It may be in any notation, such as a hex, `oklch()` or `var()`, but holds no quote, backslash, `!` or comment, and loads nothing.
- Fixed text pasted into the Editor from Lexical's data in the Editor's namespace, which any page can put on the clipboard as it is copied from. The Editor drew every property of the text's style, such as a background image that loads an address, or a fixed position that covers the page. Pasted text now keeps only its colours, and only those that Rich text keeps. The value already left the other properties out.
- Fixed colours on inline code in the Editor going missing from the value. The colour control colours inline code, but the value dropped the colours. The value now writes them on the code, as in `<code style="background-color: #ffee80">`, and the Editor reads them back, from its value and from pasted HTML. A pasted colour is kept only where the Editor offers or permits it, as on other text. Strikethrough and underline go inside coloured code, so their lines take its colour. A code block is still coloured only by its syntax.
- Fixed text copied from one Editor into another keeping colours that the second Editor neither offers in `colours` nor permits in `permittedColours`. Editors pass text to each other as Lexical's data, which skipped the check that pasted HTML goes through. The text now keeps only the colours the Editor offers or permits, written as those props give them, so `rgb(255, 238, 128)` becomes `#ffee80`. Text copied within one Editor still keeps all its colours, including any from its value that the Editor does not offer.
- Fixed a colour that the browser cannot read, such as `color: foo`, in text pasted into the Editor. Where the Editor offered or permitted the colour of the page's `body` text, the pasted text took that colour. The Editor now drops the colour. Likewise, a background that the browser cannot read no longer becomes `transparent` where `permittedColours` permits it.
- Fixed text dropped into the Editor keeping colours that the Editor neither offers in `colours` nor permits in `permittedColours`. That happened to text dragged from another Editor and to HTML dragged from another page. Dropped text now keeps only the colours the Editor offers or permits, as pasted text does, so `rgb(255, 238, 128)` becomes `#ffee80`. Text dragged within one Editor still keeps all its colours.
- Fixed text in one colour staying apart in the Editor, written as two marks side by side, as in `<mark style="color: #ca3535">Paid</mark><mark style="color: #ca3535"> in full</mark>`. That happened when text copied within the Editor was pasted next to text in its colour. It also happened when words were given a text colour and a background from the toolbar next to text in those colours from the value. Such text now joins as one mark.
- Fixed text pasted into the Editor taking a colour from the page around the Editor. A pasted colour such as `inherit`, `currentcolor`, `unset`, `revert` or `var()` of a property the page does not define has no colour of its own. The browser works it out from the text around it. Where the Editor offered or permitted the colour of the page's text, the pasted text therefore took that colour, as text or as background. The Editor now drops such a colour, and `initial` too. A `var()` with a fallback, such as `var(--brand, #1d70b8)`, still counts as its fallback where the page does not define the property.
- Fixed attachments copied from another Editor going into an Editor that does not take them. Such an Editor has `attachments` off, or `permittedAttachmentTypes` that leave out the attachment's type, as `["image/*"]` leaves out a PDF. The Editor now leaves these attachments out, in a gallery too. It also leaves out an attachment copied while it was still uploading in another Editor. That attachment showed a progress bar for ever, and never went into the value.
- Fixed Delete at the end of a gallery in the Editor, and Backspace at its start, with an image beyond it. Nothing happened. The image now joins the gallery, as in Lexxy, across the hidden line that the Editor keeps between them for the caret. An empty paragraph that the user left between them still stops the join.
- Fixed Safari's Live Text picking out words inside an image in the Editor, such as after the image was dragged or while it was uploading. The image itself can no longer be selected, as in Lexxy.
- Fixed the description of an image pasted into the Editor as a data address going missing, as in `<img src="data:image/png;base64,…" alt="Chancellor's office">`. The Editor stores such an image, as from Google Docs, as a file. The file went in without the description, and without the caption from a `<figcaption>`. It now keeps both, as an image at a web address does.
- Fixed `insertAttachment`, from `useEditor`, putting in an attachment of a type that the Editor's `permittedAttachmentTypes` leaves out, such as a PDF where it permits `["image/*"]`. Such an attachment now goes nowhere, and nothing says so, as with a file from the toolbar, a paste or a drop.
- Fixed an attachment given to `insertAttachment`, from `useEditor`, with an `upload` that is not the Editor's own, such as another Editor's. It showed a progress bar for ever, and never went into the value. It now goes nowhere, and nothing says so, as such an attachment pasted from another Editor does.
- Fixed a drag across a table's cells in the Editor, in WebKit on Linux. The drag lost the cell it started in, so a drag from the first cell to the third highlighted only the second and third. It now highlights every cell it passes over.
- Fixed a drag across a table's cells in the Editor losing its selection once the button was let go. The click that ends the drag put the caret where the press was. The cells now stay selected.
- Fixed a table or a divider inserted from the Editor's toolbar with the keyboard. Focus stays in the toolbar, and the caret stays on the line above, but the Editor acted as though the caret had moved past what was inserted. After Tab back to the document, Down went to the table's second row instead of its header row, and skipped a divider instead of selecting it. Down now acts from the line above, where the caret is.
- Fixed the Enter that confirms a word typed with an input method in Safari, as in Japanese. It saved and closed an attachment's caption or an image's description, and sent the instruction in EditorAIPrompt. It now only confirms the word.
- Fixed dictation with Dragon NaturallySpeaking in the Editor. A correction by voice changed the wrong words, or none, unless the caret and the words were both in the document's first stretch of text, before any new paragraph, line break or change of formatting. Deleting by voice, such as with "delete that", deleted nothing. The Editor now finds the words Dragon names anywhere in the document, as Dragon counts them, and deletes them when Dragon asks. A new line spoken into an Editor with `multiLine={false}` now goes in as a space. "Bold that" and Dragon's other formats no longer format an Editor with `richText={false}`.
- Fixed code blocks in a Markdown suggestion from EditorAI gaining a blank last line in the Editor once replaced. Markdown renderers end a code block's HTML with a newline, which the Editor read as a line of its own. The code block now ends with its last line of code, as pasted Markdown already did.
- Fixed closing punctuation in EditorPrompt. Only a comma chose the highlighted suggestion, so a full stop or an apostrophe after a name searched on, and found nothing. A comma, full stop, `!`, `?`, `;`, `:`, `)` or apostrophe now chooses the highlighted suggestion, and is typed straight after it, as in "Stanley Baldwin's". A comma no longer adds a space after itself. Punctuation that continues a suggestion searches on, as a full stop after "H" continues "H. H. Asquith". The prompt's own trigger, such as `:` for emoji, also searches on. Punctuation pressed with Control or Command chooses nothing, but punctuation typed with AltGr chooses.
- Fixed a comma typed in EditorPrompt before a service's `search` answers. It chose the suggestion highlighted for the earlier search, even one that did not match what was typed. A suggestion found for an earlier search is now chosen only if it matches what was typed.
- Fixed a comma typed in EditorPrompt with nothing to choose, such as when nothing matches, going missing. The menu now closes, and the comma is typed.
- Fixed curly apostrophes in EditorPrompt's search. A ’ or ‘, or the modifier letter apostrophe ʼ, now matches a straight apostrophe, and the other way round. A keyboard that makes quotes curly now finds a suggestion spelled with a straight one.
- Fixed EditorPrompt's menu running off the bottom of the window. It always opened below the caret, because it was placed before its suggestions gave it a height. It now opens above the caret when it would run off the window below and there is more room above, as Lexxy's does.
- Fixed emoticons such as :) in an EditorPrompt whose trigger is `:`. The `)` was searched for, so the space typed after it went missing. Punctuation typed straight after the trigger, other than a comma, now closes the menu and stays as typed, as in Lexxy.
- Fixed a possessive after EditorPrompt's search. The search runs on past the caret to the end of the word, and took in an `'s` there, so "Baldwin's" matched no one, and a chosen suggestion replaced the `'s` too. The search now stops before the `'s`, which stays after the suggestion, as in Lexxy.
- Fixed EditorPrompt's search for a trigger typed in front of a word. The menu offered every suggestion, and Enter replaced the word with the first. It now searches for the word straight away, as it does once the next key is typed.
- Fixed a space typed in EditorPrompt with nothing to choose, such as when nothing matches. The menu closed, but the space went missing, so the next word joined the search, as in "@Edentoo". The menu now closes, and the space is typed. Enter and Tab still only close the menu.
- Fixed EditorPrompt's menu staying open once focus left the document, such as for a press on the page around the Editor or in another field. The menu floated over the page, and the document still named its highlighted suggestion to screen readers. The menu now closes, as it does for Escape. A press on the menu still keeps it open.

## [0.7.0] - 2026-11-13

### Visual

- Changed EditorAISuggestion's panel where it turns back to the height it was leaving. The way back takes the share of the 300ms that the panel had already moved, not all of it. The browser shortens a transition that turns back, which Motion did not.

### Added

- Added `size` and `pageHeading` to EditorLabel, which is core's Label and takes its new props. `size` is `small`, `medium` or `large`, and `small` looks as the label did before. `pageHeading` puts the label in the page's `h1`, for a page that asks one question.

### Changed

- Changed EditorAISuggestion's panel, `.x-govuk-ui-editor-ai-panel`, to ease to its content's height with a CSS transition, not Motion. It no longer eases or clips its content as it first shows.

## [0.6.0] - 2026-11-09

### Fixed

- Fixed paragraphs in the Editor drawn indented, though the value keeps no indent. An item of a nested list made a paragraph, and pasted HTML, could give one. Paragraphs, headings and quotations are now drawn flush with the text.
- Fixed the Editor's link controls with the caret at the end of a link that has words after it. The toolbar showed no link there, and Mod K added a second link beside it. The link control, Mod K and the link's tools now act on the link the caret is at the end of.
- Fixed a triple press in a table cell in the Editor selecting nothing. It now selects the pressed line, such as a paragraph or a list item, as it does outside a table.
- Fixed pasted text that Markdown writes nothing for, such as an HTML comment or a link's reference, going missing in the Editor. It now goes in as the text it was.
- Fixed code blocks in the Editor gaining a blank last line. Markdown renderers end a code block's HTML with a newline, and so does pasted Markdown. The Editor read that newline as a line of its own. A code block that ended in a blank line also grew by a line each time the Editor read its own value back, such as from Source.
- Fixed Backspace in an empty list item between others in the Editor. It made the item an empty paragraph between two lists. It now removes the item, and puts the caret at the end of the item before.
- Fixed an image added in the last item of a list in the Editor's quotation going before the list. It now goes after the list. Added in an empty item, it no longer leaves an empty quotation after it.
- Fixed paragraphs pasted into a quotation in the Editor running together into one line. They now split the quotation's paragraph at the caret, as they do outside a quotation. A pasted list now stays whole there too.
- Fixed Enter and Backspace throwing an error in the Editor when a table's only row is empty. Either key now removes the table. Enter puts the caret at the start of the paragraph after it, if there is one. Otherwise, and after Backspace, the caret is in a new paragraph in the table's place.
- Fixed the Editor's Code and Quotation controls on a selection across a divider or an attachment. Code threw an error, and Quotation moved the divider below the quotation. Each now puts the lines on each side in a block of their own, and the divider stays where it was.

## [0.5.0] - 2026-10-20

### Changed

- Changed the Base UI peer dependency to `~1.8.0 || ~1.9.0`, from `~1.8.0`, so a service can install Base UI 1.9 too.
- Changed the Motion peer dependency to `^14.0.0`, from `~14.0.0`, so a service can install any Motion 14 from 14.0.0, such as the one another of its dependencies needs.

## [0.4.0] - 2026-10-14

### Breaking Changes

- Removed EditorAIPrompt's `submitLabel`, and EditorAISuggestion's `workingLabel`, `replaceLabel`, `discardLabel` and `closeLabel`. Their words are the Editor's labels `aiSend`, `aiWorking`, `aiReplace`, `aiDiscard` and `aiClose`, which the Editor's `labels` or a LabelsProvider's `editor` words give.

### Added

- Added EditorRoot, EditorLabel and EditorBox, the parts of an Editor, for an editor of your own, such as with a part of your own between its hint and its box. EditorRoot makes the editor and takes every prop of Editor's that is not the field's words or the box's. In a bound Field inside it, EditorLabel names the document, and EditorBox holds the toolbar and the document, with the count after it. Outside a bound Field, the label and the box share the editor's own id, so the document is still named. Editor is now built from them, and its markup does not change.
- Added `waiting` to `useEditor`, which says a form was stopped because files are still uploading, so a field of your own can say to wait, as Editor's does.
- Added the Editor's words to LabelsProvider, from x-govuk-ui, as `editor`. The Editor's own `labels` come first, then the nearest provider's, then its English defaults.
- Added the Editor's question and answer to FormSteps' Check your answers. The answer is the document's words, without its markup.
- Added the ability to put an EditorSeparator inside a component of your own, in an EditorToolbar. Each child of the toolbar is one item of its row. One that draws only keylines is a keyline, which the row never starts or ends on. One that draws controls, such as a group of your own, waits behind More whole.

### Changed

- Changed the shadow of the Editor's floating tools, and its AI toolbar's, to follow x-govuk-ui's `--x-govuk-ui-shadow-floating`. They look as they did.
- Changed the Editor's corners, and its AI toolbar's, to follow x-govuk-ui's tokens for corners, such as `--x-govuk-ui-radius-control`. They look as they did.
- Changed the Editor's `errorMessage` to take any React content, as every field's does.
- Changed the Editor's `count` label to take only the words it changes. The rest come from a LabelsProvider's `characterCount` words, which Textarea's count shares, then GOV.UK's.
- Changed the package's page on npm to link to the other four packages.

### Fixed

- Fixed EditorAIToolbar and EditorPrompt dropping a service's own `onMouseDown`, and EditorAIToolbar its `onKeyDown`. A service's handler now runs first, and calling `preventDefault` in it stops what the part would do.

## [0.3.0] - 2026-10-10

No changes of its own.

## [0.2.1] - 2026-10-09

### Changed

- Changed the Base UI and Motion peer dependencies from exact versions to patch ranges, `~1.8.0` and `~14.0.0`, so a service can take their patches without waiting for a release.

## [0.2.0] - 2026-10-09

### Changed

- Changed the package's description on npm.
- Changed the JSDoc and the bundled documentation to call the people who use a service users.

## [0.1.0] - 2026-10-09

First release.
