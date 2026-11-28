import { expect, test } from "bun:test";
import {
  defaultEditorLabels,
  defaultEditorToolbar,
  Editor,
  EditorBox,
  EditorContent,
  EditorControl,
  EditorLabel,
  type EditorProps,
  EditorRoot,
  EditorToolbar,
  editorToolbarGroups,
  useEditor,
} from "@x-govuk-ui/jorjorwel";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  BackLink,
  Button,
  Calendar,
  Checkbox,
  Checkboxes,
  CheckboxesRoot,
  ChoiceConditional,
  ChoiceControl,
  ChoiceDivider,
  ChoiceHint,
  ChoiceLabel,
  ChoiceList,
  ChoiceRoot,
  Combobox,
  ComboboxControl,
  ContextMenu,
  ContextMenuTrigger,
  CookieBanner,
  DateInput,
  DateInputControl,
  dateFromParts,
  ErrorMessage,
  ErrorSummary,
  ErrorSummaryItem,
  Feedback,
  Field,
  FieldBinding,
  Fieldset,
  FieldsetLegend,
  FieldsetRoot,
  FileUpload,
  FileUploadControl,
  FilterChip,
  FilterChips,
  Form,
  FormStep,
  FormSteps,
  FormStepsBack,
  FormStepsProgress,
  FormStepsProvider,
  FormStepsSummary,
  Hint,
  Input,
  InputControl,
  InputOTP,
  InputOTPControl,
  Label,
  LabelsProvider,
  MultiSelect,
  MultiSelectControl,
  Pagination,
  passwordStrength,
  Radio,
  Radios,
  RadiosRoot,
  SearchBox,
  Select,
  SelectControl,
  SelectItem,
  Slider,
  SliderControl,
  SliderLabel,
  SliderRoot,
  SliderValue,
  Switch,
  SwitchControl,
  Textarea,
  TextareaControl,
  TimeInput,
  TimeInputControl,
  ToggleGroup,
  ToggleGroupItem,
  Tree,
  TreeControl,
  TreeItem,
  type TreeNode,
  TreeSelect,
  TreeSelectControl,
  treeBranches,
  useBoundField,
  useControllableState,
  useControlProps,
  useField,
  useFormSteps,
  validateWith,
} from "x-govuk-ui";
import { z } from "zod";
import { fieldOf } from "../../packages/core/src/form";
import { browserStorage } from "../../packages/core/src/stored-state";
import {
  ancestorsOf,
  indexTree,
  labelHas,
  searchTree,
  visibleValues,
} from "../../packages/core/src/tree-data";
import type * as LexicalLink from "../../packages/jorjorwel/node_modules/@lexical/link/dist/index.js";
import type * as LexicalList from "../../packages/jorjorwel/node_modules/@lexical/list/dist/index.js";
import type * as LexicalRichText from "../../packages/jorjorwel/node_modules/@lexical/rich-text/dist/index.js";
import type * as Lexical from "../../packages/jorjorwel/node_modules/lexical/dist/index.js";
import { AttachmentNode } from "../../packages/jorjorwel/src/editor-attachments";
import { registerClipboard } from "../../packages/jorjorwel/src/editor-clipboard";
import {
  $insertAtCursor,
  $toggleInlineCode,
  $toggleQuote,
} from "../../packages/jorjorwel/src/editor-commands";
import { controlIcons } from "../../packages/jorjorwel/src/editor-controls";
import {
  $createMentionNode,
  MentionNode,
  matchPosition,
  punctuationChooses,
} from "../../packages/jorjorwel/src/editor-prompt";

test("input connects labels, hints, errors and caller descriptions", () => {
  const html = renderToStaticMarkup(
    <Input
      id="email"
      label="Email address"
      hint="Use your personal email."
      errorMessage="Enter an email address."
      aria-describedby="privacy"
      name="email"
    />,
  );
  expect(html).toContain('for="email"');
  expect(html).toContain('aria-describedby="privacy email-hint email-error"');
  expect(html).toContain('id="email-hint"');
  expect(html).toContain('id="email-error"');
  expect(html).toContain('aria-invalid="true"');
  const numericHint = renderToStaticMarkup(<Input id="count" label="Count" hint={0} />);
  expect(numericHint).toContain('aria-describedby="count-hint"');
  expect(numericHint).toContain('id="count-hint" class="x-govuk-ui-hint">0</div>');
});

test("field parts connect any control to its label, hint and error", () => {
  function Reference({ errorMessage }: { errorMessage?: string }) {
    const hint = "It is on your letter.";
    const field = useField({ id: "reference", hint, errorMessage });
    return (
      <Field invalid={field.invalid}>
        <Label htmlFor={field.id}>Reference</Label>
        <Hint id={field.hintId}>{hint}</Hint>
        <select {...field.controlProps} />
        <ErrorMessage id={field.errorId}>{errorMessage}</ErrorMessage>
      </Field>
    );
  }
  const valid = renderToStaticMarkup(<Reference />);
  expect(valid).toContain('<select id="reference" aria-describedby="reference-hint">');
  expect(valid).not.toContain("data-invalid");
  expect(valid).not.toContain("aria-invalid");
  expect(valid).not.toContain("x-govuk-ui-error");
  const invalid = renderToStaticMarkup(<Reference errorMessage="Enter your reference." />);
  expect(invalid).toContain('data-invalid="true"');
  expect(invalid).toContain(
    'aria-describedby="reference-hint reference-error" aria-invalid="true"',
  );
  expect(invalid).toContain('id="reference-error" role="alert"');
  expect(renderToStaticMarkup(<Hint />)).toBe("");
  const otp = renderToStaticMarkup(
    <InputOTP id="code" label="Code" hint="Sent by text" errorMessage="Enter the code." />,
  );
  expect(otp).toContain('for="code"');
  expect(otp).toContain('aria-describedby="code-hint code-error"');
});

test("a bound field gives its parts and a control of your own their ids, and its Form's error", () => {
  function Control(props: { "aria-describedby"?: string }) {
    return <select {...useControlProps(props)} />;
  }
  const bound = (errorMessage?: string, own?: string) =>
    renderToStaticMarkup(
      <Field controlId="reference" name="reference" hasHint errorMessage={errorMessage}>
        <Label>Reference</Label>
        <Hint>It is on your letter.</Hint>
        <ErrorMessage />
        <Control aria-describedby={own} />
      </Field>,
    );
  const valid = bound();
  expect(valid).toContain('<label for="reference"');
  expect(valid).toContain('id="reference-hint"');
  expect(valid).toContain(
    '<select aria-describedby="reference-hint" id="reference" name="reference">',
  );
  expect(valid).not.toContain("data-invalid");
  const invalid = bound("Enter your reference.", "terms");
  expect(invalid).toContain('data-invalid="true"');
  expect(invalid).toContain('id="reference-error" role="alert"');
  expect(invalid).toContain(
    'aria-describedby="terms reference-hint reference-error" id="reference" name="reference" aria-invalid="true"',
  );
  // A field inside a bound field is never bound to it.
  const nested = renderToStaticMarkup(
    <Field controlId="outer">
      <Field>
        <Label htmlFor="inner">Inner</Label>
      </Field>
      <Field>
        <Label>Unbound</Label>
      </Field>
    </Field>,
  );
  expect(nested).toContain('for="inner"');
  expect(nested).not.toContain('for="outer"');
  // Outside a bound field, a control's props are as given.
  expect(renderToStaticMarkup(<Control aria-describedby="own" />)).toBe(
    '<select aria-describedby="own"></select>',
  );
});

/**
 * Markup with each tag's attributes in order, and without the ids Base UI generates, which depend
 * on how deep a part sits in the tree.
 */
function normalised(html: string) {
  return html
    .replace(/ data-id="base-ui-[^"]*"/gu, "")
    .replace(
      /<(?<tag>[a-z]+)(?<attributes>(?: [^\s=>]+(?:="[^"]*")?)*)(?<end>\s*\/?)>/gu,
      (_, tag, attributes, end) => {
        const sorted = (attributes.match(/ [^\s=>]+(?:="[^"]*")?/gu) ?? []).sort().join("");
        return `<${tag}${sorted}${end}>`;
      },
    );
}

test("input, textarea and select are their parts in a bound field, so a composed one matches", () => {
  const composed = (control: ReactNode) =>
    normalised(
      renderToStaticMarkup(
        <Field controlId="name" name="name" hasHint errorMessage="Enter your name.">
          <Label>Name</Label>
          <Hint>As on your passport.</Hint>
          <ErrorMessage />
          {control}
        </Field>,
      ),
    );
  const field = { id: "name", name: "name", hint: "As on your passport." } as const;
  expect(
    normalised(
      renderToStaticMarkup(
        <Input {...field} label="Name" errorMessage="Enter your name." prefix="£" />,
      ),
    ),
  ).toBe(composed(<InputControl prefix="£" />));
  expect(
    normalised(
      renderToStaticMarkup(
        <Textarea {...field} label="Name" errorMessage="Enter your name." characterLimit={20} />,
      ),
    ),
  ).toBe(composed(<TextareaControl characterLimit={20} />));
  const options = <SelectItem value="a">A</SelectItem>;
  expect(
    normalised(
      renderToStaticMarkup(
        <Select {...field} label="Name" errorMessage="Enter your name.">
          {options}
        </Select>,
      ),
    ),
  ).toBe(composed(<SelectControl>{options}</SelectControl>));
  // A control's own descriptions come before the field's, in the shorthand and the parts.
  expect(
    renderToStaticMarkup(
      <Select id="pick" label="Pick" hint="One" aria-describedby="own">
        {options}
      </Select>,
    ),
  ).toContain('aria-describedby="own pick-hint"');
});

test("a fieldset is its parts in a bound field, so a composed one matches", () => {
  const shorthand = renderToStaticMarkup(
    <Fieldset
      id="address"
      name="address"
      legend="What is your address?"
      legendSize="large"
      pageHeading
      hint="Where you live now."
      errorMessage="Enter your address."
      aria-describedby="own"
    >
      <Input id="street" label="Street" name="street" />
    </Fieldset>,
  );
  const composed = renderToStaticMarkup(
    <Field
      controlId="address"
      name="address"
      hasHint
      errorMessage="Enter your address."
      describedBy="own"
    >
      <FieldsetRoot>
        <FieldsetLegend size="large" pageHeading>
          What is your address?
        </FieldsetLegend>
        <Hint>Where you live now.</Hint>
        <ErrorMessage />
        <Input id="street" label="Street" name="street" />
      </FieldsetRoot>
    </Field>,
  );
  expect(normalised(shorthand)).toBe(normalised(composed));
  expect(shorthand).toContain('aria-describedby="own address-hint address-error"');
  expect(shorthand).toContain('<h1 class="x-govuk-ui-legend-heading">What is your address?</h1>');
  // A field inside the fieldset is bound to itself, not to the fieldset.
  expect(shorthand).not.toContain('for="address"');
});

test("date and time inputs are their parts in a bound field, so a composed one matches", () => {
  // Base UI numbers the calendar's trigger by its place in the tree, which composing changes.
  const same = (html: string) => normalised(html).replace(/ id="base-ui-[^"]*"/gu, "");
  const date = renderToStaticMarkup(
    <DateInput
      id="birth"
      name="birth"
      legend="Date of birth"
      hint="For example, 27 3 1985"
      errorMessage="Enter a real year"
      errorFields={["year"]}
      calendar
      autoCompleteBirthday
    />,
  );
  const composedDate = renderToStaticMarkup(
    <Field controlId="birth" name="birth" hasHint errorMessage="Enter a real year">
      <FieldsetRoot id="birth" className="x-govuk-ui-date-input-fieldset">
        <FieldsetLegend>Date of birth</FieldsetLegend>
        <Hint>For example, 27 3 1985</Hint>
        <ErrorMessage />
        <DateInputControl errorFields={["year"]} calendar autoCompleteBirthday />
      </FieldsetRoot>
    </Field>,
  );
  expect(same(date)).toBe(same(composedDate));
  // The control takes its fields' ids and names from the field, and only the year shows the error.
  expect(composedDate).toContain('id="birth-day"');
  expect(composedDate).toContain('name="birth-year"');
  expect(composedDate.match(/aria-invalid="true"/gu)).toHaveLength(1);
  const time = renderToStaticMarkup(
    <TimeInput id="start" name="start" legend="Start time" hourCycle={12} errorMessage="Enter" />,
  );
  const composedTime = renderToStaticMarkup(
    <Field controlId="start" name="start" errorMessage="Enter">
      <FieldsetRoot id="start" className="x-govuk-ui-date-input-fieldset">
        <FieldsetLegend>Start time</FieldsetLegend>
        <ErrorMessage />
        <TimeInputControl hourCycle={12} />
      </FieldsetRoot>
    </Field>,
  );
  expect(same(time)).toBe(same(composedTime));
  expect(composedTime).toContain('name="start-period"');
});

test("comboboxes, file uploads, one-time codes, sliders and the editor are their parts in a bound field, so a composed one matches", () => {
  // Base UI numbers its parts by their place in the tree, which composing changes.
  const same = (html: string) =>
    normalised(html).replace(/ (?:id|aria-controls|aria-labelledby)="base-ui-[^"]*"/gu, "");
  const field = { name: "country", hasHint: true, errorMessage: "Choose one" };
  const words = (control: ReactNode) => (
    <Field controlId="country" {...field}>
      <Label>Country</Label>
      <Hint>Where you live</Hint>
      <ErrorMessage />
      {control}
    </Field>
  );
  const shorthand = { label: "Country", hint: "Where you live", errorMessage: "Choose one" };
  const items = ["United Kingdom", "France"];
  expect(
    same(
      renderToStaticMarkup(<Combobox id="country" name="country" items={items} {...shorthand} />),
    ),
  ).toBe(same(renderToStaticMarkup(words(<ComboboxControl items={items} />))));
  expect(
    same(
      renderToStaticMarkup(
        <MultiSelect
          id="country"
          name="country"
          items={items}
          defaultValue={["France"]}
          {...shorthand}
        />,
      ),
    ),
  ).toBe(
    same(
      renderToStaticMarkup(words(<MultiSelectControl items={items} defaultValue={["France"]} />)),
    ),
  );
  expect(
    same(renderToStaticMarkup(<FileUpload id="country" name="country" multiple {...shorthand} />)),
  ).toBe(same(renderToStaticMarkup(words(<FileUploadControl multiple />))));
  expect(same(renderToStaticMarkup(<InputOTP id="country" name="country" {...shorthand} />))).toBe(
    same(renderToStaticMarkup(words(<InputOTPControl />))),
  );
  // A slider's label names its thumb, so it is the slider's own label, beside its value.
  const slider = renderToStaticMarkup(
    <Slider id="volume" name="volume" label="Volume" hint="How loud" defaultValue={40} />,
  );
  const composedSlider = renderToStaticMarkup(
    <Field controlId="volume" name="volume" hasHint>
      <SliderRoot defaultValue={40}>
        <div className="x-govuk-ui-slider-header">
          <SliderLabel>Volume</SliderLabel>
          <SliderValue />
        </div>
        <Hint>How loud</Hint>
        <ErrorMessage />
        <SliderControl />
      </SliderRoot>
    </Field>,
  );
  expect(same(slider)).toBe(same(composedSlider));
  expect(slider).toContain('id="volume-label"');
  expect(slider).not.toContain('for="volume"');
  // The editor's label names its document by id, and its count describes it.
  const editor = renderToStaticMarkup(
    <Editor id="notes" name="notes" label="Notes" hint="What was said" characterLimit={200} />,
  );
  const composedEditor = renderToStaticMarkup(
    <EditorRoot name="notes" characterLimit={200}>
      <Field controlId="notes" name="notes" hasHint>
        <EditorLabel>Notes</EditorLabel>
        <Hint>What was said</Hint>
        <ErrorMessage />
        <EditorBox />
      </Field>
    </EditorRoot>,
  );
  expect(same(editor)).toBe(same(composedEditor));
  expect(editor).toContain('id="notes-label"');
  expect(editor).toContain('aria-describedby="notes-hint notes-info"');
  // Outside a bound Field, the label and the box share the editor's own id, so the document is
  // still named, and two editors are named apart.
  const bare = () => (
    <EditorRoot>
      <EditorLabel>Notes</EditorLabel>
      <EditorBox />
    </EditorRoot>
  );
  const two = renderToStaticMarkup(
    <>
      {bare()}
      {bare()}
    </>,
  );
  const labels = [...two.matchAll(/<label[^>]* id="(?<id>[^"]+)"/gu)].map(
    (match) => match.groups!.id,
  );
  const named = [...two.matchAll(/aria-labelledby="(?<id>[^"]+)"/gu)].map(
    (match) => match.groups!.id,
  );
  expect(labels).toHaveLength(2);
  expect(new Set(labels).size).toBe(2);
  for (const id of labels) {
    expect(named).toContain(id);
  }
});

test("a switch's control takes its id, name and descriptions from a Field of your own", () => {
  const html = renderToStaticMarkup(
    <Field controlId="alerts" name="alerts" hasHint errorMessage="Turn alerts on">
      <Label>Alerts</Label>
      <Hint>By email</Hint>
      <ErrorMessage />
      <SwitchControl />
    </Field>,
  );
  expect(html).toContain('role="switch"');
  expect(html).toContain('id="alerts"');
  expect(html).toContain('name="alerts"');
  expect(html).toContain('aria-describedby="alerts-hint alerts-error"');
  expect(html).toContain('aria-invalid="true"');
  expect(html).toContain('for="alerts"');
});

test("a switch's row built from public parts renders as Switch does", () => {
  // A row of a service's own, as Switch's is: its words on the left and its control on the right,
  // bound by a FieldBinding, and marked invalid from the bound field.
  function Row({ children }: { children: ReactNode }) {
    const field = useBoundField();
    return (
      <div className="x-govuk-ui-switch" data-invalid={field?.invalid || undefined}>
        <span className="x-govuk-ui-switch-text">
          <label className="x-govuk-ui-switch-label" htmlFor={field?.id}>
            Alerts
          </label>
          <Hint>By email</Hint>
          <ErrorMessage />
        </span>
        {children}
      </div>
    );
  }
  const own = renderToStaticMarkup(
    <FieldBinding controlId="alerts" name="alerts" hasHint errorMessage="Turn alerts on">
      <Row>
        <SwitchControl name="alerts" />
      </Row>
    </FieldBinding>,
  );
  const shorthand = renderToStaticMarkup(
    <Switch
      id="alerts"
      name="alerts"
      label="Alerts"
      hint="By email"
      errorMessage="Turn alerts on"
    />,
  );
  expect(own).toBe(shorthand);
});

test("a label that its control cannot be for takes the field's label id instead", () => {
  // A control of a service's own, such as a dial, names itself by the label's id.
  function Dial() {
    const field = useBoundField();
    return <div role="slider" tabIndex={0} aria-valuenow={3} aria-labelledby={field?.labelId} />;
  }
  const html = renderToStaticMarkup(
    <Field controlId="ease">
      <Label htmlFor={null}>How easy was it?</Label>
      <Dial />
    </Field>,
  );
  expect(html).toContain(
    '<label id="ease-label" class="x-govuk-ui-label">How easy was it?</label>',
  );
  expect(html).toContain('aria-labelledby="ease-label"');
  expect(html).not.toContain(" for=");
});

test("a label takes a size, and as the page's heading it sits in the h1 and still names its control", () => {
  const sized = (size?: "small" | "medium" | "large") =>
    renderToStaticMarkup(
      <Label htmlFor="name" size={size}>
        What is your name?
      </Label>,
    );
  // A small label is the label as it is with no size, with no class for its size.
  const plain = '<label for="name" class="x-govuk-ui-label">What is your name?</label>';
  expect(sized()).toBe(plain);
  expect(sized("small")).toBe(plain);
  expect(sized("medium")).toContain('class="x-govuk-ui-label x-govuk-ui-label--medium"');
  expect(sized("large")).toContain('class="x-govuk-ui-label x-govuk-ui-label--large"');
  // The label takes the class, the style and the data attributes. The h1 has only its own class.
  expect(
    renderToStaticMarkup(
      <Label htmlFor="name" size="large" pageHeading className="own" data-own="1">
        What is your name?
      </Label>,
    ),
  ).toBe(
    '<h1 class="x-govuk-ui-label-heading"><label data-own="1" for="name" class="x-govuk-ui-label x-govuk-ui-label--large own">What is your name?</label></h1>',
  );
  // Input, Textarea and Select pass the size and the heading to their Label.
  const heading = (id: string) =>
    `<h1 class="x-govuk-ui-label-heading"><label for="${id}" class="x-govuk-ui-label x-govuk-ui-label--large">What is your name?</label></h1>`;
  expect(
    renderToStaticMarkup(
      <Input id="name" label="What is your name?" labelSize="large" pageHeading />,
    ),
  ).toContain(heading("name"));
  expect(
    renderToStaticMarkup(
      <Textarea id="detail" label="What is your name?" labelSize="large" pageHeading />,
    ),
  ).toContain(heading("detail"));
  const select = renderToStaticMarkup(
    <Select id="pick" label="What is your name?" labelSize="large" pageHeading>
      <SelectItem value="a">A</SelectItem>
    </Select>,
  );
  expect(select).toContain(heading("pick"));
  // A slider's label and an editor's label are Labels, so they take the size and the heading too.
  expect(
    renderToStaticMarkup(
      <Field controlId="volume">
        <SliderRoot defaultValue={40}>
          <SliderLabel size="medium" pageHeading>
            Volume
          </SliderLabel>
          <SliderControl />
        </SliderRoot>
      </Field>,
    ),
  ).toContain(
    '<h1 class="x-govuk-ui-label-heading"><label id="volume-label" class="x-govuk-ui-label x-govuk-ui-label--medium">Volume</label></h1>',
  );
  expect(
    renderToStaticMarkup(
      <EditorRoot name="notes">
        <Field controlId="notes">
          <EditorLabel size="large" pageHeading>
            Notes
          </EditorLabel>
          <EditorBox />
        </Field>
      </EditorRoot>,
    ),
  ).toContain(
    '<h1 class="x-govuk-ui-label-heading"><label id="notes-label" class="x-govuk-ui-label x-govuk-ui-label--large">Notes</label></h1>',
  );
  // The control takes neither prop.
  expect(select).not.toMatch(/labelsize|pageheading/iu);
  expect(
    renderToStaticMarkup(<Input id="name" label="What is your name?" labelSize="medium" />),
  ).toContain(
    '<label for="name" class="x-govuk-ui-label x-govuk-ui-label--medium">What is your name?</label>',
  );
});

test("a file upload, a combobox, a multi-select, a tree select and a code input pass the size and the heading to their label", () => {
  const heading = (id: string) =>
    `<h1 class="x-govuk-ui-label-heading"><label for="${id}" class="x-govuk-ui-label x-govuk-ui-label--large">What do you need?</label></h1>`;
  const words = { label: "What do you need?", labelSize: "large", pageHeading: true } as const;
  const fields = {
    upload: <FileUpload id="upload" {...words} />,
    country: <Combobox id="country" items={["France"]} {...words} />,
    languages: <MultiSelect id="languages" items={["Welsh"]} {...words} />,
    river: <TreeSelect id="river" items={rivers} {...words} />,
    code: <InputOTP id="code" {...words} />,
  };
  for (const [id, field] of Object.entries(fields)) {
    const html = renderToStaticMarkup(field);
    expect(html).toContain(heading(id));
    // The label's `for` is the id of the control, which takes neither prop.
    expect(html).toMatch(new RegExp(`<(input|button) [^>]*id="${id}"`, "u"));
    expect(html).not.toMatch(/labelsize|pageheading/iu);
  }
  // With neither prop, each label is as it was.
  expect(renderToStaticMarkup(<InputOTP id="code" label="Code" />)).toContain(
    '<label for="code" class="x-govuk-ui-label">Code</label>',
  );
});

test("a select given its items' labels shows the chosen label in the first HTML", () => {
  // The options are in a component of the service's own, so the Select cannot read their labels
  // as it renders. Given them, it shows the chosen one's label at once.
  function Orders() {
    return <SelectItem value="views">Most views</SelectItem>;
  }
  const value = (html: string) =>
    /x-govuk-ui-select-value[^>]*>(?<label>[^<]*)</u.exec(html)?.groups?.label;
  const read = renderToStaticMarkup(
    <Select label="Sort by" defaultValue="views">
      <Orders />
    </Select>,
  );
  const given = renderToStaticMarkup(
    <Select label="Sort by" defaultValue="views" items={{ views: "Most views" }}>
      <Orders />
    </Select>,
  );
  expect(value(read)).toBe("views");
  expect(value(given)).toBe("Most views");
});

test("a value of your own is controlled or uncontrolled as the library's are", () => {
  const heard: (string | null)[] = [];
  let state: [string | null, (next: string | null) => void] | undefined;
  function Probe({ value }: { value?: string | null }) {
    state = useControllableState<string | null>(
      value,
      () => "first",
      (next) => heard.push(next),
    );
    return null;
  }
  // Uncontrolled, it starts from its default. Controlled, it shows the value, even null.
  renderToStaticMarkup(<Probe />);
  expect(state?.[0]).toBe("first");
  renderToStaticMarkup(<Probe value={null} />);
  expect(state?.[0]).toBeNull();
  // A controlled value is only reported, for its owner to take.
  state?.[1]("second");
  expect(heard).toEqual(["second"]);
  expect(state?.[0]).toBeNull();
});

test("inputs generate distinct IDs and escape content during server rendering", () => {
  const html = renderToStaticMarkup(
    <>
      <Input label="<script>alert(1)</script>" />
      <Input label="Second field" />
    </>,
  );
  const ids = [...html.matchAll(/<input[^>]* id="(?<id>[^"]+)"/gu)].map(
    (match) => match.groups!.id,
  );
  expect(ids).toHaveLength(2);
  expect(new Set(ids).size).toBe(2);
  expect(html).toContain("&lt;script&gt;");
  expect(html).not.toContain("<script>");
});

test("checkboxes and radios follow GOV.UK's ids and describe the group", () => {
  const checkboxes = renderToStaticMarkup(
    <Checkboxes
      id="waste"
      name="waste"
      legend="Which waste?"
      hint="Select all that apply."
      errorMessage="Select a type of waste"
      defaultValue={["mines"]}
    >
      <Checkbox value="carcasses">Carcasses</Checkbox>
      <Checkbox value="mines" hint="And quarries">
        Mines
      </Checkbox>
      <ChoiceDivider />
      <Checkbox value="none" exclusive conditional={<p>Follow-up</p>}>
        None
      </Checkbox>
    </Checkboxes>,
  );
  expect(checkboxes).toContain('aria-describedby="waste-hint waste-error"');
  expect(checkboxes).toMatch(/id="waste"[^>]*value="carcasses"/u);
  expect(checkboxes).toMatch(/id="waste-2"[^>]*checked=""[^>]*value="mines"/u);
  expect(checkboxes).toContain('aria-describedby="waste-2-hint"');
  // The divider is not counted, so None is the third item.
  expect(checkboxes).toMatch(/id="waste-3"[^>]*value="none"/u);
  expect(checkboxes).toContain('aria-controls="waste-3-conditional"');
  expect(checkboxes).toMatch(/id="waste-3-conditional" inert=""/u);
  const radios = renderToStaticMarkup(
    <Radios id="contact" name="contact" legend="Contact" inline defaultValue="phone">
      <Radio value="email">Email</Radio>
      <Radio value="phone">Phone</Radio>
    </Radios>,
  );
  expect(radios).toContain('data-kind="radio" data-inline="true"');
  expect(radios).toMatch(/type="radio" id="contact-2"[^>]*checked=""[^>]*value="phone"/u);
});

test("an answer in a wrapper of your own takes an id of its own, never the first answer's", () => {
  const Answer = (props: { value: string; children: string }) => <Radio {...props} />;
  const html = renderToStaticMarkup(
    <Radios id="where" name="where" legend="Where?">
      <Radio value="home">Home</Radio>
      <Answer value="work">Work</Answer>
      {/* biome-ignore lint/complexity/noUselessFragments: A fragment hides an answer from Radios, as a wrapper does. */}
      <>
        <Radio value="away">Away</Radio>
      </>
      <Radio value="other" controlId="where-other">
        Other
      </Radio>
    </Radios>,
  );
  const ids = [...html.matchAll(/<input[^>]* id="(?<id>[^"]+)"/gu)].map(
    (match) => match.groups!.id,
  );
  expect(ids).toHaveLength(4);
  expect(new Set(ids).size).toBe(4);
  // Direct children keep GOV.UK's ids, and an answer can still be given its own.
  expect(ids[0]).toBe("where");
  expect(ids[3]).toBe("where-other");
  // Each label names its own answer.
  for (const id of ids) {
    expect(html).toContain(`for="${id}"`);
  }
  // A group inside a follow-up question numbers its own answers, never by its outer answer's place.
  const nested = renderToStaticMarkup(
    <Radios id="contact" name="contact" legend="Contact?" defaultValue="phone">
      <Radio
        value="phone"
        conditional={
          <Radios id="when" name="when" legend="When?">
            <Answer value="morning">Morning</Answer>
            <Answer value="evening">Evening</Answer>
          </Radios>
        }
      >
        Phone
      </Radio>
    </Radios>,
  );
  const inner = [...nested.matchAll(/<input[^>]* id="(?<id>[^"]+)"/gu)].map(
    (match) => match.groups!.id,
  );
  expect(inner).toHaveLength(3);
  expect(new Set(inner).size).toBe(3);
});

test("radios and checkboxes are their parts, so a composed group matches, and answers take element props", () => {
  const shorthand = renderToStaticMarkup(
    <Radios
      id="contact"
      name="contact"
      legend="Contact"
      hint="Choose one."
      size="small"
      defaultValue="phone"
    >
      <Radio value="email" data-answer="email">
        Email
      </Radio>
      <Radio value="phone" hint="We text first." conditional={<p>Number</p>}>
        Phone
      </Radio>
    </Radios>,
  );
  const composed = renderToStaticMarkup(
    <RadiosRoot controlId="contact" name="contact" hasHint defaultValue="phone">
      <FieldsetRoot>
        <FieldsetLegend>Contact</FieldsetLegend>
        <Hint>Choose one.</Hint>
        <ErrorMessage />
        <ChoiceList size="small">
          <ChoiceRoot controlId="contact" value="email" data-answer="email">
            <ChoiceControl />
            <ChoiceLabel>Email</ChoiceLabel>
          </ChoiceRoot>
          <ChoiceRoot
            controlId="contact-2"
            value="phone"
            hasHint
            conditionalId="contact-2-conditional"
          >
            <ChoiceControl />
            <ChoiceLabel>Phone</ChoiceLabel>
            <ChoiceHint>We text first.</ChoiceHint>
          </ChoiceRoot>
          <ChoiceConditional value="phone" id="contact-2-conditional">
            <p>Number</p>
          </ChoiceConditional>
        </ChoiceList>
      </FieldsetRoot>
    </RadiosRoot>,
  );
  expect(normalised(shorthand)).toBe(normalised(composed));
  expect(shorthand).toContain('data-size="small"');
  expect(shorthand).toMatch(
    /class="x-govuk-ui-choice" data-answer="email"|data-answer="email" class="x-govuk-ui-choice"/u,
  );
  // A control takes an input's props, and its own descriptions come before its hint.
  const control = renderToStaticMarkup(
    <CheckboxesRoot controlId="terms" name="terms">
      <ChoiceList>
        <ChoiceRoot controlId="terms" value="yes" hasHint>
          <ChoiceControl required aria-describedby="policy" />
          <ChoiceLabel>I agree</ChoiceLabel>
          <ChoiceHint>Read the policy.</ChoiceHint>
        </ChoiceRoot>
      </ChoiceList>
    </CheckboxesRoot>,
  );
  expect(control).toContain('required=""');
  expect(control).toContain('aria-describedby="policy terms-hint"');
});

test("textarea, select, switch and fieldset connect their labels and hints", () => {
  const textarea = renderToStaticMarkup(
    <Textarea id="detail" label="Detail" hint="Be brief." errorMessage="Enter detail" />,
  );
  expect(textarea).toContain('for="detail"');
  expect(textarea).toContain('aria-describedby="detail-hint detail-error"');
  expect(textarea.indexOf("detail-error")).toBeLessThan(textarea.indexOf("<textarea"));
  const select = renderToStaticMarkup(
    <Select id="sort" label="Sort by" hint="Newest first by default." defaultValue="newest">
      <SelectItem value="newest">Newest</SelectItem>
    </Select>,
  );
  // The field is Base UI's trigger, named by the label and described by the hint.
  expect(select).toContain('for="sort"');
  expect(select).toMatch(
    /<button[^>]*id="sort"[^>]*aria-describedby="sort-hint"|<button[^>]*aria-describedby="sort-hint"[^>]*id="sort"/u,
  );
  expect(select).toContain(">Newest<");
  const toggle = renderToStaticMarkup(
    <Switch id="notify" label="Notifications" hint="By email." />,
  );
  expect(toggle).toContain(
    'type="checkbox" role="switch" id="notify" aria-describedby="notify-hint"',
  );
  const fieldset = renderToStaticMarkup(
    <Fieldset legend="What is your address?" legendSize="large" pageHeading>
      <span />
    </Fieldset>,
  );
  expect(fieldset).toContain(
    '<legend class="x-govuk-ui-legend x-govuk-ui-legend--large"><h1 class="x-govuk-ui-legend-heading">What is your address?</h1></legend>',
  );
});

test("the editor is a field whose label names its document, with Lexxy's toolbar and a count", () => {
  const html = renderToStaticMarkup(
    <Editor
      id="notes"
      name="notes"
      label="Notes"
      hint="Keep it short."
      errorMessage="Enter notes"
      defaultValue="<p>Hello</p>"
      placeholder="What happened"
      characterLimit={100}
    />,
  );
  // The label is for nothing, because the document is not an input. The document names it by id.
  expect(html).toContain('<label id="notes-label" class="x-govuk-ui-label">Notes</label>');
  expect(html).toContain('id="notes-hint"');
  expect(html).toContain('id="notes-error"');
  expect(html).toContain('class="x-govuk-ui-editor" data-invalid="true"');
  // The document is a multi-line textbox, labelled and described, which Lexical fills in the
  // browser.
  expect(html).toMatch(/role="textbox"/u);
  expect(html).toContain('id="notes"');
  expect(html).toContain('aria-labelledby="notes-label"');
  expect(html).toContain('aria-describedby="notes-hint notes-error notes-info"');
  expect(html).toContain('aria-multiline="true"');
  expect(html).toContain('aria-placeholder="What happened"');
  // Lexxy's toolbar, without the files, because there is nowhere to store them.
  expect(html).toContain('role="toolbar" aria-label="Formatting"');
  const lexxy = [
    "Bold",
    "Italic",
    "Strikethrough",
    "Underline",
    "Text formatting",
    "Colour",
    "Link",
    "Quotation",
    "Code",
    "Bulleted list",
    "Numbered list",
    "Insert a table",
    "Insert a divider",
    "Undo",
    "Redo",
  ];
  for (const name of lexxy) {
    expect(html).toContain(`aria-label="${name}"`);
  }
  for (const name of ["Add an image or video", "Attach a file", "Source", "Checklist"]) {
    expect(html).not.toContain(`aria-label="${name}"`);
  }
  const files = renderToStaticMarkup(<Editor label="Notes" onUpload={async () => "/a.png"} />);
  expect(files).toContain('aria-label="Add an image or video"');
  expect(files).toContain('aria-label="Attach a file"');
  // The field submits its document as it was given, and counts it.
  expect(html).toContain('<input type="hidden" name="notes" value="&lt;p&gt;Hello&lt;/p&gt;"/>');
  expect(html).toContain("You can enter up to 100 characters");
  // Composed, it contains only what it is given, in the order given.
  const own = renderToStaticMarkup(
    <Editor label="Notes">
      <EditorContent />
      <EditorToolbar label="Style" />
    </Editor>,
  );
  expect(own).toContain('aria-label="Style"');
  expect(own.indexOf("x-govuk-ui-editor-body")).toBeLessThan(own.indexOf('role="toolbar"'));
  // Plain text has no toolbar, and one line says so.
  const plain = renderToStaticMarkup(<Editor label="Notes" richText={false} multiLine={false} />);
  expect(plain).not.toContain('role="toolbar"');
  expect(plain).toContain('aria-multiline="false"');
  expect(plain).toContain("data-plain");
  // Every word can be said in Welsh.
  const welsh = renderToStaticMarkup(
    <Editor label="Nodiadau" labels={{ toolbar: "Fformatio", bold: "Trwm" }} />,
  );
  expect(welsh).toContain('aria-label="Fformatio"');
  expect(welsh).toContain('aria-label="Trwm"');
  // Named controls are laid out in their groups, with a keyline between, and history at the end.
  const named = renderToStaticMarkup(
    <Editor label="Notes">
      <EditorToolbar controls={["redo", "quote", "bold", "undo", "heading-2"]} />
      <EditorContent />
    </Editor>,
  );
  const order = [
    ...named.matchAll(
      /aria-label="(?<label>[^"]+)"|x-govuk-ui-editor-(?<divider>separator|spacer)/gu,
    ),
  ]
    .map((match) => match.groups!.label ?? match.groups!.divider)
    .filter((each) => each !== "Formatting");
  expect(order).toEqual([
    "Bold",
    "separator",
    "Heading 2",
    "separator",
    "Quotation",
    "spacer",
    "Undo",
    "Redo",
  ]);
  // A control of your own runs your command, and says whether it is on.
  const custom = renderToStaticMarkup(
    <Editor label="Notes">
      <EditorToolbar>
        <EditorControl label="Shout" action={() => {}} active={(format) => format.bold}>
          !
        </EditorControl>
      </EditorToolbar>
      <EditorContent />
    </Editor>,
  );
  expect(custom).toMatch(
    /aria-label="Shout"[^>]*aria-pressed="false"|aria-pressed="false"[^>]*aria-label="Shout"/u,
  );
});

test("the toolbar's groups hold every control once, and its labels name each", () => {
  const grouped = editorToolbarGroups.flat();
  expect(new Set(grouped).size).toBe(grouped.length);
  expect(defaultEditorToolbar.every((kind) => grouped.includes(kind))).toBe(true);
  for (const kind of grouped) {
    expect(defaultEditorLabels[kind]).toBeTruthy();
  }
  expect(Object.keys(controlIcons).sort()).toEqual([...grouped].sort());
  expect(defaultEditorLabels.heading("h2", 0)).toBe("Large heading");
  expect(defaultEditorLabels.heading("h5", 3)).toBe("Heading 5");
});

test("what the editor takes from Lexical beyond its documented API is still there", async () => {
  // Each of these is used by name or by shape, where TypeScript would not notice it disappear in an
  // upgrade. They are the selection's normalising, the editor's config for drawing text to export
  // it, a code token's type, the tag of the update that gives focus, and the block cursor's
  // attribute. Lexical belongs to the package, so it is found from the package.
  const resolve = (name: string) =>
    Bun.resolveSync(name, `${import.meta.dir}/../../packages/jorjorwel`);
  const lexical = await import(resolve("lexical"));
  expect(typeof lexical.$normalizeSelection__EXPERIMENTAL).toBe("function");
  expect(lexical.createEditor()._config).toBeObject();
  const { CodeHighlightNode } = await import(resolve("@lexical/code-core"));
  expect(typeof CodeHighlightNode.prototype.getHighlightType).toBe("function");
  const source = await Bun.file(resolve("lexical").replace(/[^/]+$/u, "Lexical.dev.js")).text();
  expect(source).toContain("FOCUS_TAG = 'focus'");
  expect(source).toContain("data-lexical-cursor");
});

test("a prompt finds what is typed where its words start, as Lexxy's does", () => {
  expect(matchPosition("Neville Chamberlain caseworker", "cham")).toBe(8);
  expect(matchPosition("Neville Chamberlain", "ham")).toBe(-1);
  expect(matchPosition("Zoë Brown", "zoe")).toBe(0);
  expect(matchPosition("Anything", "")).toBe(0);
  // Curly apostrophes and the modifier letter apostrophe match a straight one.
  for (const typed of ["baldwin’s", "baldwinʼs", "baldwin‘s"]) {
    expect(matchPosition("Stanley Baldwin's team", typed)).toBe(8);
  }
});

test("closing punctuation chooses a prompt's highlighted suggestion, unless it continues one", () => {
  // The Editor example's team, and a team named after one of them.
  const chamberlain = {
    value: "chamberlain",
    label: "Neville Chamberlain",
    search: "Neville Chamberlain caseworker",
  };
  const baldwin = {
    value: "baldwin",
    label: "Stanley Baldwin",
    search: "Stanley Baldwin team leader",
  };
  const team = [chamberlain, baldwin, { value: "baldwin-team", label: "Stanley Baldwin's team" }];
  const found = (highlighted: typeof baldwin, shownFor: string) => ({
    highlighted,
    shownFor,
    candidates: team,
  });
  // A list found for what was typed is trusted, as a service's search may match on other words.
  expect(punctuationChooses(",", "Stan", found(baldwin, "Stan"))).toBe(true);
  expect(punctuationChooses(",", "boss", found(baldwin, "boss"))).toBe(true);
  // A list found for an older search is trusted only where its highlighted suggestion matches.
  expect(punctuationChooses(",", "Stan", found(chamberlain, ""))).toBe(false);
  expect(punctuationChooses(",", "Nev", found(chamberlain, ""))).toBe(true);
  // Punctuation that continues a suggestion keeps searching, typed straight or curly.
  expect(punctuationChooses("'", "Baldwin", found(baldwin, "Baldwin"))).toBe(false);
  expect(punctuationChooses("’", "Baldwin", found(baldwin, "Baldwin"))).toBe(false);
  expect(punctuationChooses(".", "Baldwin", found(baldwin, "Baldwin"))).toBe(true);
  // A comma straight after the trigger chooses too, as no suggestion starts with it.
  expect(punctuationChooses(",", "", found(chamberlain, ""))).toBe(true);
});

test("dates, passwords, counts, uploads, search and comboboxes follow GOV.UK's names and ids", () => {
  expect(dateFromParts({ day: "29", month: "2", year: "2028" })?.getDate()).toBe(29);
  expect(dateFromParts({ day: "30", month: "2", year: "2028" })).toBeNull();
  expect(dateFromParts({ day: "1", month: "1", year: "28" })).toBeNull();
  const date = renderToStaticMarkup(
    <DateInput id="start" name="start" legend="When does it start?" errorMessage="Enter a date" />,
  );
  expect(date).toContain('id="start-day"');
  expect(date).toContain('name="start-month"');
  expect(date).toContain('inputMode="numeric"');
  expect(date).toContain('aria-invalid="true"');
  expect(date).toContain("<legend");
  const calendar = renderToStaticMarkup(
    <Calendar defaultValue={new Date(2026, 9, 4)} defaultMonth={new Date(2026, 9, 1)} />,
  );
  expect(calendar).toContain('role="grid"');
  expect(calendar).toContain("October 2026");
  expect(calendar).toMatch(
    /aria-selected="true"[^>]*><button[^>]*aria-label="Sunday 4 October 2026"|aria-selected="true"[^>]*><button[^>]*aria-label="Sunday, 4 October 2026"/u,
  );
  expect(passwordStrength("short")).toBe(0);
  expect(passwordStrength("Tr4velling-light")).toBe(4);
  const count = renderToStaticMarkup(
    <Textarea label="Detail" id="detail" characterLimit={10} defaultValue="Twelve chars" />,
  );
  expect(count).toContain("You have 2 characters too many");
  expect(count).toContain("You can enter up to 10 characters");
  expect(count).toContain('aria-describedby="detail-info"');
  const upload = renderToStaticMarkup(<FileUpload label="Upload a photo" id="photo" />);
  expect(upload).toContain('type="file"');
  expect(upload).toContain("No file chosen");
  expect(renderToStaticMarkup(<SearchBox />)).toContain('role="search"');
  expect(renderToStaticMarkup(<Combobox label="Country" items={["France"]} />)).toContain(
    'role="combobox"',
  );
  expect(renderToStaticMarkup(<MultiSelect label="Languages" items={["Welsh"]} />)).toContain(
    'role="combobox"',
  );
});

test("time inputs follow the date input's names and ids", () => {
  const html = renderToStaticMarkup(
    <TimeInput
      legend="When does it start?"
      id="start"
      name="start"
      hourCycle={12}
      value={{ hour: "9", minute: "05", period: "am" }}
    />,
  );
  expect(html).toContain('id="start-hour"');
  expect(html).toContain('name="start-hour"');
  expect(html).toContain('name="start-minute"');
  // On a 12-hour clock, am or pm is a Toggle group, which submits through a hidden field.
  expect(html).toContain('aria-label="am or pm"');
  expect(html).toContain('type="hidden" name="start-period" value="am"');
  // The fields stay text fields, as GOV.UK's date fields are.
  expect(html.match(/type="text"/gu)).toHaveLength(2);
  expect(html).not.toContain('role="spinbutton"');
  // The drum the values roll past on is for the eye only.
  expect(html).toContain('class="x-govuk-ui-dial-drum" aria-hidden="true"');
});

test("the error summary lists each error as a link to its field", () => {
  const html = renderToStaticMarkup(
    <ErrorSummary>
      <ErrorSummaryItem href="#email">Enter an email address</ErrorSummaryItem>
    </ErrorSummary>,
  );
  expect(html).toContain('tabindex="-1"');
  expect(html).toContain(
    '<div role="alert"><h2 class="x-govuk-ui-error-summary-title">There is a problem</h2>',
  );
  expect(html).toContain('href="#email"');
});

test("validateWith checks a form's answers with a Standard Schema, each message on its field", () => {
  const schema = z
    .object({
      email: z.string().regex(/^\S+@\S+\.\S+$/u, "Enter an email address in the correct format"),
      topics: z.array(z.string()).min(1, "Select at least one topic"),
      "birth-day": z.string(),
      "birth-month": z.string(),
      "birth-year": z.string(),
    })
    .refine((answers) => answers["birth-year"].length === 4, {
      path: ["birth-year"],
      message: "Date of birth must include a year",
    })
    .refine((answers) => answers.email !== "taken@example.com", "That email address is taken");
  const data = (entries: [string, string][]) => {
    const form = new FormData();
    for (const [name, value] of entries) {
      form.append(name, value);
    }
    return form;
  };
  const birth: [string, string][] = [
    ["birth-day", "1"],
    ["birth-month", "2"],
  ];
  // A list with nothing chosen is an empty list, and a part's message keeps the part's name. Form
  // shows it on the part's field.
  expect(
    validateWith(schema, { lists: ["topics"] })(
      data([["email", "no"], ...birth, ["birth-year", "99"]]),
    ),
  ).toEqual({
    email: "Enter an email address in the correct format",
    topics: "Select at least one topic",
    "birth-year": "Date of birth must include a year",
  });
  // One topic is still a list, and a check of the whole form goes under its root.
  const check = validateWith(schema, { lists: ["topics"], root: "email" });
  expect(
    check(
      data([
        ["email", "taken@example.com"],
        ["topics", "fishing"],
        ...birth,
        ["birth-year", "1990"],
      ]),
    ),
  ).toEqual({ email: "That email address is taken" });
  expect(
    check(
      data([
        ["email", "a@b.co"],
        ["topics", "fishing"],
        ["topics", "boats"],
        ...birth,
        ["birth-year", "1990"],
      ]),
    ),
  ).toEqual({});
  // A schema that waits cannot check answers as they change.
  const waits = z.object({ email: z.string().refine(async () => true) });
  expect(() => validateWith(waits)(data([["email", "a@b.co"]]))).toThrow(/without waiting/u);
});

test("validateWith's answers gives the answers as the schema types them, and throws when one needs fixing", () => {
  const check = validateWith(
    z.object({
      age: z.string().transform(Number).pipe(z.number().min(18, "You must be 18 or over")),
      topics: z.array(z.string()),
    }),
    { lists: ["topics"] },
  );
  // The schema makes a number of the text. A list with nothing chosen is an empty list, as it is
  // for the check.
  const data = new FormData();
  data.set("age", "42");
  const answers = check.answers(data);
  expect(answers).toEqual({ age: 42, topics: [] });
  // TypeScript takes the answers' type from the schema, with no cast and no type argument. The
  // assignment fails to compile when the two types differ.
  type Same<A, B> =
    (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
  const typed: Same<typeof answers, { age: number; topics: string[] }> = true;
  expect(typed).toBe(true);
  // One topic is still a list.
  data.append("topics", "fishing");
  expect(check.answers(data)).toEqual({ age: 42, topics: ["fishing"] });
  // An answer that needs fixing gives no answers, so the check comes first.
  data.set("age", "17");
  expect(check(data)).toEqual({ age: "You must be 18 or over" });
  expect(() => check.answers(data)).toThrow(TypeError);
  expect(() => check.answers(data)).toThrow(/Check the answers first/u);
  // A schema that waits gives no answers either.
  const waits = validateWith(z.object({ age: z.string().refine(async () => true) }));
  expect(() => waits.answers(data)).toThrow(/without waiting/u);
});

test("an error under a part of a field belongs to the field", () => {
  const fields = ["birth", "birth-place", "email"];
  expect(fieldOf("birth-day", fields)).toBe("birth");
  expect(fieldOf("birth-place", fields)).toBe("birth-place");
  expect(fieldOf("birth-place-town", fields)).toBe("birth-place");
  expect(fieldOf("phone", fields)).toBe("phone");
});

test("the editor sets its source HTML out a block to a line, its inline markup kept", async () => {
  const { formatHtml } = await import("../../packages/jorjorwel/src/editor-html");
  expect(
    formatHtml(
      '<h2>Visit on 4 October</h2><p>The applicant <strong>confirmed</strong> it, <a href="/rules">the rules</a>.</p><ul><li>the <em>rules</em></li><li>a date<ul><li>Friday</li></ul></li></ul><pre>  kept\n  as is</pre><p>Line<br>break</p>',
    ),
  ).toBe(
    [
      "<h2>Visit on 4 October</h2>",
      '<p>The applicant <strong>confirmed</strong> it, <a href="/rules">the rules</a>.</p>',
      "<ul>",
      "  <li>the <em>rules</em></li>",
      "  <li>",
      "    a date",
      "    <ul>",
      "      <li>Friday</li>",
      "    </ul>",
      "  </li>",
      "</ul>",
      "<pre>  kept\n  as is</pre>",
      "<p>Line<br>break</p>",
    ].join("\n"),
  );
});

/**
 * Lexical's packages as the Editor's source finds them. Lexical keeps the editor that is updating in
 * its module, so the Editor's commands see only an editor made from the same copy.
 */
const lexicalPackage = (name: string) =>
  import(Bun.resolveSync(name, `${import.meta.dir}/../../packages/jorjorwel`));

/**
 * An editor with no DOM, to run the Editor's commands on. Each `update` is one of the editor's
 * updates, after which Lexical's transforms run, such as the one that numbers a list's items. It
 * takes Lexical's rich text commands, as the Editor does, such as formatting text. `html` writes the
 * document as tags for a test to read, with a list's start, bold and code, and each decorator, such
 * as an attachment, as a tag of its type.
 */
async function headlessEditor() {
  const lexical: typeof Lexical = await lexicalPackage("lexical");
  const list: typeof LexicalList = await lexicalPackage("@lexical/list");
  const richText: typeof LexicalRichText = await lexicalPackage("@lexical/rich-text");
  const editor = lexical.createEditor({
    nodes: [richText.QuoteNode, list.ListNode, list.ListItemNode, AttachmentNode, MentionNode],
    onError: (error) => {
      throw error;
    },
  });
  richText.registerRichText(editor);
  const tags: Record<string, string> = { paragraph: "p", quote: "blockquote", listitem: "li" };
  const $html = (node: Lexical.LexicalNode): string => {
    if (lexical.$isLineBreakNode(node)) {
      return "<br>";
    }
    if (lexical.$isDecoratorNode(node)) {
      return `<${node.getType()}>`;
    }
    if (lexical.$isTextNode(node)) {
      let text = node.getTextContent();
      for (const [format, tag] of [
        ["bold", "strong"],
        ["code", "code"],
      ] as const) {
        text = node.hasFormat(format) ? `<${tag}>${text}</${tag}>` : text;
      }
      return text;
    }
    if (!lexical.$isElementNode(node)) {
      return node.getTextContent();
    }
    const content = node.getChildren().map($html).join("");
    if (lexical.$isRootNode(node)) {
      return content;
    }
    if (list.$isListNode(node)) {
      const start = node.getStart() === 1 ? "" : ` start="${node.getStart()}"`;
      return `<${node.getTag()}${start}>${content}</${node.getTag()}>`;
    }
    const tag = tags[node.getType()];
    return `<${tag}>${content}</${tag}>`;
  };
  const $text = (words: string) =>
    lexical
      .$getRoot()
      .getAllTextNodes()
      .find((node) => node.getTextContent() === words)!;
  return {
    lexical,
    editor,
    update: (change: () => void) => editor.update(change, { discrete: true }),
    html: () => editor.read(() => $html(lexical.$getRoot())),
    /** Replaces the document with the blocks. */
    $write: (...blocks: Lexical.LexicalNode[]) =>
      lexical
        .$getRoot()
        .clear()
        .append(...blocks),
    /** A paragraph of the words, or of the nodes, such as a mention or bold text. */
    $paragraph: (...content: (string | Lexical.LexicalNode)[]) =>
      lexical
        .$createParagraphNode()
        .append(
          ...content.map((each) =>
            typeof each === "string" ? lexical.$createTextNode(each) : each,
          ),
        ),
    $quote: (...blocks: Lexical.LexicalNode[]) => richText.$createQuoteNode().append(...blocks),
    /** A list with an item of each item's words, or an item that holds the node, such as a list. */
    $list: (type: LexicalList.ListType, ...items: (string | Lexical.LexicalNode)[]) =>
      list
        .$createListNode(type)
        .append(
          ...items.map((item) =>
            list
              .$createListItemNode()
              .append(typeof item === "string" ? lexical.$createTextNode(item) : item),
          ),
        ),
    /** Selects from an offset in one run of text to an offset in another, each found by its words. */
    $select: (anchor: string, anchorOffset: number, focus: string, focusOffset: number) => {
      const selection = lexical.$createRangeSelection();
      selection.anchor.set($text(anchor).getKey(), anchorOffset, "text");
      selection.focus.set($text(focus).getKey(), focusOffset, "text");
      lexical.$setSelection(selection);
      return selection;
    },
  };
}

test("a quotation made across part of a list takes only the selected items, numbered as they were", async () => {
  const { update, html, $write, $paragraph, $list, $select } = await headlessEditor();
  type Selection = Parameters<typeof $select>;
  const quote = (...selection: Selection) => {
    update(() => {
      $select(...selection);
      $toggleQuote();
    });
    return html();
  };
  update(() =>
    $write($paragraph("Intro:"), $list("bullet", "one", "two", "three"), $paragraph("After")),
  );
  expect(quote("Intro:", 0, "two", 3)).toBe(
    "<blockquote><p>Intro:</p><ul><li>one</li><li>two</li></ul></blockquote><ul><li>three</li></ul><p>After</p>",
  );
  // The items after the selection carry on from its number. The caret alone quotes its item. A
  // selection that starts at the end of the item above, as a drag from that line leaves it, takes
  // nothing of that item.
  const selections: Selection[] = [
    ["two", 0, "two", 3],
    ["two", 1, "two", 1],
    ["one", 3, "two", 3],
  ];
  for (const selection of selections) {
    update(() => $write($list("number", "one", "two", "three")));
    expect(quote(...selection)).toBe(
      '<ol><li>one</li></ol><blockquote><ol start="2"><li>two</li></ol></blockquote><ol start="3"><li>three</li></ol>',
    );
  }
  // An item that only holds a nested list takes no number.
  update(() => $write($list("number", "First", $list("number", "Nested"), "Second")));
  expect(quote("Second", 0, "Second", 6)).toBe(
    '<ol><li>First</li><li><ol><li>Nested</li></ol></li></ol><blockquote><ol start="2"><li>Second</li></ol></blockquote>',
  );
});

test("an image put in a list keeps an item that holds only a line break, and the list's numbers after it", async () => {
  const { lexical, update, html, $write, $paragraph, $quote, $list, $select } =
    await headlessEditor();
  const image = () => new AttachmentNode({ contentType: "image/png", fileName: "square.png" });
  const atEndOf = (words: string) => {
    update(() => {
      $select(words, words.length, words, words.length);
      $insertAtCursor([image()]);
    });
    return html();
  };
  // An item left with only Shift Enter's line break was made on purpose, so it stays. An empty item
  // is only where the image goes, as after Enter to leave the list.
  const afterLineBreak = (...items: (string | null)[]) => {
    let softBreak: Lexical.LineBreakNode | null = null;
    update(() => {
      softBreak = lexical.$createLineBreakNode();
      $write($list("number", ...items.map((item) => item ?? softBreak!)));
    });
    update(() => {
      softBreak!.selectNext();
      $insertAtCursor([image()]);
    });
    return html();
  };
  expect(afterLineBreak(null)).toBe("<ol><li><br></li></ol><attachment>");
  expect(afterLineBreak("First", null, "Second")).toBe(
    '<ol><li>First</li><li><br></li></ol><attachment><ol start="3"><li>Second</li></ol>',
  );
  // The items after the image carry on from the items before it, in the list the image split.
  update(() => $write($list("number", "First", "Second", "Third")));
  expect(atEndOf("Second")).toBe(
    '<ol><li>First</li><li>Second</li></ol><attachment><ol start="3"><li>Third</li></ol>',
  );
  update(() =>
    $write(
      $quote(
        $list("number", "One"),
        $paragraph("Between"),
        $list("number", "Ten", "Eleven").setStart(10),
      ),
    ),
  );
  expect(atEndOf("Ten")).toBe(
    '<blockquote><ol><li>One</li></ol><p>Between</p><ol start="10"><li>Ten</li></ol></blockquote><attachment><blockquote><ol start="11"><li>Eleven</li></ol></blockquote>',
  );
  update(() => $write($quote($quote($list("number", "One", "Two")))));
  expect(atEndOf("One")).toBe(
    '<blockquote><blockquote><ol><li>One</li></ol></blockquote></blockquote><attachment><blockquote><blockquote><ol start="2"><li>Two</li></ol></blockquote></blockquote>',
  );
});

test("inline code leaves alone the text that a selection ends at the start of", async () => {
  const { lexical, editor, update, html, $write, $paragraph, $select } = await headlessEditor();
  // Lexical moves an end at the start of a text onto the end of the text before, but not past a
  // mention.
  update(() =>
    $write(
      $paragraph(
        "ab ",
        $createMentionNode("person", "chamberlain", "Neville Chamberlain"),
        lexical.$createTextNode("cd").toggleFormat("bold"),
      ),
    ),
  );
  // The browser gives a selection the formats of the text it selects, without "cd", which its end
  // only touches.
  const toggle = () =>
    update(() => {
      const selection = $select("ab ", 0, "cd", 0);
      selection.setFormat((selection.anchor.getNode() as Lexical.TextNode).getFormat());
      $toggleInlineCode(editor, selection);
    });
  toggle();
  expect(html()).toBe("<p><code>ab </code><mention><strong>cd</strong></p>");
  // Code is removed when all the selected text is code, though the text after it is not.
  toggle();
  expect(html()).toBe("<p>ab <mention><strong>cd</strong></p>");
});

/**
 * An Editor rendered on the server, with the `insertAttachment` that `useEditor` gives its parts.
 * `attachments` lists each attachment in its document, by its file's address.
 */
async function editorForParts(props: Partial<EditorProps>) {
  const lexical: typeof Lexical = await lexicalPackage("lexical");
  let shared: ReturnType<typeof useEditor> | undefined;
  function Probe() {
    shared = useEditor();
    return null;
  }
  renderToStaticMarkup(
    <Editor label="Notes" onUpload={async () => ""} {...props}>
      <Probe />
    </Editor>,
  );
  const $addresses = (node: Lexical.LexicalNode): string[] => {
    if (node instanceof AttachmentNode) {
      return [node.__data.src];
    }
    return lexical.$isElementNode(node) ? node.getChildren().flatMap($addresses) : [];
  };
  return {
    insertAttachment: (
      attachment: Parameters<ReturnType<typeof useEditor>["insertAttachment"]>[0],
    ) => shared?.insertAttachment(attachment),
    attachments: () => shared?.editor.read(() => $addresses(lexical.$getRoot())),
  };
}

test("the editor's insertAttachment leaves out a type that permittedAttachmentTypes leaves out", async () => {
  const { insertAttachment, attachments } = await editorForParts({
    permittedAttachmentTypes: ["image/*"],
  });
  // A file from the service's own library is refused as one from the toolbar, a paste or a drop.
  insertAttachment({ src: "https://www.gov.uk/report.pdf", contentType: "application/pdf" });
  insertAttachment({ src: "https://www.gov.uk/office.png", contentType: "image/png" });
  expect(attachments()).toEqual(["https://www.gov.uk/office.png"]);
});

test("the editor's insertAttachment leaves out an attachment waiting on another editor's upload", async () => {
  const { insertAttachment, attachments } = await editorForParts({});
  // Nothing would give it an address, so it would wait for ever, and never be in the value.
  insertAttachment({
    src: "https://www.gov.uk/office.png",
    contentType: "image/png",
    upload: "upload-elsewhere",
  });
  insertAttachment({ src: "https://www.gov.uk/hall.png", contentType: "image/png", upload: null });
  expect(attachments()).toEqual(["https://www.gov.uk/hall.png"]);
});

test("the editor calls onLinkPaste once for each web address pasted or dropped alone", async () => {
  const lexical: typeof Lexical = await lexicalPackage("lexical");
  const link: typeof LexicalLink = await lexicalPackage("@lexical/link");
  const editor = lexical.createEditor({
    nodes: [link.LinkNode],
    onError: (error) => {
      throw error;
    },
  });
  const heard: string[] = [];
  registerClipboard(editor, {
    markdown: true,
    checkLists: false,
    multiLine: true,
    attachments: false,
    upload: () => {},
    onLinkPaste: ({ url }) => heard.push(url),
    onMarkdownPaste: () => {},
  });
  editor.update(
    () => {
      const paragraph = lexical.$createParagraphNode().append(lexical.$createTextNode("See "));
      lexical.$getRoot().append(paragraph);
      paragraph.selectEnd();
    },
    { discrete: true },
  );
  // Only what the editor reads of a paste's or a drop's data, as the browser gives it.
  const transfer = (data: Record<string, string>) => ({
    types: Object.keys(data),
    files: [],
    getData: (type: string) => data[type] ?? "",
  });
  const prevented = { preventDefault: () => {} };
  editor.dispatchCommand(lexical.PASTE_COMMAND, {
    ...prevented,
    clipboardData: transfer({ "text/plain": "https://www.gov.uk/" }),
  } as unknown as ClipboardEvent);
  // A drop from another app or page, which the browser puts in with an `insertFromDrop`.
  editor.dispatchCommand(lexical.CONTROLLED_TEXT_INSERTION_COMMAND, {
    ...prevented,
    inputType: "insertFromDrop",
    dataTransfer: transfer({
      "text/uri-list": "https://www.gov.uk/search",
      "text/plain": "https://www.gov.uk/search",
    }),
  } as unknown as InputEvent);
  // Lexical calls back once its updates are committed, after the current task.
  await new Promise((done) => setTimeout(done, 0));
  expect(editor.read(() => lexical.$getRoot().getTextContent())).toBe(
    "See https://www.gov.uk/https://www.gov.uk/search",
  );
  expect(heard).toEqual(["https://www.gov.uk/", "https://www.gov.uk/search"]);
});

test("a labels provider gives every component inside it a service's words, and a component's own come first", () => {
  const welsh = renderToStaticMarkup(
    <LabelsProvider
      labels={{
        locale: "cy",
        dateInput: { day: "Diwrnod", month: "Mis", year: "Blwyddyn" },
        error: { prefix: "Gwall", summaryTitle: "Mae problem wedi codi" },
        pagination: { previous: "Blaenorol", next: "Nesaf" },
      }}
    >
      <DateInput legend="Dyddiad geni" name="birth" errorMessage="Rhowch ddyddiad" />
      <ErrorSummary>
        <ErrorSummaryItem href="#birth-day">Rhowch ddyddiad</ErrorSummaryItem>
      </ErrorSummary>
      <LabelsProvider labels={{ pagination: { next: "Ymlaen" } }}>
        <Pagination page={2} pageCount={3} href={(page) => `?page=${page}`} />
      </LabelsProvider>
      <Pagination
        page={2}
        pageCount={3}
        href={(page) => `?page=${page}`}
        labels={{ previous: "Yn ôl" }}
      />
    </LabelsProvider>,
  );
  for (const word of ["Diwrnod", "Mis", "Blwyddyn", "Mae problem wedi codi", "Gwall: "]) {
    expect(welsh).toContain(word);
  }
  // An inner provider adds to the outer one's words, and a component's own come before both.
  expect(welsh).toContain("Blaenorol");
  expect(welsh).toContain("Ymlaen");
  expect(welsh).toContain("Yn ôl");
  // Outside any provider, the words are English.
  const english = renderToStaticMarkup(<DateInput legend="Date of birth" />);
  for (const word of ["Day", "Month", "Year"]) {
    expect(english).toContain(word);
  }
});

test("pagination names Previous and Next for screen readers in a language's own word order", () => {
  const welsh = renderToStaticMarkup(
    <Pagination
      page={2}
      pageCount={3}
      href={(page) => `?page=${page}`}
      labels={{
        previous: "Blaenorol",
        next: "Nesaf",
        previousPage: "Tudalen flaenorol",
        nextPage: "Tudalen nesaf",
      }}
    />,
  );
  // The visible word is hidden from screen readers, and the whole name follows it.
  expect(welsh).toContain(
    '<span aria-hidden="true">Blaenorol</span><span class="x-govuk-ui-visually-hidden">Tudalen flaenorol</span>',
  );
  expect(welsh).toContain(
    '<span aria-hidden="true">Nesaf</span><span class="x-govuk-ui-visually-hidden">Tudalen nesaf</span>',
  );
});

test("an extension's component takes its words from a labels provider too", () => {
  const html = renderToStaticMarkup(
    <LabelsProvider labels={{ editor: { toolbar: "Fformatio" } }}>
      <Editor label="Disgrifiad" />
    </LabelsProvider>,
  );
  expect(html).toContain('aria-label="Fformatio"');
});

test("a toggle group and filter chips with a name send their chosen values with a form", () => {
  const toggles = renderToStaticMarkup(
    <ToggleGroup aria-label="View" name="view" defaultValue={["grid"]}>
      <ToggleGroupItem value="list">List</ToggleGroupItem>
      <ToggleGroupItem value="grid">Grid</ToggleGroupItem>
    </ToggleGroup>,
  );
  expect(toggles).toContain('<input type="hidden" name="view" value="grid"/>');
  expect(toggles).not.toContain('value="list"/>');
  const chips = renderToStaticMarkup(
    <FilterChips label="Status" name="status" defaultValue={["open", "closed"]}>
      <FilterChip value="open">Open</FilterChip>
      <FilterChip value="closed">Closed</FilterChip>
    </FilterChips>,
  );
  expect(chips.match(/<input type="hidden" name="status"/gu)).toHaveLength(2);
  // A Form's kept answers start them, and a disabled group sends nothing.
  const restored = renderToStaticMarkup(
    <Form defaultValues={{ view: "list", status: ["closed"] }}>
      <ToggleGroup aria-label="View" name="view" disabled>
        <ToggleGroupItem value="list">List</ToggleGroupItem>
      </ToggleGroup>
      <FilterChips label="Status" name="status">
        <FilterChip value="closed">Closed</FilterChip>
      </FilterChips>
    </Form>,
  );
  expect(restored).toContain('<input type="hidden" disabled="" name="view" value="list"/>');
  expect(restored).toContain('<input type="hidden" name="status" value="closed"/>');
  // Without a name, nothing is sent.
  expect(
    renderToStaticMarkup(
      <ToggleGroup aria-label="View" defaultValue={["grid"]}>
        <ToggleGroupItem value="grid">Grid</ToggleGroupItem>
      </ToggleGroup>,
    ),
  ).not.toContain('type="hidden"');
});

test("a part's own name comes first, and its default comes from a labels provider", () => {
  const html = renderToStaticMarkup(
    <LabelsProvider
      labels={{
        backLink: { back: "Yn ôl" },
        feedback: { question: "Ydy’r dudalen hon yn ddefnyddiol?" },
        cookieBanner: { accept: "Derbyn cwcis dadansoddi" },
      }}
    >
      <BackLink href="#" />
      <BackLink href="#">Previous question</BackLink>
      <Feedback />
      <CookieBanner />
    </LabelsProvider>,
  );
  for (const words of [
    "Yn ôl",
    "Previous question",
    "Ydy’r dudalen hon yn ddefnyddiol?",
    "Derbyn cwcis dadansoddi",
  ]) {
    expect(html).toContain(words);
  }
});

test("a step takes a fieldset's props and the level of its title", () => {
  const html = renderToStaticMarkup(
    <FormSteps layout="card">
      <FormStep
        id="contact"
        title="How can we contact you?"
        titleLevel={2}
        className="contact-step"
        style={{ marginTop: 8 }}
        data-step-name="contact"
      >
        <Input name="email" label="Email address" />
      </FormStep>
    </FormSteps>,
  );
  expect(html).toMatch(
    /<fieldset role="presentation" id="contact" style="margin-top:8px" data-step-name="contact" class="x-govuk-ui-form-step contact-step"/u,
  );
  expect(html).toContain('<h2 class="x-govuk-ui-form-step-title">How can we contact you?</h2>');
});

test("a form in steps comes back with the steps users answered and skipped", () => {
  // A part among the steps reads what a service keeps with the answers.
  function Kept() {
    const steps = useFormSteps();
    return <output>{JSON.stringify([steps?.answered, steps?.skipped, steps?.settled])}</output>;
  }
  const html = renderToStaticMarkup(
    <FormSteps layout="card" defaultStep={2} defaultSettled={{ answered: [0], skipped: [1] }}>
      <Kept />
      <FormStep optional>
        <Input name="name" label="What is your name?" />
      </FormStep>
      <FormStep optional>
        <Input name="email" label="Email address" />
      </FormStep>
      <FormStep optional>
        <Input name="phone" label="Phone number" />
      </FormStep>
    </FormSteps>,
  );
  expect(html).toContain("<output>[[0],[1],2]</output>");
  // The card's ring counts both as the form comes back.
  expect(html).toMatch(/role="progressbar"[^>]*aria-valuenow="2"/u);
});

test("a form in steps draws once each part a service places, and its buttons beside Continue", () => {
  const steps = (
    <FormSteps actions={<Button>Save and come back later</Button>}>
      <FormStepsProgress className="own-progress" />
      <FormStep>
        <Input name="name" label="What is your name?" />
      </FormStep>
      <FormStep>
        <Input name="email" label="Email address" />
      </FormStep>
    </FormSteps>
  );
  const html = renderToStaticMarkup(steps);
  // The progress placed among the steps is drawn once, in its place, with the service's class.
  expect(html.match(/Question 1 of 2/gu)).toHaveLength(1);
  expect(html).toContain('<p class="x-govuk-ui-form-steps-progress own-progress">');
  // The form's own buttons come after Continue.
  expect(html).toMatch(/Continue.*Save and come back later/su);
  // The first step has no way back, wherever the Back link is placed.
  const provided = renderToStaticMarkup(
    <FormStepsProvider>
      <FormStepsBack />
      {steps}
    </FormStepsProvider>,
  );
  expect(provided).not.toContain("x-govuk-ui-back-link");
});

test("the answers' summary shows only on Check your answers, with its heading at its level", () => {
  const steps = (start: number) => (
    <FormSteps defaultStep={start}>
      <FormStep>
        <Input name="name" label="What is your name?" />
      </FormStep>
      <FormStepsSummary title="Your details" titleLevel={2} className="own-summary" />
    </FormSteps>
  );
  expect(renderToStaticMarkup(steps(0))).not.toContain("own-summary");
  const review = renderToStaticMarkup(steps(1));
  expect(review).toContain('<div class="x-govuk-ui-form-steps-review own-summary">');
  expect(review).toContain(
    '<h2 class="x-govuk-ui-form-steps-review-title" tabindex="-1">Your details</h2>',
  );
  // The form lists no answers of its own beside it.
  expect(review.match(/x-govuk-ui-form-steps-review[ "]/gu)).toHaveLength(1);
  expect(review).not.toContain("Check your answers");
});

test("storage that the browser blocks is no storage, not an error", () => {
  const before = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    get() {
      throw new DOMException("The operation is insecure.", "SecurityError");
    },
  });
  try {
    expect(browserStorage()).toBeNull();
  } finally {
    if (before) {
      Object.defineProperty(globalThis, "localStorage", before);
    } else {
      Reflect.deleteProperty(globalThis, "localStorage");
    }
  }
});

test("a combobox starts with its chosen option's label in its input", () => {
  const items = [
    { value: "uk", label: "United Kingdom" },
    { value: "fr", label: "France" },
  ];
  expect(
    renderToStaticMarkup(<Combobox label="Country" items={items} defaultValue="uk" />),
  ).toMatch(/<input[^>]*value="United Kingdom"/u);
  // Text of the service's own comes first.
  expect(
    renderToStaticMarkup(
      <Combobox label="Country" items={items} defaultValue="uk" defaultInputValue="Uni" />,
    ),
  ).toMatch(/<input[^>]*value="Uni"/u);
});

test("a file upload starts from files given to it, and can leave their list to a service", () => {
  const plan = new File(["plan"], "floor-plan.pdf", { type: "application/pdf" });
  const listed = renderToStaticMarkup(
    <FileUpload label="Upload a floor plan" defaultFiles={[plan]} />,
  );
  expect(listed).toContain('<span class="x-govuk-ui-file-upload-name">floor-plan.pdf</span>');
  expect(listed).toMatch(/aria-describedby="[^"]*-files"/u);
  const unlisted = renderToStaticMarkup(
    <FileUpload label="Upload a floor plan" defaultFiles={[plan]} list={false} />,
  );
  expect(unlisted).not.toContain("x-govuk-ui-file-upload-files");
  expect(unlisted).not.toContain("-files");
});

/** Rivers by river basin district, as Tree's example has them, with a third level for the tests. */
const rivers: TreeNode[] = [
  {
    value: "thames-district",
    label: "Thames",
    children: [
      {
        value: "thames",
        label: "Thames",
        children: [
          { value: "kennet", label: "Kennet" },
          { value: "lambourn", label: "Lambourn", disabled: true },
        ],
      },
      { value: "wey", label: "Wey" },
    ],
  },
  { value: "severn-district", label: "Severn", children: [{ value: "wye", label: "Wye" }] },
  { value: "dee", label: "Dee" },
];

test("a tree's model lists what shows, finds a node's ancestors, and searches keeping where each match is", () => {
  const index = indexTree(rivers);
  expect(index.get("kennet")).toMatchObject({ parent: "thames", level: 3 });
  expect(ancestorsOf(index, "kennet")).toEqual(["thames", "thames-district"]);
  expect(ancestorsOf(index, "unknown")).toEqual([]);
  expect(treeBranches(rivers)).toEqual(["thames-district", "thames", "severn-district"]);
  // A closed branch hides its children, however many of them are open.
  expect(visibleValues(rivers, new Set(["thames"]))).toEqual([
    "thames-district",
    "severn-district",
    "dee",
  ]);
  expect(visibleValues(rivers, new Set(["thames-district", "thames"]))).toEqual([
    "thames-district",
    "thames",
    "kennet",
    "lambourn",
    "wey",
    "severn-district",
    "dee",
  ]);
  // A match shows with its ancestors, which open but are no matches themselves.
  const kennet = searchTree(rivers, " KEN ", labelHas);
  expect(kennet.items).toEqual([
    {
      value: "thames-district",
      label: "Thames",
      children: [
        { value: "thames", label: "Thames", children: [{ value: "kennet", label: "Kennet" }] },
      ],
    },
  ]);
  expect([...kennet.matched]).toEqual(["kennet"]);
  expect([...kennet.open].sort()).toEqual(["thames", "thames-district"]);
  // A branch that matches keeps all its children, closed unless one matches too.
  const thames = searchTree(rivers, "thames", labelHas);
  expect(thames.items[0]?.children?.[0]?.children).toHaveLength(2);
  expect(thames.items[0]?.children?.map((node) => node.value)).toEqual(["thames", "wey"]);
  expect([...thames.matched].sort()).toEqual(["thames", "thames-district"]);
  expect([...thames.open]).toEqual(["thames-district"]);
  expect(searchTree(rivers, "tweed", labelHas).items).toEqual([]);
  // A branch that matches keeps every node inside it, even within a branch that holds another match.
  const thamesAndKennet = searchTree(rivers, "e", (_, node) =>
    ["Thames", "Kennet"].includes(node.label),
  );
  expect(thamesAndKennet.items[0]).toBe(rivers[0]);
  expect([...thamesAndKennet.open].sort()).toEqual(["thames", "thames-district"]);
});

test("a tree is WAI-ARIA's tree: named by its label, with one tab stop, open around its choice, and sent with a form", () => {
  const html = renderToStaticMarkup(
    <Tree
      id="river"
      name="river"
      label="Which river did you fish?"
      hint="By district"
      items={rivers}
      defaultValue="kennet"
    />,
  );
  const items = [...html.matchAll(/<li (?<attributes>[^>]*)>/gu)].map(
    (match) => match.groups?.attributes ?? "",
  );
  const item = (label: string) => {
    const id = html.match(
      new RegExp(`id="([^"]+)" class="x-govuk-ui-tree-label">${label}<`, "u"),
    )?.[1];
    return items.find((attributes) => attributes.includes(`aria-labelledby="${id}"`)) ?? "";
  };
  expect(html).toContain('<label id="river-label" class="x-govuk-ui-label">');
  const tree = /<ul [^>]*role="tree"[^>]*>/u.exec(html)?.[0] ?? "";
  expect(tree).toContain('id="river"');
  expect(tree).toContain('aria-labelledby="river-label"');
  expect(tree).toContain('aria-describedby="river-hint"');
  // The branches around the chosen river are open, and it alone is the tab stop.
  expect(items.filter((attributes) => attributes.includes('tabindex="0"'))).toEqual([
    item("Kennet"),
  ]);
  expect(item("Kennet")).toContain('aria-selected="true"');
  expect(item("Kennet")).not.toContain("aria-expanded");
  expect(html.match(/aria-expanded="true"/gu)).toHaveLength(2);
  expect(item("Severn")).toContain('aria-expanded="false"');
  // A district is a heading for its rivers, so it cannot be chosen, and a press opens it.
  expect(item("Severn")).not.toContain("aria-selected");
  expect(item("Severn")).toContain('data-sound="open"');
  expect(item("Dee")).toContain('aria-selected="false"');
  expect(item("Lambourn")).toContain('aria-disabled="true"');
  // A press on a district opens it, so its chevron is only a picture of that, with no button.
  expect(html).not.toContain("<button");
  // A district given as the value is not chosen, because users cannot choose it.
  expect(
    renderToStaticMarkup(
      <TreeControl aria-label="Rivers" items={rivers} defaultValue="severn-district" />,
    ),
  ).not.toMatch(/data-selected|aria-selected="true"|x-govuk-ui-tree-tick/u);
  expect(html).toContain('<input type="hidden" name="river" value="kennet"/>');
  // Composed from its parts, it matches.
  expect(
    renderToStaticMarkup(
      <Field controlId="river" name="river" hasHint>
        <Label htmlFor={null}>Which river did you fish?</Label>
        <Hint>By district</Hint>
        <ErrorMessage />
        <TreeControl items={rivers} defaultValue="kennet" />
      </Field>,
    ).replace(/ (?:id|aria-labelledby|aria-describedby)="(?:_|base-ui-)[^"]*"/gu, ""),
  ).toBe(html.replace(/ (?:id|aria-labelledby|aria-describedby)="(?:_|base-ui-)[^"]*"/gu, ""));
  // With nothing chosen, Tab reaches the first node. Where a branch can be chosen too, its chevron
  // is a button out of the tab order, named for a screen reader on a touch screen.
  const fresh = renderToStaticMarkup(
    <TreeControl aria-label="Rivers" items={rivers} choose="any" />,
  );
  expect(fresh.match(/tabindex="0"/gu)).toHaveLength(1);
  expect(fresh).toMatch(
    /<li [^>]*aria-selected="false" tabindex="0"[^>]*><div class="x-govuk-ui-tree-row"><button type="button" tabindex="-1" class="x-govuk-ui-tree-toggle" aria-label="Expand Thames"/u,
  );
  expect(fresh).toContain('aria-label="Rivers"');
  expect(fresh).not.toContain('aria-labelledby="undefined');
});

test("a tree's item takes a service's class and badge, and can be another part's element", () => {
  const html = renderToStaticMarkup(
    <TreeControl aria-label="Rivers" items={rivers.slice(1)}>
      {(node, { branch }) => (
        <ContextMenu>
          <ContextMenuTrigger
            render={
              <TreeItem className="mine" badge={branch ? node.children?.length : undefined} />
            }
          />
        </ContextMenu>
      )}
    </TreeControl>,
  );
  // The context menu's area is the item itself, with no element between it and its list.
  expect(html).toMatch(/<ul [^>]*role="tree"[^>]*><li [^>]*role="treeitem"/u);
  expect(html).toMatch(
    /<li [^>]*class="x-govuk-ui-tree-item mine x-govuk-ui-context-menu-trigger"/u,
  );
  expect(html).toMatch(
    /aria-describedby="(?<id>[^"]+)"[^>]*>.*<span id="\k<id>" class="x-govuk-ui-tree-badge">1<\/span>/u,
  );
  // A name of the service's own takes the label's place.
  const named = renderToStaticMarkup(
    <TreeControl aria-label="Rivers" items={rivers.slice(2)}>
      {() => <TreeItem aria-label="The River Dee" />}
    </TreeControl>,
  );
  expect(named).toContain('aria-label="The River Dee"');
  expect(named).not.toMatch(/<li [^>]*aria-labelledby/u);
});

test("a tree select is its parts in a bound field, and its button shows the chosen node's label", () => {
  const html = renderToStaticMarkup(
    <TreeSelect
      id="river"
      name="river"
      label="Which river did you fish?"
      items={rivers}
      defaultValue="wye"
      placeholder="Choose a river"
    />,
  );
  expect(html).toContain('<label for="river" class="x-govuk-ui-label">');
  expect(html).toMatch(
    /<button [^>]*role="combobox"[^>]*id="river"|<button [^>]*id="river"[^>]*role="combobox"/u,
  );
  expect(html).toContain('<span class="x-govuk-ui-select-value">Wye</span>');
  expect(html).toContain('<input type="hidden" name="river" value="wye"/>');
  expect(
    renderToStaticMarkup(<TreeSelect label="River" items={rivers} placeholder="Choose a river" />),
  ).toContain('<span class="x-govuk-ui-select-value" data-placeholder="">Choose a river</span>');
  expect(html).toBe(
    renderToStaticMarkup(
      <Field controlId="river" name="river">
        <Label>Which river did you fish?</Label>
        <Hint />
        <ErrorMessage />
        <TreeSelectControl items={rivers} defaultValue="wye" placeholder="Choose a river" />
      </Field>,
    ),
  );
});
