import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import {
  Avatar,
  Board,
  BoardCard,
  BoardColumn,
  ChangeSummary,
  ChangeSummaryItem,
  Choices,
  CodeBlock,
  CodeBlockCopy,
  DataTable,
  type DataTableSort,
  defaultRelativeTimeLabels,
  Figure,
  FigureCaption,
  FigureData,
  FigureSource,
  FileDiff,
  FormStep,
  FormSteps,
  formatDate,
  formatDateTime,
  formatTime,
  GroupedTable,
  GroupedTableGroup,
  GroupedTableRow,
  ImageGeneration,
  Kbd,
  Lightbox,
  LogoCarousel,
  PlanCard,
  QrCode,
  QuestionCard,
  ReasoningStep,
  RecordChip,
  RecordChipGroup,
  RelativeTime,
  SelectionBar,
  Sidebar,
  SidebarContent,
  SidebarItem,
  SidebarProvider,
  Stat,
  Stats,
  SummaryCard,
  SummaryList,
  SummaryListAction,
  SummaryListActions,
  SummaryListKey,
  SummaryListRow,
  SummaryListRowRoot,
  SummaryListValue,
  Table,
  TableAction,
  TableActions,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tag,
  TaskList,
  TaskListItem,
  Timeline,
  TimelineItem,
  TimelineMore,
} from "x-govuk-ui";
import { isOneCharacter, isOneGlyph } from "../../packages/core/src/glyph";

test("tables give headings their scope and sortable headings a button", () => {
  const html = renderToStaticMarkup(
    <Table>
      <TableCaption size="medium">Applications</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead sort="ascending">Region</TableHead>
          <TableHead numeric>Received</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow>
          <TableHead>London</TableHead>
          <TableCell numeric>7,912</TableCell>
        </TableRow>
      </TableBody>
    </Table>,
  );
  expect(html).toContain('<th scope="col" aria-sort="ascending"');
  expect(html).toMatch(/aria-sort="ascending"[^>]*><button type="button"/u);
  expect(html).toContain('<th scope="row"');
  expect(html).toMatch(/<td class="x-govuk-ui-table-cell" data-numeric="true">7,912/u);
  expect(html).toContain("x-govuk-ui-table-caption--medium");
});

test("a table row's actions are a cell of links and buttons, each naming its row", () => {
  const html = renderToStaticMarkup(
    <TableRow>
      <TableHead>London</TableHead>
      <TableActions className="own" data-own="" style={{ color: "red" }}>
        <TableAction href="#london" hiddenText="London" className="own" data-own="">
          View
        </TableAction>
        <TableAction hiddenText="London" style={{ color: "red" }} aria-describedby="note">
          Remove
        </TableAction>
        <TableAction render={<a href="#router" />}>Issue licence</TableAction>
      </TableActions>
    </TableRow>,
  );
  // The cell is a table cell, with a service's class, data and style beside its own.
  expect(html).toContain(
    '<td data-own="" style="color:red" class="x-govuk-ui-table-cell x-govuk-ui-table-actions own">',
  );
  // With an href, an action is a link. Without, it is a button that sends no form.
  expect(html).toContain(
    '<a data-own="" href="#london" class="x-govuk-ui-table-action own">View<span class="x-govuk-ui-visually-hidden"> London</span></a>',
  );
  expect(html).toContain(
    '<button style="color:red" aria-describedby="note" type="button" class="x-govuk-ui-table-action">Remove<span class="x-govuk-ui-visually-hidden"> London</span></button>',
  );
  // A router's link draws the action, with its look.
  expect(html).toContain('<a href="#router" class="x-govuk-ui-table-action">Issue licence</a>');
});

test("code blocks colour code, number lines and copy", () => {
  const html = renderToStaticMarkup(
    <CodeBlock code={'const answer = "yes";\n'} filename="answer.ts">
      <CodeBlockCopy />
    </CodeBlock>,
  );
  expect(html).toContain('<span class="x-govuk-ui-code-keyword">const</span>');
  expect(html).toContain('<span class="x-govuk-ui-code-string">');
  // The final line break ends the only line.
  expect(html.match(/x-govuk-ui-code-line-number/gu)).toHaveLength(1);
  expect(html).toContain("answer.ts</span>");
  expect(html).toContain('aria-label="Copy"');
  const plain = renderToStaticMarkup(<CodeBlock code="<b>" language="unknown" />);
  expect(plain).toContain("&lt;b&gt;");
  expect(plain).not.toContain("x-govuk-ui-code-sign");
});

test("an editable code block types in a named text box over colours hidden from screen readers", () => {
  const html = renderToStaticMarkup(
    <CodeBlock defaultCode={"const a = 1;\n"} filename="a.ts" editable />,
  );
  expect(html).toMatch(/<textarea aria-label="a.ts" spellcheck="false"[^>]*wrap="off"/iu);
  expect(html).toContain('<pre class="x-govuk-ui-code-block-code" aria-hidden="true">');
  // The line after the final break is where the caret stands, so it is numbered.
  expect(html.match(/x-govuk-ui-code-line-number/gu)).toHaveLength(2);
  // The text box is the Tab stop, so the region is not named as one.
  expect(html).not.toContain('role="region"');
  const labelled = renderToStaticMarkup(
    <CodeBlock code="x" label="Source" editable inputProps={{ "aria-labelledby": "field" }} />,
  );
  expect(labelled).not.toContain('aria-label="Source"');
  expect(labelled).toContain('aria-labelledby="field"');
});

test("a key, a tag or a badge of one character or one icon is marked to be square", () => {
  for (const one of ["K", " ⌘ ", "3", "👍🏽", "é"]) {
    expect(isOneCharacter(one)).toBe(true);
  }
  for (const more of ["", " ", "Esc", "12", "⌘K"]) {
    expect(isOneCharacter(more)).toBe(false);
  }
  expect(isOneGlyph(<svg aria-hidden="true" />)).toBe(true);
  expect(
    isOneGlyph(
      <>
        <svg aria-hidden="true" />
        <span className="x-govuk-ui-visually-hidden">Experimental</span>
      </>,
    ),
  ).toBe(true);
  expect(isOneGlyph(["A", <span key="b">B</span>])).toBe(false);
  expect(isOneGlyph(<span>B</span>)).toBe(false);
  const keys = renderToStaticMarkup(<Kbd>Ctrl Shift P</Kbd>);
  expect(keys.match(/data-single/gu)).toHaveLength(1);
  expect(renderToStaticMarkup(<Kbd>Esc</Kbd>)).not.toContain("data-single");
  expect(renderToStaticMarkup(<Kbd>?</Kbd>)).toContain('data-single="true"');
  expect(renderToStaticMarkup(<Tag>3</Tag>)).toContain('data-single="true"');
  expect(renderToStaticMarkup(<Tag>Received</Tag>)).not.toContain("data-single");
  const sidebar = renderToStaticMarkup(
    <SidebarProvider>
      <Sidebar>
        <SidebarContent>
          <SidebarItem badge={3}>Inbox</SidebarItem>
          <SidebarItem badge={12}>Sent</SidebarItem>
        </SidebarContent>
      </Sidebar>
    </SidebarProvider>,
  );
  expect(sidebar.match(/x-govuk-ui-sidebar-badge" data-single/gu)).toHaveLength(1);
});

test("summary lists, task lists, diffs and galleries keep GOV.UK's structure and name their parts", () => {
  const summary = renderToStaticMarkup(
    <SummaryCard title="Applicant" headingLevel={3}>
      <SummaryList>
        <SummaryListRow label="Name" actions={<SummaryListAction href="#name" hiddenText="name" />}>
          Anthony Eden
        </SummaryListRow>
        <SummaryListRow label="Date of birth">5 January 1978</SummaryListRow>
      </SummaryList>
    </SummaryCard>,
  );
  expect(summary).toContain("<h3");
  expect(summary).toContain('<dt class="x-govuk-ui-summary-list-key">Name</dt>');
  expect(summary).toContain('Change<span class="x-govuk-ui-visually-hidden"> name</span>');
  // A row without actions keeps the column, so the values line up.
  expect(summary.match(/x-govuk-ui-summary-list-actions/gu)).toHaveLength(2);
  // A row is its parts, so a row composed from them matches.
  const action = <SummaryListAction href="#name" hiddenText="name" data-action="" />;
  expect(
    renderToStaticMarkup(
      <SummaryListRow label="Name" actions={action} data-row="">
        Anthony Eden
      </SummaryListRow>,
    ),
  ).toBe(
    renderToStaticMarkup(
      <SummaryListRowRoot data-row="">
        <SummaryListKey>Name</SummaryListKey>
        <SummaryListValue>Anthony Eden</SummaryListValue>
        <SummaryListActions>{action}</SummaryListActions>
      </SummaryListRowRoot>,
    ),
  );
  const tasks = renderToStaticMarkup(
    <TaskList>
      <TaskListItem href="#details" hint="Name and address" status="completed">
        Company details
      </TaskListItem>
      <TaskListItem href="#pay" status="cannot-start">
        Pay the fee
      </TaskListItem>
      <TaskListItem href="#documents" status="incomplete">
        Upload documents
      </TaskListItem>
    </TaskList>,
  );
  expect(tasks).toMatch(/aria-describedby="[^"]+-hint [^"]+-status"/u);
  expect(tasks).not.toContain('href="#pay"');
  expect(tasks).toContain("Cannot start yet");
  expect(tasks).toContain('data-colour="blue">Incomplete</strong>');
  const diff = renderToStaticMarkup(
    <FileDiff
      filename="a.ts"
      language="ts"
      before={"one\ntwo\nthree\n"}
      after={"one\n2\nthree\n"}
    />,
  );
  expect(diff).toContain("1 line added, 1 removed");
  expect(diff.indexOf("Removed: ")).toBeLessThan(diff.indexOf("Added: "));
  const folded = renderToStaticMarkup(
    <FileDiff
      filename="b.ts"
      before={Array.from({ length: 12 }, (_, line) => `line ${line}`).join("\n")}
      after={Array.from({ length: 12 }, (_, line) => (line === 11 ? "last" : `line ${line}`)).join(
        "\n",
      )}
      context={2}
    />,
  );
  expect(folded).toContain("Show 9 unchanged lines");
  const gallery = renderToStaticMarkup(
    <Lightbox
      label="Photos of London"
      images={[
        { src: "/a.jpg", alt: "A tower", width: 400, height: 600, credit: "A photographer" },
      ]}
    />,
  );
  expect(gallery).toContain('<ul class="x-govuk-ui-lightbox" aria-label="Photos of London"');
  expect(gallery).toContain('aria-haspopup="dialog"');
  expect(gallery).toContain('alt="A tower" width="400" height="600"');
  // The credit is a Tag on the thumbnail, read as "Photo by" its photographer.
  expect(gallery).toContain("Photo by </span>A photographer</strong>");
  const plan = renderToStaticMarkup(
    <PlanCard title="Tidy the summary" actions={<button type="button">Approve</button>}>
      <ReasoningStep status="pending">Run the tests</ReasoningStep>
    </PlanCard>,
  );
  expect(plan).toContain("aria-labelledby");
  expect(plan).toContain("Not started: </span>Run the tests");
  const question = renderToStaticMarkup(
    <QuestionCard
      questions={[
        {
          name: "address",
          question: "Which address?",
          options: [{ value: "home", label: "Home" }],
          other: "Somewhere else",
        },
        { name: "papers", question: "Which papers?", options: [], multiple: true },
      ]}
    />,
  );
  // One question at a time, as a fieldset of native radios, each with its letter. The later
  // questions wait in the form, hidden.
  expect(question).toContain("<legend");
  expect(question).toContain('type="radio"');
  expect(question).toContain('aria-keyshortcuts="A"');
  expect(question).toContain('placeholder="Somewhere else"');
  expect(question).toMatch(/data-step="1" hidden=""/u);
  expect(question).toContain('aria-valuetext="Question 1 of 2"');
  // Choices are marked with letters, numbers or nothing, and only marked ones have keys.
  const numbered = renderToStaticMarkup(
    <Choices
      markers="numbers"
      name="contact"
      legend="How should we contact you?"
      options={[
        { value: "email", label: "Email" },
        { value: "post", label: "Post" },
      ]}
    />,
  );
  expect(numbered).toContain('aria-keyshortcuts="2"');
  expect(numbered).toContain('data-markers="numbers"');
  const plain = renderToStaticMarkup(
    <Choices
      name="contact"
      legend="How should we contact you?"
      markers="none"
      multiple
      options={[{ value: "email", label: "Email" }]}
    />,
  );
  expect(plain).toContain('type="checkbox"');
  expect(plain).not.toContain("aria-keyshortcuts");
  expect(
    renderToStaticMarkup(
      <Choices
        markers="letters"
        name="contact"
        legend="How?"
        options={[{ value: "a", label: "A" }]}
      />,
    ),
  ).toContain('aria-keyshortcuts="A"');
  // Form steps shows its first step on a page, with how far along it is, and keeps the rest.
  const steps = renderToStaticMarkup(
    <FormSteps title="Apply for a licence">
      <FormStep title="Your details">
        <input name="name" />
      </FormStep>
      <FormStep>
        <input name="email" />
      </FormStep>
    </FormSteps>,
  );
  expect(steps).toContain('data-layout="page"');
  expect(steps).toContain("Question 1 of 2");
  expect(steps).toContain("<h1");
  expect(steps).toMatch(/data-step="1" hidden=""/u);
  expect(steps).toContain(">Continue<");
});

test("grouped and data tables name their parts", () => {
  const grouped = renderToStaticMarkup(
    <GroupedTable label="Issues" columns={[{ id: "points", label: "Points", collapse: "inline" }]}>
      <GroupedTableGroup label="To do">
        <GroupedTableRow title="Check contrast" cells={{ points: 2 }} />
      </GroupedTableGroup>
    </GroupedTable>,
  );
  expect(grouped).toContain(
    '<section class="x-govuk-ui-grouped-table-groups" aria-label="Issues">',
  );
  // Each cell says its column, wherever the narrowing table puts it.
  expect(grouped).toContain('<span class="x-govuk-ui-visually-hidden">Points: </span>2');
  expect(grouped).toMatch(/<button[^>]*aria-expanded="true"[^>]*>.*To do/u);
  const rows = [{ name: "Harbour Water", funding: 438_000 }];
  const data = renderToStaticMarkup(
    <DataTable
      label="Partners"
      rows={rows}
      rowKey={(row) => row.name}
      rowName={(row) => row.name}
      selectable
      count={(count) => `${count} partner`}
      columns={[
        { id: "name", header: "Organisation", width: 200, cell: (row) => row.name },
        {
          id: "funding",
          header: "Funding",
          width: 120,
          numeric: true,
          sortBy: (row) => row.funding,
          cell: (row) => row.funding,
          summary: { label: "Sum", value: (all) => all.length },
        },
      ]}
    />,
  );
  expect(data).toContain('<caption class="x-govuk-ui-visually-hidden">Partners</caption>');
  expect(data).toContain('aria-label="Select Harbour Water"');
  expect(data).toContain('aria-label="Select every row"');
  expect(data).toContain('role="separator"');
  expect(data).toContain('aria-sort="none"');
  expect(data).toContain("1 partner");
});

test("a data table sorts by the sort a service gives it, or by the sort it starts with", () => {
  const rows = [
    { name: "Harbour Water", funding: 438_000 },
    { name: "Westmere NHS Trust", funding: 548_900 },
    { name: "Ashby Community Trust", funding: 497_210 },
  ];
  const table = (props: { sort?: DataTableSort; defaultSort?: DataTableSort }) =>
    renderToStaticMarkup(
      <DataTable
        label="Partners"
        rows={rows}
        rowKey={(row) => row.name}
        rowName={(row) => row.name}
        columns={[
          {
            id: "name",
            header: "Organisation",
            width: 200,
            sortBy: (row) => row.name,
            cell: (row) => row.name,
          },
          {
            id: "funding",
            header: "Funding",
            width: 120,
            sortBy: (row) => row.funding,
            cell: (row) => row.funding,
          },
        ]}
        {...props}
      />,
    );
  /** Each heading's `aria-sort`, in the columns' order. */
  const sorts = (html: string) =>
    [...html.matchAll(/<th scope="col" aria-sort="(?<direction>[a-z]+)"/gu)].map(
      (match) => match.groups!.direction,
    );
  /** The organisations' names, in the rows' order. */
  const names = (html: string) =>
    [...html.matchAll(/<th scope="row"[^>]*>(?<name>[^<]+)</gu)].map((match) => match.groups!.name);

  const controlled = table({ sort: { id: "funding", direction: "descending" } });
  expect(sorts(controlled)).toEqual(["none", "descending"]);
  expect(names(controlled)).toEqual([
    "Westmere NHS Trust",
    "Ashby Community Trust",
    "Harbour Water",
  ]);

  const started = table({ defaultSort: { id: "name", direction: "ascending" } });
  expect(sorts(started)).toEqual(["ascending", "none"]);
  expect(names(started)).toEqual(["Ashby Community Trust", "Harbour Water", "Westmere NHS Trust"]);

  // `null` is a value, so a table controlled with it has no sort, whatever it would start with.
  const none = table({ sort: null, defaultSort: { id: "name", direction: "ascending" } });
  expect(sorts(none)).toEqual(["none", "none"]);
  expect(names(none)).toEqual(rows.map((row) => row.name));
});

test("timelines write dates as GOV.UK does, and media parts name themselves", () => {
  expect(formatDateTime(new Date(2021, 2, 15, 16, 27))).toBe("15 March 2021 at 4:27pm");
  expect(formatDateTime(new Date(2021, 2, 15, 12, 0))).toBe("15 March 2021 at midday");
  expect(formatDateTime(new Date(2021, 0, 25, 9, 0))).toBe("25 January 2021 at 9am");
  // The date and the time are written apart too, as GOV.UK writes each.
  expect(formatDate(new Date(2026, 8, 29, 10, 2))).toBe("29 September 2026");
  expect(formatTime(new Date(2026, 8, 29, 10, 2))).toBe("10:02am");
  expect(formatTime(new Date(2026, 8, 29, 0, 0))).toBe("midnight");
  expect(formatTime(new Date(2026, 8, 29, 17, 30))).toBe("5:30pm");
  const timeline = renderToStaticMarkup(
    <Timeline label="History">
      <TimelineItem
        key="sent"
        title="Passport sent"
        by="the Passport Office"
        date={new Date(2026, 2, 14, 9, 0)}
      >
        Sent by post.
      </TimelineItem>
    </Timeline>,
  );
  expect(timeline).toContain(
    '<div class="x-govuk-ui-timeline"><ol aria-label="History" class="x-govuk-ui-timeline-list">',
  );
  expect(timeline).toContain('<h3 class="x-govuk-ui-timeline-title">Passport sent</h3>');
  // The date and who did it read as one sentence.
  expect(timeline).toMatch(
    /<p class="x-govuk-ui-timeline-meta"><time class="x-govuk-ui-timeline-date" dateTime="2026-03-14T[^"]+">14 March 2026 at 9am<\/time> <span class="x-govuk-ui-timeline-by">by the Passport Office<\/span><\/p>/u,
  );
  const qr = renderToStaticMarkup(<QrCode value="https://www.gov.uk/" label="GOV.UK" />);
  expect(qr).toContain('role="img" aria-label="QR code for GOV.UK"');
  expect(qr.match(/<circle/gu)?.length).toBeGreaterThan(50);
  const logos = renderToStaticMarkup(
    <LogoCarousel
      label="Run with"
      visible={2}
      items={[{ name: "Home Office" }, { name: "HM Treasury" }, { name: "Cabinet Office" }]}
    />,
  );
  // Screen readers hear every organisation, not the moving wall.
  expect(logos).toContain("<li>Cabinet Office</li>");
  expect(logos).toContain('class="x-govuk-ui-logo-carousel-wall"');
  expect(logos).toMatch(
    /aria-hidden="true"[^>]*>|class="x-govuk-ui-logo-carousel-wall"[^>]*aria-hidden="true"/u,
  );
  expect(logos).toContain("Pause");
  // Until the image arrives, a progress bar shows how far along it is, if the service says.
  const making = renderToStaticMarkup(
    <ImageGeneration alt="A chimney" width={4} height={3} progress={0.5} />,
  );
  expect(making).toContain('role="progressbar"');
  expect(making).toContain('aria-valuenow="50"');
  expect(making).not.toContain("<img");
  const waiting = renderToStaticMarkup(<ImageGeneration alt="A chimney" width={4} height={3} />);
  expect(waiting).toContain('role="progressbar"');
  expect(waiting).not.toContain("aria-valuenow");
  // An image given from the start shows unchanged.
  const made = renderToStaticMarkup(
    <ImageGeneration src="/a.jpg" alt="A chimney" width={4} height={3} />,
  );
  expect(made).toContain('alt="A chimney"');
  expect(made).not.toContain('role="progressbar"');
});

test("a timeline highlights the events it is told to, or the latest, and sets its button apart", () => {
  const events = (marks: (boolean | undefined)[]) =>
    renderToStaticMarkup(
      <Timeline label="History">
        {marks.map((highlighted, index) => (
          <TimelineItem
            // biome-ignore lint/suspicious/noArrayIndexKey: the events are made up for the test, in a fixed order.
            key={index}
            title={`Event ${index}`}
            date={new Date(2026, 2, 14 - index)}
            highlighted={highlighted}
          />
        ))}
        <TimelineMore />
      </Timeline>,
    );
  const highlightedItems = (html: string) =>
    [
      ...html.matchAll(
        /<li class="x-govuk-ui-timeline-item"(?<highlighted> data-highlighted="true")?/gu,
      ),
    ].map((item) => item.groups!.highlighted !== undefined);
  // With no event marked, the latest is highlighted, and screen readers hear nothing more, because
  // the order already says it is the latest.
  const latest = events([undefined, undefined, undefined]);
  expect(highlightedItems(latest)).toEqual([true, false, false]);
  expect(latest).not.toContain("x-govuk-ui-visually-hidden");
  // Once any event is marked, only the marked events are, and each says so before its title.
  const marked = events([true, true, false]);
  expect(highlightedItems(marked)).toEqual([true, true, false]);
  expect(marked).toContain(
    '<h3 class="x-govuk-ui-timeline-title"><span class="x-govuk-ui-visually-hidden">New: </span>Event 1</h3>',
  );
  expect(highlightedItems(events([false, undefined, undefined]))).toEqual([false, false, false]);
  // The button is beneath the list, so the list has only the events in it.
  expect(latest).toMatch(
    /<\/ol><div class="x-govuk-ui-timeline-foot"><button[^>]* class="x-govuk-ui-button [^"]*x-govuk-ui-timeline-more"[^>]*><span class="x-govuk-ui-button-label">Show earlier events<\/span>/u,
  );
  expect(latest.match(/<li/gu)).toHaveLength(3);
});

test("a figure is named by its caption's headline, and stats are set in one", () => {
  const figure = renderToStaticMarkup(
    <Figure description="Most buy online.">
      <FigureCaption title="Most licences are bought online" subtitle="2025" />
      <p>A drawing</p>
      <FigureSource>Source: the shop</FigureSource>
      <FigureData>
        <p>The figures</p>
      </FigureData>
    </Figure>,
  );
  const title = /aria-labelledby="(?<id>[^"]+)"/u.exec(figure)?.groups?.id;
  const description = /aria-describedby="(?<id>[^"]+)"/u.exec(figure)?.groups?.id;
  expect(figure).toContain(`id="${title}" class="x-govuk-ui-figure-title"`);
  expect(figure).toContain(
    `id="${description}" class="x-govuk-ui-visually-hidden">Most buy online.`,
  );
  expect(figure).toContain("Show the figures as a table");
  // The caption is the figure's first child, as HTML asks, and the description comes last.
  expect(figure).toMatch(/^<figure[^>]*><figcaption/u);
  expect(figure).toMatch(/Most buy online\.<\/span><\/figure>$/u);
  // Without a caption, the figure has no name, instead of one pointing at nothing.
  expect(renderToStaticMarkup(<Figure>A drawing</Figure>)).not.toContain("aria-labelledby");
  const stats = renderToStaticMarkup(
    <Stats title="Sales are up" source="Source: the shop">
      <Stat label="Sold" value="4,200" />
    </Stats>,
  );
  expect(stats).toMatch(
    /^<figure aria-labelledby="[^"]+"[^>]* class="x-govuk-ui-figure x-govuk-ui-stats"/u,
  );
  expect(stats).toContain("x-govuk-ui-figure-source");
  expect(
    renderToStaticMarkup(
      <Stats>
        <Stat label="Sold" value="4,200" />
      </Stats>,
    ),
  ).not.toContain("figcaption");
  // A change's words are the service's, for another language.
  expect(
    renderToStaticMarkup(
      <Stat
        label="Gwerthwyd"
        value="4,200"
        change={{ value: "400", direction: "up" }}
        labels={{ up: "I fyny" }}
      />,
    ),
  ).toContain(">I fyny <");
});

test("a relative time rounds to its largest whole unit, and a server writes the date", () => {
  const { relative } = defaultRelativeTimeLabels;
  const now = new Date(2026, 9, 17, 12, 0);
  const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000);
  expect(relative(ago(0.5), now)).toBe("just now");
  expect(relative(ago(5), now)).toBe("5 minutes ago");
  expect(relative(ago(3 * 60), now)).toBe("3 hours ago");
  // Figures, never a calendar word, which a rounded gap would sometimes get wrong.
  expect(relative(ago(24 * 60), now)).toBe("1 day ago");
  // 36 hours rounds to 2 days, in the past as in the future.
  expect(relative(ago(36 * 60), now)).toBe("2 days ago");
  expect(relative(ago(-36 * 60), now)).toBe("in 2 days");
  expect(relative(ago(10 * 24 * 60), now)).toBe("1 week ago");
  expect(relative(ago(-5 * 24 * 60), now)).toBe("in 5 days");
  expect(relative(ago(200 * 24 * 60), now)).toBe("7 months ago");
  // On a server, the time where the page is read is unknown, so the date is written instead, in
  // UTC, which the browser writes the same before it takes over. The exact time is local, so it
  // waits for the browser too.
  const date = new Date(Date.UTC(2026, 6, 1, 23, 30));
  const markup = renderToStaticMarkup(<RelativeTime date={date} className="last-call" />);
  expect(markup).toContain('dateTime="2026-07-01T23:30:00.000Z"');
  expect(markup).toContain(">1 July 2026</time>");
  expect(markup).not.toContain("title=");
  expect(markup).toContain('class="x-govuk-ui-relative-time last-call"');
});

test("a record chip links only when given somewhere to go, and a record chip group counts any more", () => {
  const link = renderToStaticMarkup(
    <RecordChip
      href="/companies/tamar"
      media={<Avatar name="Tamar Valley Foundry" shape="square" />}
    >
      Tamar Valley Foundry
    </RecordChip>,
  );
  expect(link).toMatch(
    /^<a href="\/companies\/tamar" class="x-govuk-ui-record-chip" data-link="true">/u,
  );
  expect(link).toContain('<span class="x-govuk-ui-record-chip-label">Tamar Valley Foundry</span>');
  // The avatar is hidden, so the chip is named once, by its label.
  expect(link).toContain('<span class="x-govuk-ui-record-chip-media" aria-hidden="true">');
  const name = renderToStaticMarkup(<RecordChip className="owner">Arthur Balfour</RecordChip>);
  expect(name).toMatch(/^<span class="x-govuk-ui-record-chip owner">/u);
  const group = renderToStaticMarkup(
    <RecordChipGroup aria-label="Contacts" more={2}>
      <RecordChip>Arthur Balfour</RecordChip>
      {null}
      <RecordChip>Lord Salisbury</RecordChip>
    </RecordChipGroup>,
  );
  expect(group.match(/<li>/gu)).toHaveLength(3);
  expect(group).toContain('<span aria-hidden="true">+2</span>');
  expect(group).toContain("and 2 more");
  // Each chip is an item of its own, even among several that a component of the service's own
  // draws, and one that draws none adds no item.
  const Owners = () => (
    <>
      <RecordChip>Arthur Balfour</RecordChip>
      <RecordChip>Lord Salisbury</RecordChip>
    </>
  );
  const Nobody = () => null;
  const drawn = renderToStaticMarkup(
    <RecordChipGroup>
      <Owners />
      <Nobody />
    </RecordChipGroup>,
  );
  expect(drawn.match(/<li><span class="x-govuk-ui-record-chip">/gu)).toHaveLength(2);
  expect(drawn.match(/<li>/gu)).toHaveLength(2);
  expect(renderToStaticMarkup(<RecordChipGroup />)).toBe(
    '<ul class="x-govuk-ui-record-chip-group"></ul>',
  );
});

test("a change summary says what each value was and is, in words screen readers hear", () => {
  const markup = renderToStaticMarkup(
    <ChangeSummary className="history">
      <ChangeSummaryItem label="Owner" from="Lord Rosebery" to="William Gladstone" />
      <ChangeSummaryItem label="Website" to="tamarvalleyfoundry.example" />
    </ChangeSummary>,
  );
  expect(markup).toMatch(/^<dl class="x-govuk-ui-change-summary history">/u);
  expect(markup).toContain('<dt class="x-govuk-ui-change-summary-label">Owner</dt>');
  // An arrow for the eye, hidden from screen readers, which hear words in its place.
  expect(markup).toContain(
    '<span class="x-govuk-ui-visually-hidden">changed from </span><span class="x-govuk-ui-change-summary-from">Lord Rosebery</span><svg class="x-govuk-ui-change-summary-arrow"',
  );
  expect(markup).toMatch(/<svg class="x-govuk-ui-change-summary-arrow"[^>]*aria-hidden="true"/u);
  expect(markup).toContain('<span class="x-govuk-ui-visually-hidden"> to </span>');
  expect(markup).toContain('<span class="x-govuk-ui-change-summary-to">William Gladstone</span>');
  // A value that was not set is None.
  expect(markup).toContain(
    '<span class="x-govuk-ui-change-summary-from"><span class="x-govuk-ui-change-summary-none">None</span></span>',
  );
});

test("a selection bar is gone at none, says how many from a region always in the page, and hangs from a data table", () => {
  const none = renderToStaticMarkup(
    <SelectionBar count={0} onClear={() => {}}>
      <button type="button">Approve</button>
    </SelectionBar>,
  );
  expect(none).toContain('<p class="x-govuk-ui-visually-hidden" role="status"></p>');
  expect(none).toMatch(
    /<section aria-label="Selection" class="x-govuk-ui-selection-bar" hidden="">/u,
  );
  const two = renderToStaticMarkup(
    <SelectionBar count={2} onClear={() => {}} className="applications">
      <button type="button">Approve</button>
    </SelectionBar>,
  );
  expect(two).toContain('role="status">2 selected</p>');
  expect(two).toContain(
    '<section aria-label="Selection" class="x-govuk-ui-selection-bar applications">',
  );
  expect(two).toContain('aria-label="Clear selection"');
  // Given to a Data table, it hangs from a line at the table's foot, after its rows. The rows
  // leave it room only once the page has measured the bar, so the first HTML has none.
  const table = renderToStaticMarkup(
    <DataTable
      label="Applications"
      columns={[{ id: "reference", header: "Reference", cell: (row: string) => row, width: 120 }]}
      rows={["RF-2041"]}
      rowKey={(row) => row}
      rowName={(row) => row}
      selectable
      selectionBar={
        <SelectionBar count={1} onClear={() => {}}>
          <button type="button">Approve</button>
        </SelectionBar>
      }
    />,
  );
  expect(table).toMatch(
    /<\/table><\/div><\/div><\/div><div class="x-govuk-ui-data-table-bar"><p class="x-govuk-ui-visually-hidden" role="status">1 selected<\/p><section aria-label="Selection" class="x-govuk-ui-selection-bar">/u,
  );
  expect(table).not.toContain("x-govuk-ui-data-table-room");
  expect(table).not.toContain("data-bar");
});

test("a board's stages are named groups with their counts, and each card has a menu to move it", () => {
  const markup = renderToStaticMarkup(
    <Board label="Onboarding" onMove={() => {}} className="pipeline">
      <BoardColumn value="introduced" label="Introduced">
        <BoardCard value="tamar" label="Tamar Valley Foundry">
          Tamar Valley Foundry
        </BoardCard>
      </BoardColumn>
      <BoardColumn value="live" label="Live" />
    </Board>,
  );
  // The stages scroll sideways in a Scroll area, inside the named board.
  expect(markup).toContain(
    '<section aria-label="Onboarding" class="x-govuk-ui-board pipeline"><div role="presentation"',
  );
  expect(markup).toContain('class="x-govuk-ui-scroll-area x-govuk-ui-board-scroll"');
  expect(markup).toMatch(
    /<div role="group" aria-labelledby="(?<id>[^"]+)" class="x-govuk-ui-board-column"><h3 id="\k<id>"/u,
  );
  expect(markup).toContain('<span class="x-govuk-ui-visually-hidden">1 card</span>');
  expect(markup).toContain('aria-label="Move Tamar Valley Foundry"');
  // A stage without cards says so.
  expect(markup).toContain('<p class="x-govuk-ui-board-empty">None</p>');
  expect(markup).toContain('<p class="x-govuk-ui-visually-hidden" role="status"></p>');
});
