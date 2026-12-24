import { Editor, EditorContent, EditorPrompt } from "@x-govuk-ui/jorjorwel";
import { ChoroplethMap } from "@x-govuk-ui/memetics";
import { type ComponentType, StrictMode, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Board,
  BoardCard,
  BoardColumn,
  Bubble,
  BubbleContent,
  BubbleReactionPicker,
  Button,
  Callout,
  CalloutContent,
  ChatInput,
  ChatInputDictation,
  type DictationRecogniser,
  DropdownMenu,
  DropdownMenuTrigger,
  Form,
  FormStep,
  FormSteps,
  ImageGeneration,
  Input,
  Lightbox,
  MenuContent,
  MenuItem,
  MessageScroller,
  MessageScrollerItem,
  ReasoningStep,
  ReasoningSteps,
  SidePanel,
  SidePanelClose,
  SidePanelLayout,
  SidePanelProvider,
  SidePanelTrigger,
  Tour,
  TourStep,
} from "x-govuk-ui";

/*
 * Pages that a test needs and that no example shows. In each, a service does what an example never
 * does, such as a save that fails, a move it refuses or an answer that comes late. A test opens one
 * by its name with the `openCase` fixture. An example is the usage code that services copy, so it
 * is no place for a fault made on purpose.
 */

/**
 * A service that answers only when the test says, by pressing one of its buttons. Its errors are
 * numbered, because WebKit reports an error once however often it is thrown again.
 */
function useService() {
  const failures = useRef(0);
  const waiting = useRef<{ answer: () => void; fail: (error: Error) => void } | null>(null);
  return {
    ask: () =>
      new Promise<void>((answer, fail) => {
        waiting.current = { answer, fail };
      }),
    controls: (
      // A press leaves focus where it is, as an answer from a service would.
      <p onMouseDown={(event) => event.preventDefault()}>
        <button type="button" onClick={() => waiting.current?.answer()}>
          Service answers
        </button>
        <button
          type="button"
          onClick={() => {
            failures.current += 1;
            waiting.current?.fail(new Error(`Failure ${failures.current}`));
          }}
        >
          Service fails
        </button>
      </p>
    ),
  };
}

/** A board whose service takes its time over a move, and may refuse it. */
function BoardAnswers() {
  const service = useService();
  const [stages, setStages] = useState<Record<string, string[]>>({
    Sent: ["First", "Second", "Third"],
    Checked: ["Fourth"],
  });
  const move = (card: string, to: string, before: string | null) =>
    setStages((now) =>
      Object.fromEntries(
        Object.entries(now).map(([stage, cards]) => {
          const rest = cards.filter((each) => each !== card);
          const at = before ? rest.indexOf(before) : rest.length;
          return [stage, stage === to ? [...rest.slice(0, at), card, ...rest.slice(at)] : rest];
        }),
      ),
    );
  return (
    <>
      <Board
        label="Applications"
        onMove={async (card, to, before) => {
          await service.ask();
          move(card, to, before);
        }}
      >
        {Object.entries(stages).map(([stage, cards]) => (
          <BoardColumn key={stage} value={stage} label={stage}>
            {cards.map((card) => (
              <BoardCard key={card} value={card} label={card}>
                {card}
              </BoardCard>
            ))}
          </BoardColumn>
        ))}
      </Board>
      {service.controls}
      <Input label="Search" name="search" />
      <Button onClick={() => move("Second", "Checked", null)}>A colleague moves Second</Button>
    </>
  );
}

/** A message that is a link, and takes reactions when it is held. */
function BubbleLink() {
  return (
    <Bubble style={{ marginTop: 80 }}>
      <BubbleContent render={<a href="#followed" />}>Read the guidance</BubbleContent>
      <BubbleReactionPicker options={[{ emoji: "👍", label: "thumbs up" }]} />
    </Bubble>
  );
}

/** A message box that a service disables while users dictate to it. */
function DictationDisabled() {
  const [disabled, setDisabled] = useState(false);
  const [microphone, setMicrophone] = useState("off");
  const recogniser = useMemo<DictationRecogniser>(
    () => ({
      start: (_options, { onEnd }) => {
        setMicrophone("on");
        return () => {
          setMicrophone("off");
          onEnd();
        };
      },
    }),
    [],
  );
  return (
    <>
      <ChatInput disabled={disabled}>
        <ChatInputDictation recogniser={recogniser} />
      </ChatInput>
      <Button onClick={() => setDisabled(!disabled)}>{disabled ? "Enable" : "Disable"}</Button>
      <p role="status">The microphone is {microphone}</p>
    </>
  );
}

/** A form whose first send fails before it reaches the service. */
function FormFails() {
  const [sent, setSent] = useState(0);
  return (
    <Form
      onSubmit={async () => {
        await Promise.resolve();
        setSent((count) => count + 1);
        if (sent === 0) {
          throw new Error("The service cannot be reached");
        }
      }}
    >
      <Input name="reference" label="Reference" />
      <Button type="submit">Send</Button>
      <p role="status">Sent {sent} times</p>
    </Form>
  );
}

/** A log with a question to ask in it, whose long reply starts before the log has reached it. */
function ScrollerReply() {
  const [asked, setAsked] = useState(false);
  const [lines, setLines] = useState(0);
  return (
    <div style={{ display: "grid", height: 300 }}>
      <MessageScroller label="Messages">
        {["one", "two", "three", "four", "five", "six"].map((id) => (
          <MessageScrollerItem key={id} id={id} anchor>
            <p style={{ height: 80 }}>Message {id}</p>
          </MessageScrollerItem>
        ))}
        <MessageScrollerItem id="suggestion">
          <Button
            onClick={() => {
              setAsked(true);
              setTimeout(() => setLines(30), 100);
            }}
          >
            Ask about a licence
          </Button>
        </MessageScrollerItem>
        {asked && (
          <MessageScrollerItem id="question" anchor>
            <p>Do I need a licence?</p>
          </MessageScrollerItem>
        )}
        {lines > 0 && (
          <MessageScrollerItem id="reply">
            <p style={{ height: lines * 20 }}>A long reply</p>
          </MessageScrollerItem>
        )}
      </MessageScroller>
      <Button onClick={() => setLines(lines + 10)}>Add to the reply</Button>
    </div>
  );
}

/** A Side panel whose service is told as it opens and closes, and does not decide it. */
function SidePanelTold() {
  const [told, setTold] = useState<boolean[]>([]);
  return (
    <SidePanelProvider
      defaultOpen={false}
      storageKey="case-notes"
      onOpenChange={(open) => setTold([...told, open])}
    >
      <SidePanelTrigger>Show notes</SidePanelTrigger>
      <SidePanelLayout>
        <p role="status">{told.map((open) => (open ? "opened" : "closed")).join(", ")}</p>
        <SidePanel label="Notes">
          <SidePanelClose />
        </SidePanel>
      </SidePanelLayout>
    </SidePanelProvider>
  );
}

/** A Side panel whose service keeps whether it is open, and takes a moment over it. */
function SidePanelLater() {
  const [open, setOpen] = useState(false);
  return (
    <SidePanelProvider open={open} onOpenChange={(next) => setTimeout(() => setOpen(next), 100)}>
      <SidePanelTrigger>Show notes</SidePanelTrigger>
      <SidePanelLayout>
        <p>The work</p>
        <SidePanel label="Notes">
          <SidePanelClose />
        </SidePanel>
      </SidePanelLayout>
    </SidePanelProvider>
  );
}

/** Steps whose second saves its answer as users go on from it. */
function StepsSave() {
  const service = useService();
  return (
    <>
      <FormSteps history checkAnswers onComplete={service.ask}>
        <FormStep>
          <Input name="name" label="What is your name?" pageHeading />
        </FormStep>
        <FormStep onContinue={service.ask}>
          <Input name="email" label="What is your email address?" pageHeading />
        </FormStep>
        <FormStep>
          <Input name="phone" label="What is your phone number?" pageHeading />
        </FormStep>
      </FormSteps>
      {service.controls}
    </>
  );
}

/** Steps that end once sent, whose service is told of each step. */
function StepsSent() {
  const [shown, setShown] = useState<number[]>([]);
  return (
    <>
      <FormSteps
        history
        checkAnswers
        onComplete={() => {}}
        onStepChange={(step) => setShown((was) => [...was, step])}
      >
        <FormStep>
          <Input name="name" label="What is your name?" pageHeading />
        </FormStep>
        <FormStep>
          <Input name="phone" label="What is your phone number?" pageHeading />
        </FormStep>
      </FormSteps>
      <p role="status">Steps shown: {shown.join(", ")}</p>
    </>
  );
}

/** Steps whose service finds something wrong once all the answers are sent. */
function StepsRefused() {
  const service = useService();
  return (
    <>
      <FormSteps
        history
        checkAnswers
        onComplete={async () => {
          await service.ask();
          return { phone: "Enter a phone number we can call" };
        }}
      >
        <FormStep>
          <Input name="name" label="What is your name?" pageHeading />
        </FormStep>
        <FormStep>
          <Input name="phone" label="What is your phone number?" pageHeading />
        </FormStep>
      </FormSteps>
      {service.controls}
    </>
  );
}

/** A document whose mentions come from a service's search. */
function PromptSearches() {
  const service = useService();
  return (
    <>
      <Editor label="Notes">
        <EditorContent />
        <EditorPrompt
          trigger="@"
          name="person"
          label="Team members"
          search={async () => {
            await service.ask();
            return [{ value: "baldwin", label: "Stanley Baldwin" }];
          }}
        />
      </Editor>
      {service.controls}
    </>
  );
}

/** Reasoning steps that a reply from an earlier visit shows open, with the work long done. */
function ReasoningOpen() {
  const [active, setActive] = useState(false);
  return (
    <>
      <ReasoningSteps defaultOpen active={active} title="Checked 3 pages">
        <ReasoningStep>Read the question</ReasoningStep>
      </ReasoningSteps>
      <Button onClick={() => setActive(!active)}>{active ? "Finish" : "Start"}</Button>
    </>
  );
}

/** An image being made, which a service gives, cannot load, or takes away again at once. */
function ImageComes() {
  const photo = "/assets/photos/battersea-power-station.jpg";
  const [src, setSrc] = useState<string>();
  return (
    <>
      <ImageGeneration src={src} alt="Battersea Power Station" width={300} height={200} />
      <Button onClick={() => setSrc(photo)}>Give it</Button>
      <Button onClick={() => setSrc("/assets/photos/no-such-photo.jpg")}>
        Give one that fails
      </Button>
      <Button onClick={() => setSrc(undefined)}>Take it away</Button>
    </>
  );
}

/** A gallery whose photos users can delete from the viewer. */
function LightboxDeletes() {
  const [photos, setPhotos] = useState(["red", "green"]);
  return (
    <>
      <Button onClick={() => setPhotos([...photos, "blue"])}>Add a photo</Button>
      <Lightbox
        images={photos.map((colour) => ({
          src: `data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="${colour}"/></svg>`,
          alt: colour,
          width: 300,
          height: 200,
          caption: (
            <Button onClick={() => setPhotos(photos.filter((each) => each !== colour))}>
              Delete this photo
            </Button>
          ),
        }))}
      />
    </>
  );
}

/** A map whose areas change while users read one of them, as when it goes on to smaller areas. */
function MapChanges() {
  const [codes, setCodes] = useState(["West", "Middle", "East"]);
  return (
    <>
      <Button onClick={() => setCodes(["West", "East"])}>Leave Middle out</Button>
      <ChoroplethMap
        title="The East has the most"
        description="The East has the most."
        label="Licences"
        height={200}
        data={{ West: 1, Middle: 2, East: 3 }}
        areas={codes.map((code) => {
          const x = ["West", "Middle", "East"].indexOf(code);
          const ring = [
            [x, 0],
            [x + 1, 0],
            [x + 1, 1],
            [x, 1],
            [x, 0],
          ];
          return { code, name: code, geometry: { type: "Polygon", coordinates: [ring] } };
        })}
      />
    </>
  );
}

/** A notice that closes itself, with a button that goes once it is pressed. */
function NoticeButtonGoes() {
  const [saved, setSaved] = useState(false);
  return (
    <>
      <p id="reference">Your reference is LIC 4821 7730 21</p>
      <Callout anchor="#reference" defaultOpen>
        <CalloutContent
          title="Keep your reference"
          timeout={2000}
          closeButton={false}
          actions={saved ? <p>Saved</p> : <Button onClick={() => setSaved(true)}>Save</Button>}
        />
      </Callout>
    </>
  );
}

/** A notice that opens again from a button, with a menu of its own and no line for its time. */
function NoticeAgain() {
  const [open, setOpen] = useState(true);
  return (
    <>
      <p id="reference">Your reference is LIC 4821 7730 21</p>
      <Button id="open-notice" onClick={() => setOpen(true)}>
        Show the notice
      </Button>
      <Callout anchor="#reference" open={open} onOpenChange={setOpen}>
        <CalloutContent
          title="Keep your reference"
          timeout={2000}
          countdown={false}
          actions={
            <DropdownMenu>
              <DropdownMenuTrigger>Options</DropdownMenuTrigger>
              <MenuContent>
                <MenuItem>Copy it</MenuItem>
              </MenuContent>
            </DropdownMenu>
          }
        />
      </Callout>
    </>
  );
}

/** A notice whose page is drawn again, with a new `ref` function each time, as users read it. */
function NoticeDrawnAgain() {
  const [draws, setDraws] = useState(1);
  return (
    <>
      <p id="reference">Your reference is LIC 4821 7730 21</p>
      <Button onClick={() => setDraws(draws + 1)}>Draw again</Button>
      <p role="status">Drawn {draws} times</p>
      <Callout anchor="#reference" defaultOpen>
        <CalloutContent title="Keep your reference" timeout={2000} ref={() => {}} />
      </Callout>
    </>
  );
}

/** A tour whose second step is far down the page, and which keeps its progress. */
function TourScrolls() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button id="first" onClick={() => setOpen(true)}>
        Take the tour
      </Button>
      <p id="second" style={{ marginTop: 4000 }}>
        The second part
      </p>
      <Tour open={open} onOpenChange={setOpen} storageKey="case-tour">
        <TourStep target="#first" title="The first part" />
        <TourStep target="#second" title="The second part" />
      </Tour>
    </>
  );
}

const cases = {
  "board-answers": BoardAnswers,
  "bubble-link": BubbleLink,
  "dictation-disabled": DictationDisabled,
  "form-fails": FormFails,
  "image-comes": ImageComes,
  "lightbox-deletes": LightboxDeletes,
  "map-changes": MapChanges,
  "notice-again": NoticeAgain,
  "notice-button-goes": NoticeButtonGoes,
  "notice-drawn-again": NoticeDrawnAgain,
  "prompt-searches": PromptSearches,
  "reasoning-open": ReasoningOpen,
  "scroller-reply": ScrollerReply,
  "side-panel-later": SidePanelLater,
  "side-panel-told": SidePanelTold,
  "steps-refused": StepsRefused,
  "steps-save": StepsSave,
  "steps-sent": StepsSent,
  "tour-scrolls": TourScrolls,
} satisfies Record<string, ComponentType>;

export type CaseName = keyof typeof cases;

const Case = cases[location.hash.slice(1) as CaseName];
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Case />
  </StrictMode>,
);
