import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import {
  Aside,
  Attachment,
  Avatar,
  AvatarGroup,
  BackLink,
  Card,
  CardTitle,
  ChevronIcon,
  CookieBanner,
  Feedback,
  FilterChip,
  FilterChips,
  Footer,
  FooterLink,
  Form,
  GOVUKCrown,
  GOVUKLockup,
  GridColumn,
  GridRow,
  Header,
  Heading,
  Inline,
  Input,
  Kbd,
  Link,
  MainWrapper,
  MoreIcon,
  Page,
  SearchIcon,
  ServicePage,
  Stack,
  VisuallyHidden,
  WidthContainer,
} from "x-govuk-ui";
import { brandPaths } from "../../site/brand";

test("pages follow GOV.UK's template, and forms leave validation to themselves", () => {
  const page = renderToStaticMarkup(
    <Page header={<Header />} footer={<Footer />} width={1100}>
      <MainWrapper>
        <GridRow>
          <GridColumn width="two-thirds">Content</GridColumn>
        </GridRow>
      </MainWrapper>
    </Page>,
  );
  // The skip link comes first and goes to the main content.
  expect(page).toMatch(
    /^<div class="x-govuk-ui-page" style="--x-govuk-ui-page-width:1100px"><a href="#main-content"/u,
  );
  // The main content and its column stack their parts, as a Stack does.
  expect(page).toContain(
    '<main id="main-content" class="x-govuk-ui-main-wrapper x-govuk-ui-stack" data-size="large">',
  );
  expect(page).toContain(
    'class="x-govuk-ui-grid-column x-govuk-ui-stack" data-width="two-thirds" data-from="tablet"',
  );
  // A stack and a line space their parts on GOV.UK's scale, 30 and 15 pixels unless given.
  expect(renderToStaticMarkup(<Stack id="page" />)).toBe(
    '<div id="page" class="x-govuk-ui-stack" data-gap="6"></div>',
  );
  expect(renderToStaticMarkup(<Inline gap={2} wrap align="baseline" />)).toBe(
    '<div class="x-govuk-ui-inline" data-gap="2" data-wrap="true" data-align="baseline"></div>',
  );
  // Either can be another element, such as a form, so its parts are spaced with none around them.
  expect(renderToStaticMarkup(<Stack gap={4} render={<form aria-label="Search" />} />)).toBe(
    '<form aria-label="Search" class="x-govuk-ui-stack" data-gap="4"></form>',
  );
  // The header and footer keep their content in width containers, so they line up with the page.
  expect(page.match(/x-govuk-ui-width-container/gu)).toHaveLength(3);
  // With something above the content, the main wrapper leaves GOV.UK's usual space.
  expect(
    renderToStaticMarkup(
      <Page skipLink={null} beforeContent={<BackLink />}>
        <MainWrapper render={<div />}>Content</MainWrapper>
      </Page>,
    ),
  ).toContain(
    '<div id="main-content" class="x-govuk-ui-main-wrapper x-govuk-ui-stack">Content</div>',
  );
  expect(renderToStaticMarkup(<WidthContainer width="40rem" gutters={false} />)).toBe(
    '<div class="x-govuk-ui-width-container" data-gutters="none" style="--x-govuk-ui-container-width:40rem"></div>',
  );
  const form = renderToStaticMarkup(
    <Form validate={() => ({})}>
      <Input name="email" label="Email address" />
    </Form>,
  );
  // The browser's own validation is off, as GOV.UK advises.
  expect(form).toMatch(/^<form novalidate="" class="x-govuk-ui-form">/iu);
  // Nothing is wrong until the form is sent.
  expect(form).not.toContain("x-govuk-ui-error-summary");
  expect(form).not.toContain("aria-invalid");
});

test("a service page puts the usual GOV.UK parts around its content", () => {
  const page = renderToStaticMarkup(
    <ServicePage
      serviceName="Apply for a licence"
      serviceUrl="/apply"
      phase="Beta"
      feedbackUrl="/feedback"
      back="#start"
      footerLinks={<FooterLink href="/accessibility">Accessibility statement</FooterLink>}
      crest="/assets/images/govuk-crest.svg"
      render={(props) => <a data-router="" {...props} />}
    >
      <p>Content</p>
    </ServicePage>,
  );
  // The footer draws the Royal Arms from the image the page is given.
  expect(page).toContain("url(&quot;/assets/images/govuk-crest.svg&quot;)");
  expect(page).toContain("Apply for a licence");
  expect(page).toContain("Beta");
  expect(page).toContain('href="#start"');
  expect(page).toContain("<main");
  expect(page).toContain('data-width="two-thirds"');
  expect(page).toContain("Accessibility statement");
  // Every link the page makes goes through the router: the header's, the service's name, the
  // feedback link and the Back link.
  expect(page.match(/<a data-router=""/gu)).toHaveLength(4);
  // Without links of its own, the footer has no placeholder support links, and the phase banner
  // no placeholder feedback link.
  const bare = renderToStaticMarkup(
    <ServicePage serviceName="Apply" phase="Beta">
      Content
    </ServicePage>,
  );
  expect(bare).not.toContain("x-govuk-ui-footer-links");
  expect(bare).toContain("Beta");
  expect(bare).not.toContain("give your feedback");
  expect(bare).not.toContain("data-crest");
  // A header or footer of your own replaces the usual one.
  const own = renderToStaticMarkup(
    <ServicePage serviceName="Apply" header={<header>Own header</header>}>
      Content
    </ServicePage>,
  );
  expect(own).toContain("Own header");
  expect(own).not.toContain("x-govuk-ui-service-navigation");
});

test("links, cards, avatars and page parts follow GOV.UK and name themselves", () => {
  const link = renderToStaticMarkup(
    <Link href="/photos" newTab visited={false}>
      Photo rules
    </Link>,
  );
  expect(link).toContain('target="_blank"');
  expect(link).toContain('rel="noreferrer noopener"');
  expect(link).toContain("Photo rules (opens in new tab)");
  expect(link).toContain("data-no-visited");
  expect(renderToStaticMarkup(<VisuallyHidden> name</VisuallyHidden>)).toContain(
    'class="x-govuk-ui-visually-hidden"',
  );
  const card = renderToStaticMarkup(
    <Card>
      <CardTitle href="/apply" headingLevel={3}>
        Apply
      </CardTitle>
    </Card>,
  );
  expect(card).toContain('<h3 class="x-govuk-ui-card-title"><a href="/apply"');
  const avatar = renderToStaticMarkup(<Avatar name="Tony Blair" />);
  expect(avatar).toContain('role="img"');
  expect(avatar).toContain('aria-label="Tony Blair"');
  expect(avatar).toContain(">TB<");
  expect(avatar).not.toContain("data-shape");
  // An organisation's avatar is square, and named by the organisation.
  const organisation = renderToStaticMarkup(<Avatar name="Tamar Valley Foundry" shape="square" />);
  expect(organisation).toContain('data-shape="square"');
  expect(organisation).toContain('aria-label="Tamar Valley Foundry"');
  expect(renderToStaticMarkup(<AvatarGroup more={3} />)).toContain("and 3 more");
  expect(renderToStaticMarkup(<Aside title="Related content" />)).toMatch(
    /<aside class="x-govuk-ui-aside" aria-labelledby="(?<id>[^"]+)"><h2 id="\k<id>"/u,
  );
  const attachment = renderToStaticMarkup(
    <Attachment
      title="Fees"
      href="/fees.pdf"
      format="PDF"
      size="245 KB"
      pages={12}
      accessibleFormatEmail="a@b.gov.uk"
    />,
  );
  expect(attachment).toContain("PDF, 245 KB, 12 pages");
  expect(attachment).toContain("mailto:a@b.gov.uk");
  const banner = renderToStaticMarkup(<CookieBanner serviceName="Apply for a licence" />);
  expect(banner).toContain('aria-label="Cookies on Apply for a licence"');
  expect(banner).toContain("Accept analytics cookies");
  expect(renderToStaticMarkup(<CookieBanner choice="accepted" />)).toBe("");
  const feedback = renderToStaticMarkup(<Feedback />);
  expect(feedback).toContain("Is this page useful?");
  expect(feedback).toContain(
    'No<span class="x-govuk-ui-visually-hidden"> this page is not useful</span>',
  );
  const chips = renderToStaticMarkup(
    <FilterChips label="Filter by status" defaultValue={["new"]}>
      <FilterChip value="new" count={3}>
        New
      </FilterChip>
    </FilterChips>,
  );
  expect(chips).toContain('aria-label="Filter by status"');
  expect(chips).toContain('aria-pressed="true"');
  expect(renderToStaticMarkup(<Kbd variant="outline">⌘ K</Kbd>)).toContain(
    'data-variant="outline"',
  );
});

test("GOV.UK's marks are decorative unless named, and the workbench's own marks match its files", async () => {
  const lockup = renderToStaticMarkup(<GOVUKLockup />);
  expect(lockup).toContain('aria-hidden="true"');
  expect(lockup).toContain('viewBox="0 0 324 60"');
  expect(lockup).toContain("x-govuk-ui-logo-dot");
  expect(renderToStaticMarkup(<GOVUKCrown aria-label="GOV.UK" />)).toContain('role="img"');
  // The workbench's brand draws the same shapes as the files in site/assets/brand.
  const shapes = async (name: string) =>
    [
      ...(await Bun.file(`site/assets/brand/${name}.svg`).text()).matchAll(/ d="(?<path>[^"]+)"/gu),
    ].map((match) => match.groups!.path);
  for (const colour of ["black", "white"]) {
    expect(await shapes(`x-govuk-ui-crown-${colour}`)).toEqual([brandPaths.crown]);
    expect(await shapes(`x-govuk-ui-wordmark-${colour}`)).toEqual([
      brandPaths.wordmark,
      brandPaths.slash,
    ]);
    expect(await shapes(`x-govuk-ui-lockup-${colour}`)).toEqual([
      brandPaths.crown,
      brandPaths.wordmark,
      brandPaths.slash,
    ]);
  }
  expect(await shapes("favicon")).toEqual([brandPaths.crown]);
});

test("visually hidden words can be another element, such as a heading only screen readers hear", () => {
  expect(
    renderToStaticMarkup(
      <VisuallyHidden render={(props) => <h1 {...props} />}>Chats</VisuallyHidden>,
    ),
  ).toBe('<h1 class="x-govuk-ui-visually-hidden">Chats</h1>');
});

test("the library's own icons are hidden from screen readers, unless a service names one", () => {
  expect(renderToStaticMarkup(<MoreIcon />)).toContain('aria-hidden="true"');
  const named = renderToStaticMarkup(<SearchIcon aria-label="Search" />);
  expect(named).toContain('role="img"');
  expect(named).not.toContain("aria-hidden");
  expect(renderToStaticMarkup(<ChevronIcon direction="right" className="next" />)).toContain(
    'class="x-govuk-ui-chevron next" data-direction="right"',
  );
});

test("a footer's copyright links to Crown copyright, to a service's own terms, or to nothing", () => {
  const crown = renderToStaticMarkup(<Footer />);
  expect(crown).toContain('href="https://www.nationalarchives.gov.uk/');
  const own = renderToStaticMarkup(
    <Footer crown={false} copyright="© Example Ltd" copyrightUrl="/copyright" />,
  );
  expect(own).toContain(
    '<a class="x-govuk-ui-footer-link x-govuk-ui-footer-copyright" href="/copyright">© Example Ltd</a>',
  );
  const none = renderToStaticMarkup(
    <Footer crown={false} copyright="© Example Ltd" copyrightUrl={null} />,
  );
  expect(none).toContain('<span class="x-govuk-ui-footer-copyright">© Example Ltd</span>');
  expect(none).not.toContain("crown-copyright");
  // A router's link stands in for the line's anchor, with its look.
  const routed = renderToStaticMarkup(
    <Footer
      crown={false}
      copyright="© Example Ltd"
      copyrightUrl="/copyright"
      copyrightRender={(given: object) => <a data-router="" {...given} />}
    />,
  );
  expect(routed).toMatch(
    /<a data-router="" class="x-govuk-ui-footer-link x-govuk-ui-footer-copyright" href="\/copyright">© Example Ltd<\/a>/u,
  );
});

test("a stack's spacing comes after the margins of the parts it holds", async () => {
  // Each part sets its own margin at the stack's specificity, so the stack's stylesheet is last.
  const imports = [
    ...(await Bun.file("packages/core/src/styles.css").text()).matchAll(
      /@import "(?<path>[^"]+)"/gu,
    ),
  ].map(({ groups }) => groups!.path);
  expect(imports.at(-1)).toBe("./styles/stack.css");
});

test("a heading's level is its element, and its size follows the level unless one is given", () => {
  const sizes = { 1: "large", 2: "medium", 3: "small", 4: "small", 5: "small", 6: "small" };
  for (const level of [1, 2, 3, 4, 5, 6] as const) {
    expect(renderToStaticMarkup(<Heading level={level}>Your details</Heading>)).toBe(
      `<h${level} class="x-govuk-ui-heading" data-size="${sizes[level]}">Your details</h${level}>`,
    );
  }
  // Without a level it is the page's heading.
  expect(renderToStaticMarkup(<Heading>Your details</Heading>)).toMatch(/^<h1 [^>]*large/u);
  // A size of its own takes the level's place, and a service's attributes go on the heading.
  expect(
    renderToStaticMarkup(
      <Heading level={2} size="extra-large" id="details" className="mine">
        Your details
      </Heading>,
    ),
  ).toBe(
    '<h2 id="details" class="x-govuk-ui-heading mine" data-size="extra-large">Your details</h2>',
  );
});
