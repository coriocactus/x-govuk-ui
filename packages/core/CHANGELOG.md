# Changelog

All five x-govuk-ui packages are released together, at one version. A minor version, such as 0.3.0, can break what a service relies on. A patch version, such as 0.2.1, only fixes and adds. [Versions](https://github.com/coriocactus/x-govuk-ui#versions) says what counts as breaking.

## [Unreleased]

### Breaking Changes

- Removed `data-direction` from `.x-govuk-ui-inline-citation-source`. The box around it, `.x-govuk-ui-inline-citation-sources`, is new, and has `data-from` in its place. Where you style `[data-direction="next"]`, style `.x-govuk-ui-inline-citation-sources[data-from="end"]`, and `start` for `previous`.

### Visual

- Changed a Table's heading row, where its headings sort, to be as tall as one line of text, as a row of figures is. Each TableHead's sort button sat on a baseline of its own, which made the row 1 to 2 pixels taller, by browser. The labels and arrows look as they did, in the same places.
- Changed the glow of a SummaryListValue whose text changes to a box around the value's content, in every row. The box has 6 pixels of room on each side of the content. It has 4 pixels above and below, or 2 pixels in a stacked row, where the key is close above. The glow filled the value's cell, up to the lines between rows and to the actions. In a SummaryCard's first and last rows, that left a strip without the glow beside the title band and the card's lower edge. In a stacked row, the glow ran the row's whole width, with no room above or below. No text moves. `.x-govuk-ui-summary-list-value` is now as wide and as tall as its content. It was as wide as its column and as tall as its row. A child that takes its width from the value, such as one with `width: 100%`, no longer fills the column, and alone in a value it has no width. Set `width: auto` on the `.x-govuk-ui-summary-list-value` of a value that should fill its column.
- Changed DataTable's headings to sit in the middle of their row. They sat up to 1.25 pixels above it, by browser, and a numeric heading that sorts sat half a pixel above the others.
- Changed FormSteps' `card` layout, QuestionCard, Feedback and CookieBanner to fade from each stage to the next, such as a step, Feedback's form or CookieBanner's message. The old stage fades out over 150ms, a little upward and blurred, and takes no input meanwhile. The new stage fades in beneath it over 220ms, rising 3 pixels, while the box eases to the new height. Before, the new stage replaced the old in one frame. The new stage still takes focus at once. In a card, the list of answers leaves at once, and the stage that takes its place starts part shown.
- Changed the boxes that ease to the height of their content to start from rest and settle softly. They are a Form's Error summary, FormSteps' `card` layout, QuestionCard, Feedback and CookieBanner. A box now moves on the spring of `--x-govuk-ui-ease-glide`, over `--x-govuk-ui-duration-glide`. It covers half of the way in about 70ms and 95% in about 220ms. Before, it started at full speed and covered 60% of the way in its first three frames, so a tall change seemed to jump.
- Changed MessageRating's chosen thumb to fill from its middle, as CopyButton's tick arrives. The filled thumb fades in over 150ms and grows from half its size over 220ms, and a thumb taken back fades and shrinks the same way. Before, the thumb filled in one frame and grew to 1.3 times its size, then dipped below it.
- Changed Skeleton's band of light to cross at one pace, in 3.2 seconds. It eased across in 1.6 seconds, which put it at its fastest over the shapes. On a 1280 pixel window it now passes at 800 pixels a second, where it passed at about 2,450.
- Changed Stats to draw the keyline above a row across the whole width, when the row has fewer stats than the one above. The line stopped at the row's last stat, such as a third of the way across for one stat beneath three.
- Changed NavigationMenu to fade from one menu's links to the next while the panel is open. The new links come in 8 pixels from the side their trigger is on, over 220ms. The old links go out 4 pixels by the other side, over 150ms, and take no input meanwhile. Before, the links were replaced in one frame.
- Changed InlineCitation's card to fade from each source to the next, and to ease to the new source's height. The new source comes in 8 pixels from the side its arrow points to, as the old one goes out by the other side. Before, the old source went in one frame, and the card's height changed in one frame.

### Added

- Added `dismissible` to NotificationBanner and NotificationBannerRoot, so users can dismiss a banner. A dismissible banner has a × at the end of its bar, and follows a sideways drag, as a toast does. It lifts as it is dragged, and fades a little once letting go would dismiss it. It eases back if it is let go early. A finger drags it by anywhere but a control, and a mouse or pen by its bar, so users can still select the message's words. Dismissed, it fades away, and the content beneath moves up into its place. If it had focus, the element after it takes focus. A banner without `dismissible` looks and behaves as before.
- Added `open`, `defaultOpen` and `onOpenChange` to NotificationBanner and NotificationBannerRoot. A service can keep whether a banner shows, such as to remember that users dismissed it.
- Added NotificationBannerLabels, so a service can give a notification banner's words in its own language, such as Welsh. They are the default titles, `important` and `success`, and `dismiss`, which names the ×. A service gives them through NotificationBanner's new `labels`, or a LabelsProvider's `notificationBanner` words. The English defaults are `defaultNotificationBannerLabels`. A banner's `title` still comes before its label.
- Added NotificationBannerClose, the ×, for a banner composed from its parts.
- Added `.x-govuk-ui-notification-banner-container` and `.x-govuk-ui-notification-banner-close` to NotificationBanner's styling contract, with `data-closing` and `data-dragging` on the container.
- Added TableActions and TableAction, for a row's actions in a Table, such as View, Change or Remove. They are GOV.UK's link-style actions, as SummaryListActions and SummaryListAction are, with a line between several. A TableAction is a link when it has `href` or `render`, and a button when it has neither. Its `hiddenText` names the row for screen readers, as in "Change North East". A row with actions is exactly as tall as a row without. Each action sits on the line of the row's text, and its target is at least 24 pixels square. TableActions keeps its actions on one line at the row's end, so on a narrow screen the other columns wrap first. Use them in place of a Button in a TableCell. A Button made its row taller, sat below the row's text, and took the full width on a phone. A TableAction also works in a DataTable column's `cell` and in a GroupedTableRow's `cells`.

### Changed

- Changed Callout to look up a selector `anchor` again each time the page changes while it is open. The callout points at the first element that the selector names now. Before, it looked the selector up again only once the element it pointed at left the page. A selector can now follow a control into a popup and back, such as Source as it moves into the popup of the Editor's More.
- Changed Lightbox to fade away, with every photo in it, when it closes before the photo showing has arrived, as when the arrow keys are held down. A photo has arrived once it has less than half its slide to go. Before, the photo was sent to its thumbnail from wherever it was, and crossed the page at its full size. When the photo showing does go back, the photos still sliding away now fade out in 150ms. The viewer has `data-fading` while it fades away.
- Changed Feedback and CookieBanner to draw each stage in a `div` of its own, with no class, which stays on the page for the 150ms the stage takes to fade out. A selector that reaches a stage as the child of the element around it no longer matches, and both stages are on the page for those 150ms.

### Fixed

- Fixed parts that follow the writing direction taking it from `lang` instead of `dir`. On a page with `dir="rtl"` and `lang="en"`, InsetText's bar sat on the left. Toasts at a ToastProvider `position` of `bottom-start` showed on the left too. Bubble, BubbleGroup and ConversationMessage put a bubble's tail on the wrong side. The line that counts down a toast's or a Callout's time shrank the wrong way. Each part now follows `dir`, including an element's own `dir`.
- Fixed a sortable TableHead leaving its arrows behind when its label wraps. The arrows sat in the middle of the heading's box, between its lines and as far as 58 pixels from the label. They now stay on the line of the word beside them, after the last word, or before the first in a numeric heading. The arrows are in the new `.x-govuk-ui-table-sort-arrows`, and `.x-govuk-ui-table-sort` is no longer a flex box, so a `gap` set on it no longer spaces them.
- Fixed a Callout's arrow being hidden when it points at a control in a Popover, or on another floating surface, that opened after it. The callout now sits above the surface.
- Fixed NotificationBanner and NotificationBannerRoot dropping a service's `tabIndex`, `aria-labelledby` and `data-sound-enter`. The banner set its own after them. An important banner could not take `tabIndex={-1}`, to be given focus. A banner could not be named by another heading, or arrive with another sound. A service's own now win. Without them, a banner is still named by its title. A success banner still takes `tabIndex` -1 and plays the success sound.
- Fixed a Form's Error summary drawing over what is beneath it for a frame or two as it opened, such as a page's heading and the first field. A step of FormSteps' `card` layout, and so of QuestionCard, drew over the card's footer the same way when it was taller than the step before. The box that eases to the new height now clips its content from the frame the content comes.
- Fixed Feedback showing the middle of its form for a frame as the form opened. The field that takes focus scrolled the band to itself, while the band was still as tall as the question.
- Fixed FormSteps' `card` layout, and so QuestionCard, cutting a question short while an error message or a follow-up question eased open in it. The card stayed at its old height for about 100ms, then eased to the new one for 200ms more, and clipped the fields at its foot meanwhile. The card now keeps to its content's height at each frame, to a part of a pixel, and closes with it the same way. Feedback, CookieBanner and a Form's Error summary follow their content likewise.
- Fixed FormSteps, and so QuestionCard, taking input while a step's `onContinue` or the form's `onComplete` ran. Users could change an answer after it was sent, and the list of answers then showed the changed one. Skip called `onComplete` a second time, without the step's answers, and Back left the step. The steps now take no input until it has run, and look as they did. Skip and a card's Back are disabled meanwhile, and `skip` and `back` from `useFormSteps` do nothing.
- Fixed Lightbox's photo landing beside its thumbnail when the viewer closed straight after moving between photos. The gallery behind was still scrolling to the photo's place, and carried the place on after the photo had set off for it. The gallery now follows each photo at once, behind the veil.
- Fixed Stats keeping its keylines and its indent on the left on a page written right to left. The first column had a keyline beside it, and its words did not line up with the headline. Both now follow the writing direction.
- Fixed a faint line above Stats' first row on a display scaled by part of a whole, such as 1.25 or 1.5.
- Fixed Lightbox sending the wrong photo back to a thumbnail. A photo that came back while it was sliding away, as when the arrow keys go back and forth or round the gallery, was not taken for the photo showing. When the viewer then closed, the photo that had been arriving went to the other's thumbnail, at the wrong size.
- Fixed Lightbox's photo landing off its thumbnail, and too large, when the viewer closed while the photo was still on its way out to its place.
- Fixed Lightbox holding the photo it had opened in its place when users moved on before the photo had arrived. The next photo slid in over it, and it then left in one jump, up to 355ms after the key. It now slides away at once, still growing.
- Fixed Lightbox's photo stalling on its way to and from its thumbnail while the page was busy, such as for about 80ms as the page makes its first sound. The photo's movement now runs on the browser's compositor, apart from its corners and shadow.

## [0.8.0] - 2026-11-29

### Visual

- Changed Radios and Checkboxes so that a closed follow-up question, from a Radio's or Checkbox's `conditional` or a ChoiceConditional, takes no space. Each one added the space between two answers, 8px or 12px when small. The answer before it sat further from the next answer than the others did, and a follow-up after the last answer left that space beneath the list. An open follow-up question sits where it did.
- Changed the tick of a ticked checklist item in Prose, and so in Rich text, to sit in the middle of its box, drawn as Checkboxes draws its tick. It sat low and to the left of the box's middle.

### Added

- Added `style` to RichTextPartProps, with the element's colours as React takes a style. Only inline code has colours, as the Editor writes them on `<code>`. A part for `code` can therefore draw them, and can still spread `attributes` onto an element, which holds no `style`.

### Changed

- Changed Form's `onSubmit` to type its event as React's `SubmitEvent<HTMLFormElement>`, the name React's types now give a form's submit event. They mark `FormEvent` as deprecated. A handler that takes a `FormEvent` still type-checks.

### Fixed

- Fixed Rich text dropping colours in notations other than a hex, a name, rgb() and hsl(), such as `var()`, `oklch()`, `color-mix()` or an hsl() with `deg`. A service can give the Editor colours in any of them. Rich text now keeps a colour in any notation that can only be read as one colour: it holds no quote, backslash, `!` or comment, its brackets balance, and it loads nothing.
- Fixed Rich text dropping the colours of inline code. The Editor writes them on the code, as in `<code style="background-color: #ffee80">`. Rich text now keeps a colour and a background colour on `<code>`, as it does on `<mark>` and `<span>`. A code block is still coloured only by its syntax.
- Fixed Chat input sending the message on the Enter that confirms a word typed with an input method in Safari, as in Japanese. That Enter now only confirms the word.
- Fixed Tree select's search moving focus into the tree on the Enter that confirms a word typed with an input method in Safari, as in Japanese. That Enter now only confirms the word, and focus stays in the search.
- Fixed Tree taking the keys of a field in a TreeItem, such as an input or a select that a service puts in its `children` or `badge`. Letters moved focus to a node whose label starts with them, Space and Enter chose the item, and the arrow keys moved focus. A press on the field chose the item too, as did the click that Space makes on a checkbox. The field now keeps its own keys and presses. Keys on the item itself work as before. The tree in Tree select's popup is fixed too.

## [0.7.0] - 2026-11-13

### Breaking Changes

- Removed `page` from `PaginationLabels`, and added `previousPage` and `nextPage`. Each is the whole name that screen readers hear for its link, by default "Previous page" and "Next page", so a language can put the words in its own order. Pagination no longer makes the name by joining `previous` or `next` to `page`. Where you gave `page`, give `previousPage` and `nextPage`, such as "Tudalen flaenorol" and "Tudalen nesaf".
- Changed `align` on PopoverContent, MenuContent, HoverCardContent, CalloutContent and a `TourStep` to take `"centre"` in place of `"center"`, as Inline's and Stats' `align` do. Where you give `align="center"` to one of them, give `align="centre"`.
- Changed ToastProvider's `position` to take `"top-centre"` and `"bottom-centre"` in place of `"top-center"` and `"bottom-center"`, as the overlays' `align` takes `"centre"`. `toastPositions` lists the new values. Where you give `position="top-center"` or `position="bottom-center"`, give `position="top-centre"` or `position="bottom-centre"`. The toasts' viewport has the attribute `data-align="centre"` in place of `data-align="center"`, which is part of its styling contract. Where your styles match `.x-govuk-ui-toast-viewport[data-align="center"]`, match `[data-align="centre"]`.
- Renamed ResizableHandle's `onValueCommit` to `onValueCommitted`, the name Slider gives the same thing. Where you give `onValueCommit`, give `onValueCommitted`.
- Changed `StandardSchema`'s result to the one the Standard Schema specification gives. A schema of your own must return `{ value }` when the answers pass, where it could return `{}`. Schemas from Zod, Valibot and ArkType already do.
- Changed ScrollArea's viewport to a plain element. It was a Motion element with `layoutScroll`, so Motion's layout animations inside the area allowed for the distance scrolled. Where you animate layout with Motion inside a ScrollArea, with `layout` or `layoutId`, give the area the new `viewportRender={<motion.div layoutScroll />}`. SidePanelBody takes it too. The other parts that scroll in a ScrollArea of their own, such as Sidebar, Board and Table, do not. MessageScroller and Conversation give it to their own log, for the Bubbles in it.

### Visual

- Changed ErrorMessage where it turns back, such as a message that shows again while it closes. The way back takes the share of the 220ms that the message had already moved, not all of it. The browser shortens a transition that turns back, which Motion did not.
- Changed the box that eases to its content's height, in Form, FormSteps, Feedback and CookieBanner, where it turns back to the height it was leaving. The way back takes a share of the 300ms, as ErrorMessage's does.
- Changed the bar under ServiceNavigationItem's current section, `.x-govuk-ui-service-navigation-bar`, to stay on its section when a render moves the section, such as when the service's name grows. It glided after the section, which was already in its new place. The bar still glides from one section to the next.
- Changed the fill behind Pagination's current page, `.x-govuk-ui-pagination-fill`, to stay on its number when a render moves the number, such as when `pageCount` changes. It glided after the number, which was already in its new place. The fill still glides from one number to the next.
- Changed the highlight behind a pressed ToggleGroupItem, `.x-govuk-ui-toggle-indicator`, to stay on its item when a render moves or resizes the item, such as when the group's `size` changes. It glided there after the item had changed. The highlight still glides from one item to the next.

### Added

- Added `sort`, `defaultSort` and `onSortChange` to DataTable, and the type `DataTableSort`, so a service can keep the table's sort. A `DataTableSort` names a column by its `id` and gives a direction, and `null` is no sort. The table still orders only the rows it is given. A service that shows one page of a longer list orders the whole list itself, by the sort that `onSortChange` gives, and passes that page.
- Added `answers` to the check that `validateWith` returns. It gives the answers as the schema types them, such as a number the schema makes from an input's text, so `onSubmit` need not read and parse the `FormData` again. It reads the `FormData` as the check does, with the same `lists`. It throws a `TypeError` when an answer needs fixing, so check the answers first, as a Form does before it calls `onSubmit`.
- Added `SchemaCheck`, the type of the check that `validateWith` returns. `StandardSchema` now takes the schema's output as a type parameter, `unknown` by default, and `validateWith` infers it from the schema.
- Added `size` and `pageHeading` to Label, as FieldsetLegend has them. `size` is `small`, `medium` or `large`, at FieldsetLegend's sizes, so a question that one field asks looks like a question that a group asks. A medium or large label has the class `x-govuk-ui-label--medium` or `x-govuk-ui-label--large`. A small label looks as a label did before, and has no class for its size. `pageHeading` puts the label in the page's `h1`, for a page that asks one question, so you write the question once. The `h1` has the class `x-govuk-ui-label-heading`, and the label still takes the part's props. SliderLabel is a Label, so it takes both props too.
- Added `labelSize` and `pageHeading` to Input, Textarea and Select, which pass them to their Label, as Fieldset passes `legendSize` and `pageHeading` to its legend. For another field, such as a Tree, compose a Field with a Label and the field's control.
- Added `labelSize` and `pageHeading` to FileUpload, Combobox, MultiSelect, TreeSelect and InputOTP, which pass them to their Label, as Input does. A field with neither prop has the markup it had before.
- Added the label in its `h1` to the questions that FormSteps sizes. On a page, a step with no title shows its first question at 24 pixels, whatever its `labelSize`, as it does a legend, whatever its `legendSize`. When the step shows, the `h1` takes focus, with no outline.
- Added Heading, a heading at GOV.UK's sizes, for a page or a section of it. `level`, from 1 to 6, sets its element, and `size` is `small`, `medium`, `large` or `extra-large`. Left out, the size follows the level, as GOV.UK advises: large for level 1, medium for level 2 and small below that. It has no margin, so the box it sits in spaces it. Among a Form's fields, and above the answers in a FormSteps, a large Heading keeps GOV.UK's 30 pixels beneath it.
- Added each part's own props to the documentation records in `dist/lib/docs`, which the MCP server reads. Each part in a record's `parts` has `props`, read from the part's types, and `propsType`, the exported type of its props. Each prop has its `name`, its `type`, whether it is `required`, its `default` where the part gives one, and its JSDoc as `doc`. Props that a part takes from React's or Base UI's types are left out.
- Added `functions`, `types` and `words` to each record. `functions` gives the hooks, functions and constants that go with the component, each with its type and its JSDoc. `types` gives the exported types that go with it, such as a Data table's `DataTableColumn`. An interface or a type literal has its `members`, and any other type is written out as `type`. `words` gives the words the component writes, by their key in a LabelsProvider's `labels`, with their type and each word's English default.
- Added `functions` to the records' `index.json`, for the hooks, functions and constants that belong to no one component, such as `useLocale`. Its `usage` lists them, with the components and the types that are on no component's page, such as LabelsProvider with its props, and says what LabelsProvider does.
- Added `unstyled` to a record's `styling`, which names the component's parts that have no class, such as Dialog.
- Added ResizableHandle to Tiles' record, MessageAction to Conversation's, MoreIcon to Sidebar's, and GOVUKLockup and GOVUKCrown to Header's. Each is a part there, with its props, and its classes are in the record's `styling`. No record had them. A part has `package` where it comes from another package than its component, as ResizableHandle comes from `x-govuk-ui`.

### Changed

- Changed a record's `props` in `dist/lib/docs` to the own props of the component's own export, as that part's `props` gives them. They were written by hand, and listed parts, hooks and custom properties among the props. A prop no longer has `note`, and has `default` only where the part gives one.
- Changed `usage` in `dist/lib/docs/index.json`, which the MCP server's `get_usage` gives, to name `Labels` and `ComponentLabels` without writing them out. It listed all 74 maps of words twice, and is 8 KB where it was 16 KB. Each component's record gives its own words. A type that TypeScript writes in more than 200 characters now has its name and the first sentence of its JSDoc there.
- Changed Sound's record in `dist/lib/docs` to give `SoundCue` among its `types`. `usage` no longer lists it.
- Changed ServicePage, Form, Fieldset, Input, Textarea, Select, Radios, Checkboxes, DateInput, Table, SummaryList, ErrorSummary and Button to load none of Motion. A page built from them had 151 KB of Motion's code, minified, and is 51 KB smaller gzipped. Motion is still a peer dependency, and the parts that need its presence, layout or drag, such as Toast, Conversation and Timeline, load it as before.
- Changed ErrorMessage to open and close with CSS transitions, not Motion. Its box, `.x-govuk-ui-error-container`, is now a grid with one row, and no longer has its height and opacity as inline styles. The box has `data-opened` when it opened after its field first rendered, and `data-closing` while it closes.
- Changed the box that eases to its content's height, in Form, FormSteps, Feedback and CookieBanner, to ease with a CSS transition, not Motion. The box, `.x-govuk-ui-auto-height`, no longer eases or clips its content as it first shows.
- Changed Radios' dot, and the dials of DateInput and TimeInput, to ease by the library's own code, not Motion's.
- Changed ServiceNavigation and ServiceNavigationItem to load none of Motion. The current section's bar glides to the next section by a transform that the browser runs, over the same time and on the same curve. The bar is a plain `span`, and no longer has `transform`, `transform-origin` and `opacity` as inline styles.
- Changed Pagination to load none of Motion. The current page's fill glides to the new number by a transform that the browser runs, over the same time and on the same curve. The fill is a plain `span`, and no longer has `transform`, `transform-origin` and `opacity` as inline styles.
- Changed ToggleGroup, ToggleGroupItem and TimeInput to load none of Motion. The pressed item's highlight glides to the next item by a transform that the browser runs, over the same time and on the same curve. The highlight is a plain `span`, and no longer has `transform`, `transform-origin` and `opacity` as inline styles.

### Fixed

- Fixed `validateWith` failing when server code calls it, such as a Next.js server action or server component, with "Attempted to call validateWith() from the server but validateWith is on the client". A service can now check its answers again on its server, with the schema its Form checks them with.
- Fixed a record's `export` in `dist/lib/docs` for Dialog, Sheet, Popover, Callout, Hover card, Command menu, Dropdown menu, Context menu and Input OTP. It named another part, such as `DialogTrigger`, because the records left out a part with no class, such as Dialog. Each record's `parts` now has them.
- Fixed the highlight behind a pressed ToggleGroupItem covering the item's focus colour. It covered the yellow of a pressed item with keyboard focus until it first glided, and again during each glide. Motion set an inline `opacity` on the highlight. The stylesheet's rule that hides the highlight under focus now applies.

## [0.6.0] - 2026-11-09

### Breaking Changes

- Removed Sidebar's `animations` prop, with `sidebarAnimations` and `SidebarAnimation`. Every movement of the Sidebar now runs, unless users prefer reduced motion. Remove `animations` from your Sidebar. The sidebar no longer has a `data-animate` attribute, so select its parts by their classes.
- Removed `storageKey` and `storage` from FormSteps, and `storageKey` from QuestionCard. They kept users' answers in the browser, where the next person to use the device can read them. To let users continue where they left off, keep their answers on your server, such as from `useFormSteps().data()` in a Save and come back later button, with the step and the steps they settled. Give them back as `defaultValues`, `defaultStep` and `defaultSettled`.

### Visual

- Changed DataTable to fill its width. Where the table has more room than its columns' widths add up to, each column takes a share of the rest, in proportion to its `width`, instead of the room being left empty beside the last column. A column users resize keeps the width they give it, and double-clicking its edge returns it to its width and its share.
- Changed Timeline's events that leave the list, such as when it starts again, to fade out as they close, so their words are not seen cut short. The events that stay take the ends of the rail at once, so no stretch of rail reaches into the space a leaving event gives up.
- Changed Timeline's blue dashes between a highlighted event and one that is not. They run the whole way between the two ticks, not half of it, so the change of colour falls at no point between them. They no longer need a browser that has `round()`.
- Changed SidebarCustomise's rows to slide their pin and name in on the glide that the sidebar's highlight takes, which moves at once and settles softly, in place of a slower curve that started softly. The rows now answer the pointer as the rest of the sidebar does.
- Changed DataTable so it can be shorter than its rows. Given less height, as a flex item with `min-height: 0` in a column that fills the window, it takes what it is given and its rows scroll within it, under its headings and above its foot, so the page need not scroll.

### Added

- Added `defaultValues` to FormSteps and QuestionCard. It gives the fields their answers to start with, by the names they send under, as Form's does.
- Added `defaultSettled` to FormSteps and QuestionCard, and `answered` and `skipped` to what `useFormSteps` gives. A service that keeps users' progress gives back the steps they answered and skipped. Check your answers then lists a skipped step as skipped, not as not answered, and Change comes back to Check your answers, as it did before users left.
- Added Tree, which lets users choose one item from a hierarchy, such as a letter within its folder. It is a field, built from a Label with `htmlFor={null}`, a Hint, an ErrorMessage and TreeControl, the tree on its own. It takes its nodes as `items`, each a `TreeNode` with a `value`, a `label` and optionally a `description`, `disabled` and `children`. Its `children` function draws each node as a TreeItem, which takes an `icon` and a `badge`. The arrow keys, Home, End, an asterisk and typing move through it, as WAI-ARIA's tree view pattern says. `value` is the chosen node and `expanded` the open branches. By default, users choose only leaves, and pressing a branch opens it, so each row does one thing. `choose="any"` lets users choose a branch too, with its chevron to open it. `search` shows only the nodes that match, with the matching text in bold, and `filter` decides what matches.
- Added TreeSelect, a field that looks like a Select, whose popup shows a Tree to choose from. A tree of more than eight nodes has a search field above it. TreeSelectControl is its button and popup on their own.
- Added `treeBranches`, which lists every branch of a tree's nodes, such as to open them all through Tree's `expanded`.
- Added the `tree` and `treeSelect` maps of words to LabelsProvider, with their defaults in `defaultTreeLabels` and `defaultTreeSelectLabels`.
- Added `--x-govuk-ui-ease-glide` and `--x-govuk-ui-duration-glide`, the glide that the Sidebar's highlight takes, which moves at once and settles softly, for a part's own CSS.
- Added Board, BoardColumn and BoardCard, which show things in stages, such as companies being onboarded, as columns of cards, which scroll sideways in a Scroll area where there are more than fit. The board fills the height its container gives it, with each stage scrolling its own cards and the scrollbar at its foot, or, in a page that flows, is as tall as its tallest stage. Each stage's cards are in the service's order. Each card has a menu that moves it up or down its stage, or to another stage, from the keyboard, a pointer or a touch screen alike, so moving needs no drag. A mouse or pen can also drag a card to another place, in its stage or another, and a finger once it has held the card for a moment. As it is dragged, the cards make way for it where it would drop, and `onMove` hears the card it goes before. Once the card is in its new place, screen readers hear where it went, and a card moved from its menu takes focus there, so a move that fails says nothing.
- Added SelectionBar, which offers what to do with the rows users have chosen, in a bar that rises while any are chosen. Given to a DataTable as its `selectionBar`, it floats over the rows, just above the foot. Elsewhere, it takes its room after the list it follows, and stays at the foot of the scrolling area as the list scrolls beneath it. Either way, a control that takes focus from the keyboard scrolls clear of it. It says how many, and screen readers hear the count as it changes. It never takes focus as it appears, and if it goes while it has focus, focus goes back to where it was before.
- Added `selectionBar` to DataTable, for a SelectionBar that acts on the chosen rows. It floats over the rows, just above the foot, so the count and the figures stay in view. While it shows, the rows leave room for it beneath the last one, so nothing moves as it comes and goes. A table that shows every row grows by that room instead, so it still shows every row. In a page that scrolls past the table's foot, the bar stays at the foot of the page's scrolling area.
- Added SplitButton and SplitButtonTrigger, a Button joined to a chevron that opens a Dropdown menu of other ways to do the same thing, such as Save as a new view beside Update this view.
- Added ChangeSummary and ChangeSummaryItem, which show what a change to a record changed, together on a tinted panel: each value's name, then what it was, in the muted colour, an arrow, and what it is now, in bold. Screen readers hear each as Owner, changed from one value to another. It suits a record's history in a Timeline.
- Added SidePanel, a panel beside the work, such as an assistant or notes, which stays open while users move around the work. A handle resizes it with a drag or the arrow keys. Closed, it slides away out of reach, by a transform, as the work takes its space at once, so the work lays out once, not at every frame of the slide. Where its SidePanelLayout has no room for it beside the work, it opens as a Sheet when users open it. SidePanelProvider keeps whether it is open, reports every opening and closing to `onOpenChange`, as a sheet too, and keeps its width between visits with a `storageKey`. Its `id` names the panel. SidePanelHeader, SidePanelTitle and SidePanelClose head it, SidePanelBody stacks its content a surface's space apart, as DialogContent does, and scrolls it in a Scroll area beneath the head, SidePanelTrigger opens it and takes focus back as it closes, and useSidePanel opens and closes it from anywhere inside its provider.
- Added RecordChip and RecordChipGroup. A RecordChip names one thing, such as a company or a person, as a pill with its avatar or logo, and links to it when given `href` or `render`. Its avatar is hidden from screen readers, so the chip is named once, by its label. Around an organisation's square Avatar, its corners follow the avatar's. A RecordChipGroup lists chips, wrapping as it needs, and counts any more in a last chip.
- Added RelativeTime, which writes a time as its distance from now, such as 3 days ago or in 2 hours, and keeps itself up to date on one clock for the whole page. The exact time shows under the pointer only, so where users must know it, such as a deadline, write it too. Rendered on a server, it writes the date in UTC until the page is hydrated, because a server cannot know the time where the page is read.
- Added `shape="square"` to Avatar, for an organisation, such as a company. Its corners are a control's, from `--x-govuk-ui-radius-control`, so it reads apart from a person's circle. In an AvatarGroup of square avatars, the count is square too.

### Changed

- Changed SoundScope to play a cue for a press on an element with the treeitem role, as it does for an option. An element's own `data-sound` names its cue.

### Fixed

- Fixed DataTable so a row that takes focus from the keyboard scrolls clear of the headings and the foot. It used to rest beneath them, hidden, where they stick over the rows.
- Fixed ErrorSummaryItem's link to a group of controls, such as a tree. It now focuses the first control in the group that Tab reaches, and passes over a control out of the tab order, such as a button with `tabindex="-1"`.
- Fixed Form running `onSubmit` again when sent while the last `onSubmit` still runs, such as when users press Enter twice. A form sent meanwhile now sends nothing.

## [0.5.0] - 2026-10-20

### Breaking Changes

- Renamed GovukCrown, GovukLockup and GovukMarkProps to GOVUKCrown, GOVUKLockup and GOVUKMarkProps, so the names write GOV.UK in capitals, as GOV.UK does. Import them by their new names.
- Removed LetteredChoices and NumberedChoices, which were Choices with their markers set. Use Choices with `markers="letters"` or `markers="numbers"`.
- Removed GovukWordmark, which no part of the library used. Use GOVUKLockup, which shows the wordmark beside the crown, as GOV.UK's header does.
- Changed Timeline to draw a box around its list, so a TimelineMore can sit beneath the list and outside it. The box has the class `.x-govuk-ui-timeline`, which was the list's, and takes Timeline's `className` and `style`. The list is now `.x-govuk-ui-timeline-list`, and takes every other prop, including `ref`. Select the list and its events by their classes, such as `.x-govuk-ui-timeline-item`, not as children of `.x-govuk-ui-timeline`.
- Changed SidebarInput's `style` to go on its box, `.x-govuk-ui-sidebar-input`, beside its `className`, as Combobox's do. It went on the field. Every other prop, including data attributes, still goes on the field. Style the field from your own stylesheet, through your `className`, such as `.my-search input`.
- Changed TimelineItem to write when and by whom in one paragraph, `.x-govuk-ui-timeline-meta`. The date, `.x-govuk-ui-timeline-date`, is now its `time` element, and who did it, `.x-govuk-ui-timeline-by`, is a `span`. Each was a paragraph of its own. Select each by its class, not its element. Its title, `.x-govuk-ui-timeline-title`, is now as wide as its words, where it was as wide as the event. Give it `width: auto` for the full width, such as for a background of your own.
- Changed MainWrapper, GridColumn, DialogContent, SheetContent and TabsPanel to stack their parts as a Stack does. Each is now a flex column with the class `.x-govuk-ui-stack`, and sets the space between its parts. A ServicePage's content is in a GridColumn, so it stacks too. MainWrapper and GridColumn keep `--x-govuk-ui-space-page` between them, which is 20 pixels on a phone and 30 from tablet width. The others keep `--x-govuk-ui-space-surface`, which is 20 pixels. To move to it:
  - Put running text that sits loose in one of them in a paragraph or in Prose. Loose text and a link in it would each take a line of their own.
  - Remove margins of your own between their parts, which now add to the space. Set `--x-govuk-ui-stack-gap` on the box for other space.
  - Check a `.x-govuk-ui-stack` selector of your own, which now reaches these boxes too.
  - Put parts that must keep normal flow in an element of your own inside the box.
  - Put a `form` of your own in a Dialog or a Sheet as a Stack, as `<Stack gap={4} render={<form />}>`, or use a Form. Otherwise its parts touch, because the box spaces only its own parts.
- Removed the margins of BackLink, Breadcrumbs, NotificationBanner, Panel, Pagination, ErrorSummary, SummaryCard and Table's scroll box, `.x-govuk-ui-table-scroll`. The box each sits in now spaces it. Put them in a box that stacks its parts, such as a GridColumn or a Stack. A BackLink or Breadcrumbs directly in Page's `beforeContent` keeps GOV.UK's 15 pixels above and below it, and a Form keeps its gap beneath its ErrorSummary.
- Changed Separator's `spacing` to `none` by default, so the box it sits in spaces it. Give `spacing="medium"` for GOV.UK's section break spacing as before. In a box that stacks its parts, it adds to the box's space.
- Added `highlighted` and `more` to TimelineLabels. An object of your own typed as TimelineLabels needs both, or type it as `Partial<TimelineLabels>`, as `labels` and a LabelsProvider take it.
- Removed `--x-govuk-ui-timeline-knob`, because an event no longer has a knob, and `--x-govuk-ui-timeline-rail`, because Timeline no longer measures its rail. Remove any you set. `--x-govuk-ui-timeline-highlight` sets the colour of highlighted events.

### Visual

- Changed SidebarInput to have as much room above its field as below, 10 pixels each, so it sits clear of a header of its own colour, such as an inverse one. Its box is 56 pixels tall, or 60 in the sheet, where it was 48 and 52.
- Changed Calendar to fit a phone 320 pixels wide, the narrowest that WCAG asks a page to work on. On a screen narrower than 336 pixels, its days are 38 pixels, not 40, and its padding is 8 pixels, not 12.
- Changed Timeline's events to branch off the rail with a tick as thick as the rail, in place of a ring with a line. The rail and its ticks are the same light grey, where each ring was the darker grey of `--x-govuk-ui-muted`, and a highlighted event's tick is brand blue. With no event given `highlighted`, the latest is highlighted, so blue dashes run on down the rail beneath its tick. Each event's words start 32 pixels from the timeline's edge, where they started at 38. In forced colours, highlighted events take the system's highlight colour.
- Changed MainWrapper and GridColumn to space their parts 20 pixels apart on a phone and 30 from tablet width, in place of their parts' own margins. A heading below the first level keeps 20 pixels beneath it.
- Changed DialogContent's title, description, content and buttons to be 20 pixels apart. Its description was 12 pixels beneath its title, and its buttons 24 pixels beneath what was above them.
- Changed SheetContent's content to start 20 pixels beneath its description, where it was 24. Its buttons now sit at least 20 pixels beneath its content, where they had 24 pixels of padding above them.
- Changed TabsPanel's parts to be 20 pixels apart. Each kept its own margin before.
- Changed SidebarCustomise's groups to sit 20 pixels beneath its description, where they sat 42. The bar with its Done and Reset buttons stays at the sheet's foot, at least 20 pixels beneath the groups, where it was at least 8.
- Changed Form to leave out the margins of a heading or a paragraph of your own among its fields, so the Form's gap alone spaces them. A heading below the first level keeps 20 pixels beneath it, as GOV.UK's medium heading does. An ErrorSummary in a Form is now the Form's gap above its fields, 20 pixels on a phone and 30 from tablet width, where it was 16.
- Changed TimelineItem to write the date and who did it on one line, the date first, such as 12 March 2026 at 2:05pm by the Passport Office. Its description is 19 pixels, GOV.UK's body size, where it was 17, and its paragraphs are 10 pixels apart, where they were 8. The space beneath each event is 30 pixels, where it was 26.
- Changed the Back link that FormSteps draws on a page to sit at the top of the FormSteps, where it had 15 pixels above it. The box that FormSteps sits in spaces it from what is above. The link keeps 20 pixels beneath it.

### Added

- Added Stack and Inline, which set parts one beneath another and side by side, spaced by GOV.UK's spacing scale, from `gap={0}` to `gap={9}`, which are 0 to 60 pixels. A Stack's default is 30 pixels, the space between a form's fields. In an Inline, a field shrinks to the room its button leaves. Each leaves out its parts' outer margins. In a Stack, a part that sits in a line of text, such as a Tag or a Button, keeps its own width, and a heading below the first level keeps 20 pixels beneath it where the gap is larger, as GOV.UK's medium heading does. `render` makes either one another element, such as a `form`.
- Added `--x-govuk-ui-space-page` and `--x-govuk-ui-space-surface`, the space between a page's parts and between the parts in a surface, such as a dialog. Added `--x-govuk-ui-stack-gap`, which sets the space in any box that stacks its parts.
- Added `formatDate` and `formatTime`, which write a date and a time apart, as GOV.UK writes them, such as 29 September 2026 and 10:02am. `formatDateTime` writes both, as before.
- Added `highlighted` to TimelineItem, which highlights an event in brand blue, such as one that is new since users last looked. The rail between highlighted events next to each other is brand blue too. Where they meet an event that is not, blue dashes run on over the grey for about half the way to its tick, and end with a whole dash. Once any event is given `highlighted`, only the events marked `true` are highlighted. With none given it, the latest is highlighted, as before. Screen readers hear the `highlighted` label before each marked event's heading. It is New by default. `--x-govuk-ui-timeline-highlight` changes the colour.
- Added TimelineMore, a button at the foot of a Timeline for earlier events. The service adds them beneath the others in its `onClick`, and sets `loading` while they load. The button keeps focus while they load. Focus then moves to the first earlier event, unless users have moved it elsewhere. Its words are the `more` label, Show earlier events by default.

### Changed

- Changed SidebarText to take its place last in SidebarContent too, at the foot of the rows, where it lines up with the groups' labels. In a sidebar that narrows to its icons, it keeps its width there as it does in SidebarHeader and SidebarFooter, so its words do not reflow.
- Changed Timeline to open events added beneath the others quietly. Only an event that arrives above the others draws out its tick and plays the notification sound.
- Changed the Base UI peer dependency to `~1.8.0 || ~1.9.0`, from `~1.8.0`, so a service can install Base UI 1.9 too.
- Changed the Motion peer dependency to `^14.0.0`, from `~14.0.0`, so a service can install any Motion 14 from 14.0.0, such as the one another of its dependencies needs.

### Fixed

- Fixed Timeline dropping an `aria-label` given in place of `label`.
- Fixed a Form's ErrorSummary losing 8 pixels of the space beneath it.

## [0.4.0] - 2026-10-14

### Breaking Changes

- Moved the Panel that says FormSteps' answers are sent out of `.x-govuk-ui-form-steps-review`, to the start of `.x-govuk-ui-form-steps-body`, above every list of the answers. Select it as `.x-govuk-ui-form-steps-body > .x-govuk-ui-panel`.
- Changed CommandMenu's empty state, `.x-govuk-ui-command-menu-empty`, from a paragraph to a `div`, so it can hold an empty state of a service's own. Select it by its class, not its element.
- Changed FileUpload's `list` to a boolean, which leaves its list of files out when it is false. It was the input's `list` attribute, which a file input does not use. Remove any `list` you gave it.
- Changed FormSteps' Check your answers heading, `.x-govuk-ui-form-steps-review-title`, from an `h2` to an `h1` on a page, and the title of the Panel that says the answers are sent from an `h2` to an `h1`. Select each by its class, not its element.
- Renamed the classes of five components to start with the component's name, as every other component's do, so a class says which component it belongs to:
  - Command menu's `x-govuk-ui-command-*` classes are now `x-govuk-ui-command-menu-*`, such as `x-govuk-ui-command-menu-item`.
  - Navigation menu's `x-govuk-ui-navigation` and `x-govuk-ui-navigation-*` are now `x-govuk-ui-navigation-menu` and `x-govuk-ui-navigation-menu-*`.
  - Inline citation's `x-govuk-ui-citation` and `x-govuk-ui-citation-*` are now `x-govuk-ui-inline-citation` and `x-govuk-ui-inline-citation-*`.
  - One-time code's `x-govuk-ui-otp` and `x-govuk-ui-otp-*` are now `x-govuk-ui-input-otp` and `x-govuk-ui-input-otp-*`, and its custom property `--x-govuk-ui-otp-index` is now `--x-govuk-ui-input-otp-index`.
  - Conversation's `x-govuk-ui-message`, `x-govuk-ui-message-row`, `x-govuk-ui-message-content`, `x-govuk-ui-message-actions`, `x-govuk-ui-message-note`, `x-govuk-ui-thinking` and `x-govuk-ui-thinking-word` are now `x-govuk-ui-conversation-message`, `x-govuk-ui-conversation-message-row`, `x-govuk-ui-conversation-content`, `x-govuk-ui-conversation-actions`, `x-govuk-ui-conversation-note`, `x-govuk-ui-conversation-thinking` and `x-govuk-ui-conversation-thinking-word`, after the parts that draw them.

  Rename them in your own styles.
- Changed CommandMenu to be built from parts, as Dialog is. CommandMenu keeps its state, `keyboardShortcut`, `disabled` and `labels`. Its dialog is now CommandMenuContent, which holds the groups and takes `placeholder`, `finalFocus` and the dialog's own props, such as `className`, `ref` and `aria-*`, which CommandMenu took before. Its button is CommandMenuTrigger, which takes `render` for another element, in place of the `trigger` prop. Leave the trigger out when something else opens the menu. Write `<CommandMenu><CommandMenuTrigger /><CommandMenuContent>…</CommandMenuContent></CommandMenu>`.
- Changed Callout to be built from parts, as Popover is. Callout keeps its state, its `anchor`, `closeOnPressOutside` and its `labels`, which name its help button and its ×. Its card is now CalloutContent, which takes `title`, `actions`, `variant`, `side`, `align`, `timeout`, `countdown`, `closeButton` and the card's other props. CalloutTrigger goes inside Callout, in place of its `trigger` prop, and takes `render` for another element, as the other triggers do. Write `<Callout><CalloutTrigger label="…" /><CalloutContent title="…">…</CalloutContent></Callout>`.
- Changed ServicePage's `footerLinks` to take FooterLink parts, in place of a list of labels and addresses, so a router's link can be one. It no longer shows GOV.UK's support links at placeholder addresses, such as `#help`, when it is given none. Give your service's own. `ServicePageLink` is removed.
- Changed ServicePage's phase banner to link to feedback only at the service's own `feedbackUrl`, in place of a placeholder `#feedback`. Without `feedbackUrl` or `phaseMessage`, the banner shows only its tag. Give your service's feedback address.
- Changed Footer's `crest` to have no default, in place of GOV.UK Frontend's `/assets/images/govuk-crest.svg`, which most services do not serve. Without it, Crown copyright stands without the Royal Arms, and no image is asked for. Where your service serves GOV.UK Frontend's assets, give `crest="/assets/images/govuk-crest.svg"` to Footer, or to ServicePage, which gives it to its footer.
- Changed FileUpload's `chooseText`, `dropText` and `noFileText` to its labels `choose` and `chooseMany`, `drop` and `dropMany`, and `noFile` and `noFiles`, for one file and for several. Its Remove and its sizes are labels too.
- Changed SidebarItem's `isActive` to `current`, as Breadcrumbs, Pagination and the navigation name the page a service is on.
- Changed the props that turn keys on, so `shortcut` always means the keys a part shows or handles. CommandMenu's `hotkey` is now `keyboardShortcut`, FormSteps' `shortcut` is now `keyboardShortcut`, and Choices' `shortcuts` is now `shortcutScope`.
- Changed MainWrapper's `size` from `"default" | "large"` to `"medium" | "large"`, as other parts name their sizes.
- Changed every component's words to labels, which a LabelsProvider or the component's `labels` prop can change, in place of a prop for each word:
  - AccordionShowAll's `showLabel` and `hideLabel` are its labels `showAll` and `hideAll`.
  - CommandMenu's `triggerLabel`, `emptyLabel` and `listLabel` are its labels `trigger`, `empty` and `commands`. CommandMenuContent's `placeholder` comes before its `search` label. The help beneath the list is its labels `help` and `helpBack`.
  - Combobox's and MultiSelect's `emptyText` is their label `empty`.
  - The `closeLabel` of DialogContent, SheetContent, PopoverContent and Callout is their label `close`.
  - SearchBox's `buttonLabel` is its label `button`, and `showLabel` is now `hideLabel`, which is true by default, as other fields name it.
  - ServiceNavigation's `menuLabel` and `navigationLabel` are its labels `menu` and `navigation`.
  - MessageRating's `upLabel` and `downLabel` are its labels `up` and `down`.
  - The `label`, `copiedLabel` and `failedLabel` of CodeBlockCopy and ConversationCopy are their labels `copy`, `copied` and `failed`.
  - FileChip's `removeLabel` is its label `remove`, a function of the file's name.
  - TaskListItem's `statusLabel` is now `statusText`, and the statuses' words are the `taskList` labels.
  - ExitThisPage's `activatedText`, `timedOutText`, `pressTwoMoreTimesText` and `pressOneMoreTimeText` are its labels `activated`, `timedOut`, `pressTwoMoreTimes` and `pressOneMoreTime`.
  - ConversationThinking's `labels`, a list of status words, is now `statuses`. `defaultThinkingLabels` and `playfulThinkingLabels` are now `defaultThinkingStatuses` and `playfulThinkingStatuses`.
- Changed FormSteps, FormStep, Tour and QuestionCard to take their words in `labels`, in place of a prop for each word. FormSteps' `continueLabel`, `backLabel`, `skipLabel`, `submitLabel`, `doneLabel`, `skippedLabel`, `notAnsweredLabel`, `progressLabel` and `checkAnswersTitle` are now its labels `continue`, `back`, `skip`, `submit`, `sent` or `answered`, `skipped`, `notAnswered`, `progress` and `checkAnswers`. FormStep's `continueLabel` is `labels={{ continue }}`. Tour's `stepLabel`, `nextLabel`, `backLabel`, `doneLabel` and `closeLabel` are its labels `step`, `next`, `back`, `done` and `close`. QuestionCard's `submitLabel` is its label `submit`.
- Changed Pagination's `previousLabel` and `nextLabel` to `previousTitle` and `nextTitle`, the titles of the pages in block mode. Pagination no longer takes `aria-label`. Give its `navigation` label instead, in `labels` or a LabelsProvider.
- Removed MessageCopy and MessageCopyProps. Use CopyButton, which copies any text, not only a message's. Its `text` is the text, or a function that reads it. MessageCopy's `label`, `copiedLabel` and `failedLabel` are its labels `copy`, `copied` and `failed`.
- Changed Footer to take its navigation in `navigation`, as `FooterSection` parts, in place of finding FooterSection among its children. A FooterSection among its children now stays with the support links. Move each FooterSection into `navigation`.
- Changed FormSteps' Check your answers to list the fields that take part in its Form, each with the question and answer the field gives. The library's fields take part, as does a field of your own in a Field with `controlId` and `name`, or one that calls `useField` with a `name`. A plain input of your own, outside such a field, is no longer listed. Put it in a bound Field, or give its step a `summary`. A password is listed as covered, never as typed.
- Changed ConversationMessage, ConversationThinking, MessageScrollerItem and CookieBanner to take an element's props, as every other part does, in place of Motion's. Their types no longer take Motion's props, such as `animate`, `whileHover` or a `style` of motion values. To animate one of them, wrap it in a Motion element of your own. `onAnimationStart`, `onDrag`, `onDragStart` and `onDragEnd` are now the DOM's events, as on any element.
- Changed ConversationMessage to put its `className` on the message's row, where its other props already go, in place of the `article` inside. A rule that styled the message through the class should now select `.x-govuk-ui-conversation-message` inside it.
- Changed where some parts put their `className` and `style`, so each part gives one element everything a service gives it. A rule that styled a part through its class should now select the element named here:
  - Switch puts its `className` on its control, as an Input puts its class on its input, in place of its row. Select the row as `.x-govuk-ui-switch`.
  - DateInput and TimeInput put their `className` on their fieldset, where their other props go, as Radios do, in place of the row of boxes. Select the row as `.x-govuk-ui-date-input`.
  - ErrorMessage puts its `className` on its paragraph, where its other props go, in place of the box that opens and closes around it.
  - Combobox, MultiSelect, FileUpload and their controls put their `style` on their box, beside their `className`, in place of their input. Every other prop still goes on the input, which takes focus.
  - FormSteps and QuestionCard put their `style` on their section, beside their `className`, in place of their form. Every other prop still goes on the form.
- Removed `style` from InputOTP's and InputOTPControl's props. input-otp sets the style of its input and of the row of slots itself, so a style given never showed. Style the row through `containerClassName`.
- Changed `small` on Radios and Checkboxes to `size`, `"medium"` or `"small"`, as other parts name their size. Give `size="small"` instead of `small`. The list's `data-small` attribute is now `data-size="small"`.
- Changed SoundScope to choose a press's sound from data attributes that parts set, in place of their classes and names. A warning Button sets `data-sound="destructive"`, a quiet one `data-sound-soft`, and every close button, such as an overlay's ×, `data-sound="close"`. A button of your own named Close no longer plays the close sound by its name. Give it `data-sound="close"`.

### Visual

- Changed shadows that were nearly alike to one of three, by how far above the page a part is. Tooltips and Lightbox's buttons have the floating shadow, which toasts have. The Navigation menu's popup, Dial's drum and a toast being swiped have the popup shadow, which popovers and menus have. A brand Callout, and so a Tour's card, has the popup shadow too, a little lighter than it was. The Command menu and Lightbox's photo have a dialog's shadow. Sheet's backdrop and Tour's dimming are the shade behind a dialog, so Sheet's is a little darker and Tour's a little lighter. On the dark page, that shade is deeper than it was, so it shows.
- Changed the corners that sat between the steps of the corners' tokens to the step for what they are. Error summary, File diff, Carousel's viewport, Skeleton's block, Select's list and the Navigation menu's popup have a surface's corners, 8px. File chips, Lightbox's thumbnails, an inline Chat input, Toggle group, Choices' list items, Calendar's days and its month and year, File upload's list of files and Sidebar's search field have a control's corners, 5px. A linked Task list row's shading has a small part's corners, 4px. A framed Message scroller and a Sheet from the foot of the screen have a large box's corners, 10px.
- Changed FormSteps' Check your answers heading, on a page, to the page's `h1`, at the size of a step's title, as GOV.UK's Check your answers page has it. Once the answers are sent, the Panel's title is the page's `h1` too. Each was an `h2`, and Check your answers was smaller.
- Changed the components' typeface, where GDS Transport is not served, to Noto Sans, the typeface for a service outside GOV.UK, in place of Arial. Arial now comes after it, for a device without Noto Sans, such as one with Windows, macOS or iOS, unless the page serves it. `--x-govuk-ui-font` is now `"GDS Transport", "Noto Sans", arial, sans-serif`.

### Added

- Added level 4 to Panel's `titleLevel`, as FormStep's and FormStepsSummary's have.
- Added `--x-govuk-ui-ease-overshoot`, the curve of small things that pop into place, such as a Bubble's reaction, and `--x-govuk-ui-duration-draw`, how long a figure takes to draw itself, such as Marker's highlight.
- Added tokens for depth: `--x-govuk-ui-shadow-floating` for parts that float beside what they belong to, such as tooltips and toasts, `--x-govuk-ui-shadow-popup` for popups and a part being dragged, and `--x-govuk-ui-shadow-dialog` for dialogs. Added `--x-govuk-ui-backdrop`, the shade behind a dialog, a sheet, the command menu or a tour, which is deeper on the dark page.
- Added four tokens for corners, by what a part is: `--x-govuk-ui-radius-small` for small parts, such as items in menus and tags, `--x-govuk-ui-radius-control` for buttons and fields, `--x-govuk-ui-radius-surface` for cards, popups and dialogs, and `--x-govuk-ui-radius-large` for large boxes that frame other parts, such as a data table. Every component's corners follow them, and a corner inside a border follows the corner around it. A part rounder than its step, such as the Chat input or One-time code's slots, stays rounder in proportion. Set all four to `0` for GOV.UK Frontend's square corners. Circles and pills keep their shape, as do small marks, such as a chart's key, and Bubble, which takes `--x-govuk-ui-bubble-radius`.
- Added FormSteps' parts, each of which takes the place of the one FormSteps draws while it is on the page. FormStepsBack is the Back link, FormStepsProgress the words that say how far along the form is, and FormStepsSummary the answers that Check your answers lists. FormStepsSummary takes `title`, `titleLevel` and the `steps` it lists, so several can list a long form's answers in sections, each with `titleLevel={2}` beneath a heading of your own, and takes rows of your own as `children`. FormStepsProvider lets FormStepsBack and FormStepsProgress sit outside the FormSteps, such as FormStepsBack in a ServicePage's `back`, where GOV.UK puts a Back link. Added `useFormSteps`, which gives a part of your own where the form is, Back, Skip, and the answers as the form would send them now. Added `useFormStepsAnswers`, which gives a list of your own inside the form the answers Check your answers lists, and Change. A list that takes the place of the form's own passes `{ summary: true }`. Added `actions` to FormSteps, for buttons of your own beside Continue, such as Save and come back later.
- Added `useFormErrors`, which gives a part of your own the Form's errors, each with the id it links to, and how many times the form has been sent with errors. A part that shows the errors in place of the Form's Error summary passes `{ summary: true }`, and the Form then shows no summary and moves focus nowhere. Added `--x-govuk-ui-form-gap`, the space between a Form's fields.
- Added `empty` and `help` to CommandMenuContent, in place of its `empty` label and the help beneath the list. `empty={null}` and `help={null}` leave them out. Added `useCommandMenu`, which gives a part of the menu the search, a way to change it and a way to close the menu, such as for an empty state that offers to make what was searched for.
- Added `filter`, `inputValue`, `defaultInputValue` and `onInputValueChange` to Combobox, MultiSelect and their controls. A service hears the text as users type, such as to ask a server for options, and gives `filter={null}` to show the options it found as they are, or a `filter` of its own, which takes the search and an option, as CommandMenu's does. A chosen option stays chosen when new results leave it out. Added `description` to a ComboboxOption, a line beneath its label in the list.
- Added `files` and `defaultFiles` to FileUpload and FileUploadControl, so a service can control the chosen files, show a file it already has, such as for a record being changed, or take one away. The input sends the files the field shows. Added `list`, which, given false, leaves the list of files beneath the zone to the service, such as to draw them with FileChips.
- Added `step`, `defaultStep` and `onStepChange` to Tour, so a service can open a tour at a step, such as from a help link, and hear each step change. An uncontrolled tour opens at `defaultStep`, unless it resumes where someone left it.
- Added `actions` to TourStep, more buttons in the step's foot before Back and Next, such as Skip, and `useTour`, with which a button of your own in the card moves to a step, finishes the tour or closes it.
- Added `storage` to every part that keeps something under a `storageKey`, which are FormSteps, QuestionCard, Tour, SidebarProvider and ThemePicker, and to `useTheme` and `useSidebarArrangement`. Give `sessionStorage`, to keep answers only while the tab is open, or a store of your own with `getItem`, `setItem` and `removeItem`, typed as `StorageLike`. By default, it is local storage, as before. A server has no browser storage, so on a page that also renders there, give the browser's only in the browser.
- Added a fieldset's props to FormStep, such as `id`, `style`, `ref` and data attributes, which go on the step's fieldset beside its `className`, and `titleLevel`, the level of its title's heading, 1 on a page and 3 in a card by default.
- Added `closeOnPressOutside` to Dialog and Sheet, as Callout and Tour have. Give false for a decision that must be made in the dialog or the sheet, such as confirming a deletion. Escape and its own close still close it.
- Added `copyrightUrl` to Footer, where its copyright line links to. By default, Crown copyright's terms, as before. Give your own terms, or null for a line with no link, for a service outside GOV.UK. `copyrightRender` renders a router's link in place of the line's anchor.
- Added CommandMenuBestMatches, the commands that best match the search, shown together where a service places it, such as before every group, so a command named as typed is not lost beneath a group whose keywords match too. By default, the commands whose names are the search come first, then those whose names start with it, at most three. It takes `rank`, `limit` and `label`, and its heading is the `best` label. Each command shown there moves from its place, with its context, ref and handlers, so it is listed once.
- Added `filter` to CommandMenu, for a search of your own, such as a fuzzy one, and `matchesCommand` and `rankCommandByName`, the search and the ranking it uses by default.
- Added `controlId` to Field, which binds it to its control. A bound Field gives its `Label`, `Hint` and `ErrorMessage` their ids, and shows its own `errorMessage`, or its Form's error by its `name`. A field composed from its parts then needs no `useField`. `hasHint`, `linkTo` and `describedBy` say the rest. A Field without `controlId` works as before.
- Added `label` and `answer` to Field and to `useField`, which say how FormSteps' Check your answers lists the field. A bound Field's `Label` or `FieldsetLegend` gives its question, unless the Field is given a `label`. Without an `answer`, the summary shows what the field sends under its name. `FormField` is the type of what a field tells its Form.
- Added `useFieldSummary`, with which a control of your own, in a bound Field, gives its question, its answer, as Select gives its option's label, or where an error links to, as DateInputControl links to its day. What a part gives goes with it when it leaves the page.
- Added ShownProvider, which tells the fields inside whether users can see them, such as in a disclosure of your own. Check your answers leaves out the answers of fields users cannot see, as it does a closed follow-up question's.
- Added `useLabels`, with which a component of your own takes its words from its `labels`, then a LabelsProvider, then its defaults, as the library's do. Add its map to `ComponentLabels` by augmenting the `x-govuk-ui` module. The words it returns stay the same object while every word does.
- Added CalloutClose and CommandMenuClose, buttons that close a Callout or a Command menu, as PopoverClose and DialogClose do.
- Added `defaultOpen` to SidebarCustomise, whose `open` and `onOpenChange` are now optional, and `children` for a SheetTrigger that opens it.
- Added `labels` to Textarea and TextareaControl, for the words of its character count. Textarea's count and the Editor's share the `characterCount` words of a LabelsProvider.
- Added `errorMessage` to Switch and Slider. Each now takes part in a Form by its `name`, so a Form's error shows on the field, and its error summary links to it. Each starts from the answer the Form keeps for it.
- Added the questions and answers of Combobox, MultiSelect, Slider, Switch, Date input and Time input to FormSteps' Check your answers. Combobox shows its option's label, Slider its value as it shows it, and Switch On or Off.
- Added the ability to put a FormStep inside a wrapper of your own. Each FormStep now draws its own step, in its place, and FormSteps takes its steps in the page's order. A step in a wrapper shows once the page has loaded. Keep every step on the page, and give a step that applies only to some answers a `when`.
- Added the ability to put a TourStep inside a wrapper of your own. Each TourStep now leaves an empty, hidden element in its place, which keeps its order among the Tour's steps.
- Added `render` to Button, which renders another element with the Button's look, such as a link for GOV.UK's Start button, or a router's link. Given `disabled` too, the element is marked `aria-disabled`, takes no `disabled` of its own, and does nothing when pressed.
- Added CopyButton, an icon button that copies any text, such as a reference number. CodeBlockCopy and ConversationCopy are built on it.
- Added LabelsProvider, which gives every component inside it a service's words, such as Welsh, with the `locale` for dates and numbers. Each component's words are a map, and its `labels` prop takes the words it should use in place of the provider's. Pagination, Calendar, Date input, Time input and Input's password words take `labels`, and every word they wrote in English is now a label. The error summary's title and the "Error" before each error message are the `error` labels. Each map's English defaults are exported, such as `defaultPaginationLabels`.
- Added the words of FormSteps, Tour and QuestionCard to LabelsProvider, including Check your answers, Change and QuestionCard's messages in GOV.UK's words.
- Added the words of the rest of the components that write words to LabelsProvider, including Toast's Dismiss notification, Lightbox's and Inline citation's buttons, Chat input's Send, Stop and dictation, Data table's Select every row, Conversation's You and is writing a reply, and Switch's On and Off in Check your answers.
- Added the default words of every part with a name of its own to LabelsProvider, such as BackLink's Back, CarouselNext's Next slide, the Sidebar's buttons and Footer's licence. A part's own `label`, or its children, still come first. Feedback and Cookie banner write every word through labels too.
- Added `render` to Attachment, which renders a router's link in place of its title's anchor.
- Added the last words that components wrote in English to their labels, so every word a component in the browser writes can change. They are Link's "(opens in new tab)", Attachment's notice and request, AvatarGroup's "and 3 more", Carousel's names for screen readers, Combobox's Remove, Data table's buttons and handles, File diff's folds and counts, Grouped table's handle, Inline citation's place and its pill's name, Lightbox's credit, Logo carousel's Play and Pause, QR code's name, Resizable's pixels, ThemePicker's names, Timeline's "by" and dates, ChoiceDivider's "or", and the Sidebar's menu and Customise sheet. The parts that render on the server, such as Header, Phase banner and Stat, take their words from their props.
- Added `useLocale`, which gives the nearest LabelsProvider's language. Calendar and Date input write their dates in it.
- Added `step` and `defaultStep` to FormSteps, which can now be controlled, as its `onStepChange` suggested.
- Added `defaultOpen` to CommandMenu and `defaultSelected` to DataTable, so each can keep track of its own state from a start you choose.
- Added `render`, `header`, `footer` and `crest` to ServicePage. `render` renders a router's link in place of each link the page makes for you. `header` and `footer` replace the usual ones. `crest` gives its footer the Royal Arms, as Footer's `crest` does. Its phase banner's words are its `labels`.
- Added `serviceRender` to ServiceNavigation, which renders a router's link in place of the service name's anchor.
- Added `name` to ToggleGroup and FilterChips, which then send each chosen value with a form. In a Form, they start from the answers the Form keeps, the error summary links to the group, and Check your answers lists the chosen items' words. A disabled ToggleGroup sends nothing.
- Added `useControlProps`, which gives a control of your own the id, name and descriptions of the bound Field around it.
- Added InputControl, TextareaControl and SelectControl, the controls of Input, Textarea and Select on their own. In a bound Field, each takes its id, name and descriptions from the field. A service can then put something between a field's hint and its control, or beside the control, as GOV.UK's search puts a button. InputControl keeps the prefix, suffix, Show button and strength meter, TextareaControl the character or word count, and SelectControl the list. Input, Textarea and Select are now built from these parts, and their markup does not change.
- Added the parts of Radios and Checkboxes, for a group of your own. RadiosRoot and CheckboxesRoot keep the group's state and bind its Field to the group's id. ChoiceList holds the answers, and Radios' dot travels between them. An answer is a ChoiceRoot, with a ChoiceControl, a ChoiceLabel and a ChoiceHint, and a ChoiceConditional after it for its follow-up question. A part can then go between a group's hint and its answers. ChoiceControl takes an input's props, such as `required` and `ref`. Radios and Checkboxes are now built from these parts, and their markup does not change.
- Added the props of an element to Radio and Checkbox, as every other part has them. `ref`, `data-*` and the rest go on the answer's row, which holds its input, box, label and hint.
- Added `controlId` to Radio and Checkbox, to give an answer the id you choose.
- Added SummaryListRowRoot, SummaryListKey, SummaryListValue and SummaryListActions, for a Summary list row of your own. SummaryListValue glows when its text changes, as the row's value does. SummaryListRow is now built from them, and its markup does not change.
- Added `ref` to SummaryListAction, which goes on its link or button.
- Added a button's props to CodeBlockCopy and ConversationCopy, such as `ref`, `aria-*` and `data-*`.
- Added DetailsRoot, DetailsSummary, DetailsPanel and DetailsText, for details of your own. Details is now built from them, and its markup does not change.
- Added NotificationBannerRoot, NotificationBannerHeader, NotificationBannerTitle and NotificationBannerContent, for a banner of your own. The root's `titleId` names the banner, and its title takes that id. NotificationBanner is now built from them, and its markup does not change.
- Added DateInputControl and TimeInputControl, the fields of Date input and Time input on their own, for a date or time composed from Field's parts, such as with a part of your own between the hint and the fields. In a bound Field, each takes its fields' ids and names from the field, and a Form's error summary links to the day or the hour. DateInputControl keeps the calendar. Date input and Time input are now built from these parts, and their markup does not change, except that they now keep their own `aria-describedby`.
- Added ComboboxControl, MultiSelectControl, FileUploadControl and InputOTPControl, the controls of Combobox, MultiSelect, File upload and One-time code on their own, for a field composed from Field's parts. In a bound Field, each takes its id, name and descriptions from the field, and gives Check your answers its answer. Combobox, MultiSelect, File upload and InputOTP are now built from these parts, and their markup does not change.
- Added SwitchControl, Switch's control on its own, for a switch in a Field of your own, such as with its label above it. It takes `size` itself. Switch's row now holds its hint, its error and its control in a FieldBinding, and its markup does not change, except that a small switch's control says it is small too.
- Added FieldBinding, which binds a field's parts to its control's id as a Field with `controlId` does, without the Field's box, for a field with a layout of its own. `useBoundField` gives a part inside it the bound field, a `BoundField`, such as its ids and whether it is invalid, for a row of your own that marks itself, as Switch's does. `useField`'s result is typed as `UseFieldResult`.
- Added `htmlFor={null}` to Label, for a control that a label cannot be for, such as a slider's thumb or a box of prose. The label then takes the bound field's `labelId`, which the control names itself by with `aria-labelledby`. `useField` and `useBoundField` give `labelId`. SliderLabel and EditorLabel are such labels.
- Added `useControllableState` and `useMergedRef`, with which a component of your own is controlled or uncontrolled as the library's are, and keeps a service's `ref` beside its own.
- Added `items` to Select, each choice's label by its value. Given it, a Select whose choices are in a component of your own shows the chosen label in the first HTML, and renders its choices once.
- Added SliderRoot, SliderLabel, SliderValue and SliderControl, the parts of a Slider, for a slider of your own. SliderRoot keeps the value, SliderLabel names the thumb, SliderValue shows the value, and SliderControl is the track and thumb. SliderControl gives its own `aria-label` or `aria-labelledby` to the thumb, for a slider named another way. Slider is now built from them, and its markup does not change.
- Added FieldsetRoot and FieldsetLegend, the parts of a Fieldset, for a fieldset of your own. FieldsetLegend takes `size` and `pageHeading`. In a bound Field, FieldsetRoot is described by the field's hint and error. Fieldset is now built from them, and its markup does not change.

### Changed

- Changed CommandMenu to show its empty state on a page with no commands, as it does when none match. A menu whose commands come later, such as from a server, can say it is waiting through CommandMenuContent's `empty`.
- Changed the styling contracts of Date input, Time input, Code block and Aspect ratio, which list the classes a service styles. The legend's classes now belong to Fieldset, the copy button's to CopyButton and MediaCredit's to Card, whose parts draw them. The classes on the page do not change.
- Changed Card, Item, Avatar, Aspect ratio, Aside, Marker and VisuallyHidden to have a file each, and each component its own stylesheet. Item and Aspect ratio no longer mark themselves as client components, so they render on the server.
- Changed ErrorSummaryItem to focus the first control inside the element it links to, when that element cannot take focus itself, such as a Slider or a group.
- Changed SummaryListAction's `hiddenText` to take any React content.
- Changed a Form's `defaultValues` to come before a field's own `defaultValue`. A field then shows an answer kept from an earlier visit, or the answer in a record being changed, in place of where it usually starts. FormSteps restores every field it kept, even one with a `defaultValue`. A kept answer with nothing in it, such as a switch that is off, means that nothing was chosen. InputOTP starts from the Form's answer too.
- Changed `errorMessage` on every field to take any React content, as Fieldset's does. `FormErrors` takes any React content too, so a Form's `validate` and `onSubmit` can give a message with a link.
- Changed the package's page on npm to stop offering prereleases under the `next` tag. No version has had the tag, and none will.
- Changed the package's page on npm to link to the other four packages.

### Fixed

- Fixed a Form checking its answers again for each event that comes in the same frame while it shows errors, such as the click, input and change of a press on a radio, each time running its `validate`. It now checks them once a frame.
- Fixed File upload drawing itself again for each movement of files dragged over it, many times a second.
- Fixed CommandMenu leaving out commands that a part of your own draws once the menu is open, such as ones it loads from a server, until the search changed. They now join the menu as they come.
- Fixed Aside's `title` taking only a string. It is the heading that names the aside, and takes any content.
- Fixed focus once FormSteps sends its answers on a page. The Panel's heading now takes focus, where focus was lost as the buttons went.
- Fixed a Form's error summary linking a message about no one field, such as one about the whole form from `validateWith` or `onSubmit`, to a place that does not exist. Such a message now shows beneath the summary's title, without a link.
- Fixed an answer in a wrapper of your own, inside Radios or Checkboxes, taking the first answer's id. Its label then named the wrong answer. Such an answer now takes an id of its own, including in a group inside a follow-up question. A Form's error summary links to the first answer on the page.
- Fixed FormSteps with a `storageKey` rendering different first HTML in the browser than on the server. Kept answers and the step now come back once the page has loaded, before it is drawn.
- Fixed the browser's Back and Forward in FormSteps with `history` using the form as it was when the page loaded, such as which steps were skipped.
- Fixed FormSteps' Check your answers listing nothing when the form starts on it, such as from `step`, or comes back to it from a `storageKey`.
- Fixed the browser's Back and Forward in FormSteps with `history` going to the wrong step after the form started on a step in a wrapper of your own, or came back to a step from a `storageKey`. The browser's current entry now always records the step the form is on.
- Fixed FormSteps with a `storageKey` bringing back a field's own default after a reload, where users had cleared the answer, such as a switch turned off or a group with nothing ticked. A field that sends nothing is now kept as empty, unless its step was skipped or does not apply, so a field there comes back at its own default.
- Fixed Check your answers showing a Select's value in place of its option's label after a reload, when its options are in a component of your own. Check your answers now lists the answers again when a field's question or answer changes, or a field leaves, while it shows.
- Fixed FormSteps with a `storageKey` keeping the step before Check your answers, in place of Check your answers, when Continue came within a moment of the last answer typed. It now keeps the answers a moment after each change, once the change and the steps that apply are drawn, and at once when the page closes. Answers being sent, or sent, are never kept again.
- Fixed FormSteps with a `storageKey` keeping a slider's, a toggle group's or a select's answer only when users continued. A key or a press now keeps the answers too, as typing does.
- Fixed FormSteps not keeping answers under its `storageKey` when a service's own `onInput` or `onChange` prevented the event's default.
- Fixed Tour failing to render on the server.
- Fixed File upload losing its files' Remove when given a `ref`, which took the place of its own.
- Fixed Slider putting its own `aria-describedby` on its root, which nothing reads. It now describes the thumb, before the hint and the error, as every field's control is described.
- Fixed a Callout notice showing for a moment at the page's top left corner when its anchor left the page, such as a control going behind a toolbar's More. A notice now waits out of sight while its anchor is gone or scrolled out of sight, and comes back where it points.
- Fixed Slider and Progress writing their values in the browser's language, which could differ from the server's. They write them in the nearest LabelsProvider's `locale`.
- Fixed Sidebar dropping a service's `style`, which it now keeps beside the width it sets.
- Fixed parts dropping a service's own props where they set their own. Bubble, CarouselViewport, ConversationContent and FormSteps now take `ref`. ImageGeneration, Lightbox, GroupedTable and QrCode keep their `style`. A service's own handler now runs before the part's own on CarouselViewport, CarouselPrevious, CarouselNext, ChatInput, ChatInputAttach, ChatInputDictation, CommandMenuItem, FileUpload's drag and drop, FormSteps, LogoCarousel, MenuItem, MessageRetry, ResizableHandle, SearchBox and SidebarContent. Calling `preventDefault` in it stops the part's own action, such as a carousel's arrow moving the slides. It never stops the part's bookkeeping, such as FileUpload's drag state or FormSteps keeping its answers, because preventing a drop's default is how a page takes files, and preventing an input's default cannot mean forgetting it.
- Fixed a SelectItem in a wrapper of your own showing its value in the field, in place of its label, once chosen. Its label now shows once the page has loaded, and follows it as it changes. To find it, a Select with a wrapper among its children renders them once more, outside the page, so a wrapper must only render. A direct child's label is in the first HTML, as before. A Select given `items` shows its labels in the first HTML, and renders its children once.
- Fixed Radios' dot landing on a follow-up question's chosen radio instead of the group's own.
- Fixed Select dropping its own `aria-describedby` and `aria-invalid`. It now describes its control by them, before its hint and error, as Input and Textarea do.

## [0.3.0] - 2026-10-10

### Breaking Changes

- Changed RichText's types so that `html` and `markdown` cannot both be given. TypeScript now reports passing both, which drew only the HTML and ignored the Markdown. Give the document as one or the other.
- Changed DataTable's `maxHeight`, in pixels, to `maxRows`, in rows of data, as CodeBlock, FileDiff and the Editor count their height. Every row is 44 pixels tall, and the headings and the foot take a row each. For a height in pixels, divide it by 44 and take away 2. The default of 440 pixels is `maxRows={8}`, which is still the default.

### Visual

- Changed FileDiff's fold, the row that opens a run of unchanged lines, to be exactly as tall as a line. It loses its 2-pixel margins and its 2 pixels of padding above and below.

### Added

- Added `size` to OrganisationName. `small` sets the name at 15 pixels, with a smaller Royal Arms, for a sidebar or a footer. `medium`, the size of GOV.UK's organisation logo, is the default.
- Added `wrap` to CodeBlock and FileDiff. Long lines break at the block's width, so it never scrolls sideways. The rest of a wrapped line starts under its code, beside its number. An editable CodeBlock's text box breaks its lines in the same places, so each character still sits on its colour.
- Added `minRows` to DataTable, its least height in rows of data. `rows` is already the data.
- Added `rows` and `maxRows` to CodeBlock and FileDiff, for the least height and the most before it scrolls inside. CodeBlock counts lines of code. FileDiff counts rows, each a line or a fold. With both the same, the block is a box of that height.

### Changed

- Changed DataTable to stop at either end of its rows without a bounce. The headings and the foot scroll in the same box as the rows, so a bounce moved them with the rows.
- Changed LogoCarousel to wait while it is off screen or the page is hidden. It turns over again when users can see it.
- Changed FileDiff to keep the lines that both texts start and end with before it compares the rest. Where a changed line could pair with either of two identical lines, such as two closing brackets, it may now pair with the other one. The counts of added and removed lines are the same.

### Fixed

- Fixed the first press with sounds on taking about 100 milliseconds to paint. Making the AudioContext blocks the main thread for about 80 milliseconds in Chromium. The first cue now waits until the press has painted, and then plays.
- Fixed Progress's sweep, for an unknown amount, laying out its track in every frame. The fill now moves by a transform, which the browser animates off the main thread, so it keeps moving while the page is busy.
- Fixed TableBody laying out the table once for each row that moves, as its rows glide to their new places. Sorting a DataTable of 1,000 rows now takes a fifteenth of the time.
- Fixed GroupedTable laying out the table once for each part that goes as it takes a step, such as a column it leaves out as it narrows. Each part fades out as a copy over its row. The table now measures every row before it adds any copy.
- Fixed StreamingText keeping the main thread busy while a long text streams in. Each step renders only the words that change, and the browser works out the style of only a few of them. While 1,500 words stream in, the main thread is busy half as long.
- Fixed RichText parsing its document again each time it renders. It keeps the 100 documents it drew most recently. A conversation whose earlier replies render again each time the newest one grows does a tenth of the work.
- Fixed FileDiff's comparison taking time and memory that grow with the product of the two texts' lengths. A small change to a file of 6,000 lines now shows in a quarter of the time, with a quarter of the memory.
- Fixed ScrollArea, with `fade`, restyling everything inside it at each step of a scroll and each change of its content. Its `--x-govuk-ui-fade-x` and `--x-govuk-ui-fade-y` are now custom properties that are not inherited, so a new fade restyles the viewport alone. On a CPU slowed four times, each step of the wheel in a CodeBlock of 2,000 lines took 140 milliseconds of the main thread. It now takes less than 1.
- Fixed DataTable's vertical scrollbar running the full height of the table, over the headings and the foot. It now runs beside the rows alone.
- Fixed ScrollArea's focus band being covered by what the region contains, such as FileDiff's tinted lines and folds, or DataTable's sticky cells, and hidden by the fade where the content runs on. The region now draws the band over its content.
- Fixed an editable CodeBlock drawing and rendering every line again at each key. It now draws only the lines a key changes, and ScrollArea no longer searches the whole code for something focusable at each key. Typing in a block of 2,000 lines takes a third less time. The Editor's Source view, with the fix to ScrollArea, takes half the time for a long document.

## [0.2.1] - 2026-10-09

### Changed

- Changed the Base UI and Motion peer dependencies from exact versions to patch ranges, `~1.8.0` and `~14.0.0`, so a service can take their patches without waiting for a release.

### Fixed

- Fixed SidebarText's JSDoc not saying that it keeps the open sidebar's width only as a direct child of SidebarHeader or SidebarFooter.
- Fixed the styling contract cutting a custom property's value short where it ended in a bracket, such as `var(--x-govuk-ui-text)`. The workbench's Styling tab, `llms.txt` and the MCP server all showed the shortened value.

## [0.2.0] - 2026-10-09

### Changed

- Changed the package's description on npm.
- Changed the JSDoc and the bundled documentation to call the people who use a service users.

## [0.1.0] - 2026-10-09

First release.
