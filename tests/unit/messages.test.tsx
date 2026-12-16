import { expect, test } from "bun:test";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  EmptyState,
  EmptyStateTitle,
  LabelsProvider,
  Link,
  NotificationBanner,
  NotificationBannerClose,
  NotificationBannerContent,
  NotificationBannerHeader,
  NotificationBannerRoot,
  NotificationBannerTitle,
  Panel,
  Progress,
  Prose,
  RichText,
  Skeleton,
  Spinner,
  Tag,
} from "x-govuk-ui";
import { parseHtmlTree, safeAddress, safeStyle } from "../../packages/core/src/html-tree";

test("rich text draws the Editor's HTML on the server, with only what a document may hold", () => {
  const html = renderToStaticMarkup(
    <RichText
      className="mine"
      html={
        '<h2>Who can apply</h2><p>You <strong>can</strong> apply if you are <a href="https://www.gov.uk/">13 or over</a>.</p><ul><li>salmon</li><li>trout</li></ul>'
      }
    />,
  );
  expect(html).toContain('<div class="x-govuk-ui-rich-text x-govuk-ui-prose mine">');
  expect(html).toContain("<h2>Who can apply</h2>");
  expect(html).toContain("<strong>can</strong>");
  expect(html).toContain('<a href="https://www.gov.uk/">13 or over</a>');
  expect(html).toContain("<ul><li>salmon</li><li>trout</li></ul>");
  // Code is coloured by its syntax on the server, as Code block and the Editor colour it.
  expect(
    renderToStaticMarkup(<RichText html={'<pre data-language="ts">const fee = "free";</pre>'} />),
  ).toContain(
    '<pre data-language="ts"><code><span class="x-govuk-ui-code-keyword">const</span> fee <span class="x-govuk-ui-code-sign">=</span>',
  );
  // Scripts, frames, handlers, styles other than colour, and links that run code are dropped.
  const hostile = renderToStaticMarkup(
    <RichText
      html={
        '<p onclick="steal()">Hi<script>steal()</script><iframe src="x"></iframe> <a href="javascript:steal()">link</a> <mark style="color: #ca3535; position: fixed">red</mark> <img src="x" onerror="steal()"></p>'
      }
    />,
  );
  expect(hostile).not.toMatch(/onclick|onerror|script|iframe|javascript|position/u);
  expect(hostile).toContain("<a>link</a>");
  expect(hostile).toContain('<mark style="color:#ca3535">red</mark>');
  // Inline code keeps its colours, as the Editor writes them on the code.
  expect(
    renderToStaticMarkup(
      <RichText
        html={'<p><code style="background-color: #ffee80; position: fixed">fee</code></p>'}
      />,
    ),
  ).toContain('<code style="background-color:#ffee80">fee</code>');
  // A part for inline code is given the colours as React takes a style, and attributes it can
  // spread onto an element.
  expect(
    renderToStaticMarkup(
      <RichText
        html={'<p><code style="color: #ca3535">fee</code></p>'}
        components={{
          code: ({ attributes, style, children }) => (
            <code {...attributes} style={style} className="service-code">
              {children}
            </code>
          ),
        }}
      />,
    ),
  ).toContain('<code style="color:#ca3535" class="service-code">fee</code>');
  // An address is read as the browser reads it, which drops tabs and line breaks anywhere and
  // control characters at its ends, so no spelling of a script's scheme gets through.
  const spellings = [
    "java&#9;script:steal()",
    "java\nscript:steal()",
    "&#1;javascript:steal()",
    " JAVASCRIPT:steal()",
    "vbscript:steal()",
    "data:text/html,<script>steal()</script>",
  ];
  const tree = parseHtmlTree(
    spellings
      .map((href) => `<a href="${href}">a</a><img src="${href}"><video poster="${href}"></video>`)
      .join(""),
  );
  const kept = JSON.stringify(tree);
  expect(kept).not.toMatch(/"(?:href|src|poster)"/u);
  expect(safeAddress("https://www.gov.uk/x")).toBe("https://www.gov.uk/x");
  expect(safeAddress("/relative#part")).toBe("/relative#part");
  expect(safeAddress("data:image/svg+xml,<svg/>", { allow: "image" })).toBeNull();
  expect(safeAddress("data:image/png;base64,AA==", { allow: "image" })).not.toBeNull();
  expect(safeAddress("data:application/pdf;base64,AA==", { allow: "file" })).not.toBeNull();
  expect(safeAddress("data:text/html,x", { allow: "file" })).toBeNull();
  // Attachments, galleries and mentions, as the Editor writes them.
  const attached = renderToStaticMarkup(
    <RichText
      html={
        '<div data-gallery=""><figure data-attachment="" data-content-type="image/png"><img src="/a.png" alt="A"><figcaption>One</figcaption></figure><figure data-attachment="" data-content-type="image/png"><img src="/b.png" alt="B"></figure></div><p>Ask <span data-mention="person" data-value="baldwin">Stanley Baldwin</span></p>'
      }
    />,
  );
  expect(attached).toContain('<div data-gallery="" data-count="2">');
  expect(attached).toContain(
    '<img src="/a.png" alt="A" loading="lazy"/><figcaption>One</figcaption>',
  );
  expect(attached).toContain(
    '<span data-mention="person" data-value="baldwin">Stanley Baldwin</span>',
  );
  // Markdown, as an Editor with that format writes it.
  expect(
    renderToStaticMarkup(<RichText markdown={"## Heading\n\n*italic* and ~~struck~~"} />),
  ).toContain("<h2>Heading</h2>\n<p><em>italic</em> and <del>struck</del></p>");
});

test("a style keeps colours in any notation that can only be read as one colour", () => {
  const kept = [
    "#ca3535",
    "red",
    "rgb(202, 53, 53)",
    "rgb(202 53 53 / 50%)",
    "hsl(0deg 58% 50%)",
    "oklch(55% 0.18 25)",
    "var(--service-brand)",
    "var(--service-brand, #ca3535)",
    "color-mix(in oklch, red 40%, white)",
    "rgb(from red r g b / 50%)",
  ];
  for (const colour of kept) {
    expect(safeStyle(`color: ${colour}; background-color: ${colour}`)).toBe(
      `color: ${colour}; background-color: ${colour}`,
    );
  }
  // Each of these could end somewhere else to another CSS parser, or load something, or outrank
  // the page's own rules.
  const refused = [
    String.raw`\"`,
    '"x',
    "'x'",
    "red\nblue",
    "red !important",
    "rgb(1, 2, 3",
    "rgb(1, 2, 3))",
    "var(--x, url(pixel.gif))",
    "image(red)",
    "red /* x */",
  ];
  for (const colour of refused) {
    expect(safeStyle(`color: ${colour}`)).toBe("");
  }
  expect(safeStyle("color: red; position: fixed; background-image: url(x)")).toBe("color: red");
});

test("status components carry their roles and are quiet where they should be", () => {
  expect(renderToStaticMarkup(<Tag colour="green">Approved</Tag>)).toBe(
    '<strong class="x-govuk-ui-tag" data-colour="green">Approved</strong>',
  );
  const spinner = renderToStaticMarkup(<Spinner label="Loading results" />);
  expect(spinner).toContain('role="status"');
  expect(spinner).toContain("Loading results");
  expect(renderToStaticMarkup(<Spinner />)).not.toContain("role=");
  expect(
    renderToStaticMarkup(<Skeleton lines={3} />).match(/x-govuk-ui-skeleton-line/gu),
  ).toHaveLength(3);
  expect(renderToStaticMarkup(<Skeleton />)).toContain('aria-hidden="true"');
  const progress = renderToStaticMarkup(<Progress label="Uploading" value={100} />);
  expect(progress).toContain('role="progressbar"');
  expect(progress).toContain('data-success="true"');
  const important = renderToStaticMarkup(<NotificationBanner>Seven days left</NotificationBanner>);
  expect(important).toContain('role="region"');
  expect(important).toContain(">Important</h2>");
  const success = renderToStaticMarkup(
    <NotificationBanner type="success">Sent</NotificationBanner>,
  );
  expect(success).toContain('role="alert"');
  expect(success).toContain('data-sound-enter="success"');
  // A banner is its parts, so a banner composed from them matches.
  expect(
    renderToStaticMarkup(
      <NotificationBanner id="notice" title="Deadline" titleLevel={3}>
        Seven days left
      </NotificationBanner>,
    ).replace(/_R_[^"]*_/gu, "title"),
  ).toBe(
    renderToStaticMarkup(
      <NotificationBannerRoot id="notice" titleId="title">
        <NotificationBannerHeader>
          <NotificationBannerTitle level={3}>Deadline</NotificationBannerTitle>
        </NotificationBannerHeader>
        <NotificationBannerContent>Seven days left</NotificationBannerContent>
      </NotificationBannerRoot>,
    ),
  );
  expect(renderToStaticMarkup(<Panel title="Application complete" />)).toContain(
    '<h1 class="x-govuk-ui-panel-title">Application complete</h1>',
  );
  expect(
    renderToStaticMarkup(
      <EmptyState size="small">
        <EmptyStateTitle level={3}>No results</EmptyStateTitle>
      </EmptyState>,
    ),
  ).toContain('<h3 class="x-govuk-ui-empty-state-title">No results</h3>');
});

test("a notification banner is GOV.UK's alone until a service makes it dismissible", () => {
  const plain = (markup: string) => markup.replace(/_R_[^"]*_/gu, "title");
  // By default, a banner has no container and no ×, and its markup is as it always was.
  expect(
    plain(renderToStaticMarkup(<NotificationBanner>Seven days left</NotificationBanner>)),
  ).toBe(
    '<div class="x-govuk-ui-notification-banner" data-type="important" role="region" aria-labelledby="title"><div class="x-govuk-ui-notification-banner-header"><h2 id="title" class="x-govuk-ui-notification-banner-title">Important</h2></div><div class="x-govuk-ui-notification-banner-content">Seven days left</div></div>',
  );
  expect(
    plain(renderToStaticMarkup(<NotificationBanner type="success">Sent</NotificationBanner>)),
  ).toBe(
    '<div class="x-govuk-ui-notification-banner" data-type="success" role="alert" aria-labelledby="title" tabindex="-1" data-sound-enter="success"><div class="x-govuk-ui-notification-banner-header"><h2 id="title" class="x-govuk-ui-notification-banner-title">Success</h2></div><div class="x-govuk-ui-notification-banner-content">Sent</div></div>',
  );
  // Dismissible, it sits in a container, and its bar ends in a × that plays the close sound.
  const success = renderToStaticMarkup(
    <NotificationBanner type="success" dismissible className="mine" data-mine="">
      Sent
    </NotificationBanner>,
  );
  expect(success).toStartWith(
    '<div class="x-govuk-ui-notification-banner-container" data-sound-enter="success"><div data-mine="" class="x-govuk-ui-notification-banner mine" data-type="success" role="alert"',
  );
  // The container is what arrives on the page, so it takes the success sound from the banner.
  expect(success.match(/data-sound-enter/gu)).toHaveLength(1);
  expect(success).toMatch(
    /<\/h2><button aria-label="Dismiss notification" data-sound="close" type="button" class="[^"]* x-govuk-ui-notification-banner-close"/u,
  );
  // A banner closed from the start renders nothing, controlled or not.
  expect(renderToStaticMarkup(<NotificationBanner open={false}>Sent</NotificationBanner>)).toBe("");
  expect(
    renderToStaticMarkup(
      <NotificationBanner dismissible defaultOpen={false}>
        Sent
      </NotificationBanner>,
    ),
  ).toBe("");
  // The titles and the ×'s name come from the banner's labels, then a LabelsProvider, then the
  // defaults. A banner's own title comes first of all.
  const welsh = (banner: ReactNode) =>
    renderToStaticMarkup(
      <LabelsProvider
        labels={{
          notificationBanner: {
            important: "Pwysig",
            success: "Llwyddiant",
            dismiss: "Cau'r hysbysiad",
          },
        }}
      >
        {banner}
      </LabelsProvider>,
    );
  expect(welsh(<NotificationBanner>Sent</NotificationBanner>)).toContain(">Pwysig</h2>");
  expect(welsh(<NotificationBanner type="success">Sent</NotificationBanner>)).toContain(
    ">Llwyddiant</h2>",
  );
  expect(welsh(<NotificationBanner title="Dyddiad cau">Sent</NotificationBanner>)).toContain(
    ">Dyddiad cau</h2>",
  );
  expect(welsh(<NotificationBanner dismissible>Sent</NotificationBanner>)).toContain(
    'aria-label="Cau&#x27;r hysbysiad"',
  );
  const own = welsh(
    <NotificationBanner dismissible labels={{ important: "Sylw", dismiss: "Cuddio" }}>
      Sent
    </NotificationBanner>,
  );
  expect(own).toContain(">Sylw</h2>");
  expect(own).toContain('aria-label="Cuddio"');
  // A dismissible banner is its parts too.
  expect(
    plain(
      renderToStaticMarkup(
        <NotificationBanner dismissible title="Deadline">
          Seven days left
        </NotificationBanner>,
      ),
    ),
  ).toBe(
    plain(
      renderToStaticMarkup(
        <NotificationBannerRoot dismissible>
          <NotificationBannerHeader>
            <NotificationBannerTitle>Deadline</NotificationBannerTitle>
            <NotificationBannerClose />
          </NotificationBannerHeader>
          <NotificationBannerContent>Seven days left</NotificationBannerContent>
        </NotificationBannerRoot>,
      ),
    ),
  );
  // The example shows the × only once it is dismissible, so its part is checked here. It gives a
  // service's class, data and style to its button, beside its own.
  const close = renderToStaticMarkup(
    <NotificationBannerRoot dismissible>
      <NotificationBannerClose className="mine" data-mine="" style={{ color: "red" }} />
    </NotificationBannerRoot>,
  );
  const button = /<button [^>]*>/u.exec(close)?.[0];
  expect(button).toContain('class="x-govuk-ui-button');
  expect(button).toContain('x-govuk-ui-notification-banner-close mine"');
  expect(button).toContain('data-mine=""');
  expect(button).toContain('style="color:red"');
  expect(() => renderToStaticMarkup(<NotificationBannerClose />)).toThrow(
    "NotificationBannerClose must be inside NotificationBannerRoot.",
  );
});

test("a service's tabIndex, aria-labelledby and arrival cue reach a notification banner over its own", () => {
  const plain = (markup: string) => markup.replace(/_R_[^"]*_/gu, "title");
  const opening = (markup: string) => plain(/<div [^>]*>/u.exec(markup)?.[0] ?? "");
  // Without them, a banner is named by its title, and only a success banner takes focus.
  expect(opening(renderToStaticMarkup(<NotificationBanner>Sent</NotificationBanner>))).toBe(
    '<div class="x-govuk-ui-notification-banner" data-type="important" role="region" aria-labelledby="title">',
  );
  expect(
    opening(renderToStaticMarkup(<NotificationBanner type="success">Sent</NotificationBanner>)),
  ).toContain('aria-labelledby="title" tabindex="-1" data-sound-enter="success"');
  // A service's own come first.
  const important = opening(
    renderToStaticMarkup(
      <NotificationBanner tabIndex={-1} aria-labelledby="page-heading">
        Sent
      </NotificationBanner>,
    ),
  );
  expect(important).toContain('aria-labelledby="page-heading"');
  expect(important).toContain('tabindex="-1"');
  const success = opening(
    renderToStaticMarkup(
      <NotificationBanner type="success" tabIndex={0} data-sound-enter="notification">
        Sent
      </NotificationBanner>,
    ),
  );
  expect(success).toContain('tabindex="0"');
  expect(success).toContain('data-sound-enter="notification"');
  // A dismissible banner arrives in its container, which carries the cue.
  const dismissible = renderToStaticMarkup(
    <NotificationBanner type="success" dismissible data-sound-enter="notification">
      Sent
    </NotificationBanner>,
  );
  expect(opening(dismissible)).toBe(
    '<div class="x-govuk-ui-notification-banner-container" data-sound-enter="notification">',
  );
});

test("rich text draws chosen elements with parts, and moves its headings down the page", () => {
  const html = renderToStaticMarkup(
    <RichText
      markdown={[
        "# Your licence",
        "",
        "Read [the byelaws](https://www.gov.uk/).",
        "",
        "```ts",
        "const fee = 0;",
        "```",
        "",
        "| Licence | Fee |",
        "| --- | ---: |",
        "| Junior | £0 |",
      ].join("\n")}
      headingOffset={1}
      components={{
        a: ({ attributes, children }) => <Link href={attributes.href}>{children}</Link>,
        pre: ({ attributes, text }) => (
          <output data-language={attributes["data-language"]}>{text}</output>
        ),
      }}
    />,
  );
  // A reply's top heading sits under the page's.
  expect(html).toContain("<h2>Your licence</h2>");
  // The link is the library's Link, and the code block a part given its code and its language.
  expect(html).toMatch(/<a [^>]*href="https:\/\/www.gov.uk\/"[^>]*class="x-govuk-ui-link"/u);
  expect(html).toContain('<output data-language="ts">const fee = 0;</output>');
  // A column Markdown aligns to the right keeps its alignment.
  expect(html).toContain('<td style="text-align:right">£0</td>');
});

test("rich text leaves out the line breaks between a table's rows and cells, where HTML has no text", () => {
  type Node = ReturnType<typeof parseHtmlTree>[number];
  // Each text node inside a table part, as "part: text".
  const strays = (nodes: Node[], parent = ""): string[] =>
    nodes.flatMap((node) => {
      if (node.type === "element") {
        return strays(node.children, node.tag);
      }
      if (["table", "thead", "tbody", "tr"].includes(parent)) {
        return [`${parent}: ${JSON.stringify(node.text)}`];
      }
      return [];
    });
  // A Markdown table, and one the Editor's Source lays out with one block on each line.
  const markdown = renderToStaticMarkup(
    <RichText markdown={"| Licence | Fee |\n| --- | ---: |\n| Junior | £0 |\n| Adult | £35 |"} />,
  );
  expect(markdown).toContain("<table><thead><tr><th>Licence</th>");
  expect(markdown).toContain("</tr></thead><tbody><tr><td>Junior</td>");
  const tree = parseHtmlTree(
    "<table>\n  <tbody>\n    <tr>\n      <td> Junior </td>\n      <td>£0</td>\n    </tr>\n  </tbody>\n</table>",
  );
  expect(strays(tree)).toEqual([]);
  // A cell's own spaces stay, as they are its text.
  expect(JSON.stringify(tree)).toContain('" Junior "');
});

test("prose sets plain elements in GOV.UK's body text, and takes a class of a service's own", () => {
  expect(
    renderToStaticMarkup(
      <Prose className="profile">
        <p>Your details</p>
      </Prose>,
    ),
  ).toBe('<div class="x-govuk-ui-prose profile"><p>Your details</p></div>');
});

test("an empty state can be the whole page, headed at level 1", () => {
  expect(
    renderToStaticMarkup(
      <EmptyState>
        <EmptyStateTitle level={1}>Sorry, the service is unavailable</EmptyStateTitle>
      </EmptyState>,
    ),
  ).toContain('<h1 class="x-govuk-ui-empty-state-title">Sorry, the service is unavailable</h1>');
});

test("rich text takes its document as html or as markdown, not both", () => {
  // @ts-expect-error TypeScript reports a document given both ways.
  const both = renderToStaticMarkup(<RichText html="<p>As HTML</p>" markdown="As Markdown" />);
  // If both reach it anyway, as from JavaScript, it draws the HTML.
  expect(both).toContain("<p>As HTML</p>");
  expect(both).not.toContain("As Markdown");
});
