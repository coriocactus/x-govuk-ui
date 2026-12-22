// The front page's notice that the site is not GOV.UK's, as a rubber stamp's print in red ink.
//
// The notice is printed as the page opens, in the space beneath the links. The logo's crown is the
// stamp, a handle on a flat base. A press on any clear part of the page sends the crown there, and
// it prints the notice again and goes back to the logo. The prints it leaves are decoration, so
// they sit behind the page's content and are hidden from screen readers.

import { type CSSProperties, type MouseEvent, useRef, useState } from "react";
import type { PlaySound } from "x-govuk-ui";
import { brandPaths } from "./brand";

/**
 * The crown's way from the logo to where it prints, in pixels. The crown that moves is drawn in the
 * logo's own box, so that it takes the logo's crown's place to the pixel as it leaves and returns.
 */
type Flight = {
  left: number;
  top: number;
  width: number;
  height: number;
  across: number;
  down: number;
  /** How many times larger the crown is as it prints, so that it covers most of the print. */
  scale: number;
};
type Print = {
  id: number;
  /** The middle of the print, as a share of the page, so it keeps its place as the window changes. */
  x: number;
  y: number;
  /** Degrees. */
  tilt: number;
  /** Set until the crown is back at the logo. */
  flight?: Flight | undefined;
};
/** The most prints kept. The oldest goes first, from beneath the others. */
const most = 40;

/** The notice, laid out so that NOT and GOV.UK are what users read first. */
function Notice() {
  return (
    <span className="stamp-print">
      <span className="stamp-not">Not</span>{" "}
      <span className="stamp-rest">
        <span>affiliated with or</span> <span>endorsed by</span>{" "}
        <span className="stamp-name">GOV.UK</span>
      </span>
    </span>
  );
}

const between = (from: number, to: number) => from + Math.random() * (to - from);

/** The notice, and the part of the page that prints it again. */
export function Stamp({ play }: { play: PlaySound }) {
  const notice = useRef<HTMLParagraphElement>(null);
  const next = useRef(0);
  const [prints, setPrints] = useState<Print[]>([]);

  const thud = () => void play("destructive", { detune: -700 }).catch(() => {});

  const press = (event: MouseEvent<HTMLButtonElement>) => {
    const page = event.currentTarget.closest(".home")!.getBoundingClientRect();
    const logo = document.querySelector(".home .brand-logo")!.getBoundingClientRect();
    const crown = document.querySelector(".home .brand-crown")!.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = notice.current!;
    // A press from the keyboard has no place, so the print goes anywhere it fits.
    const keyed = event.detail === 0;
    const x = keyed ? between(width / 2, page.width - width / 2) : event.clientX - page.left;
    const y = keyed ? between(height / 2, page.height - height / 2) : event.clientY - page.top;
    // The crown would only appear and vanish without its movement, so then it stays in the logo.
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const flight = {
      left: logo.left - page.left,
      top: logo.top - page.top,
      width: logo.width,
      height: logo.height,
      across: x - (crown.left - page.left + crown.width / 2),
      down: y + height / 2 - (crown.bottom - page.top),
      scale: (width * 0.8) / crown.width,
    };
    const print: Print = {
      id: next.current++,
      x: x / page.width,
      y: y / page.height,
      tilt: between(-14, 14),
      ...(!still && { flight }),
    };
    setPrints((before) => [...before, print].slice(-most));
    if (still) {
      thud();
    }
  };
  const back = (id: number) =>
    setPrints((before) =>
      before.map((print) => (print.id === id ? { ...print, flight: undefined } : print)),
    );

  return (
    <>
      <p ref={notice} className="stamp-notice">
        <Notice />
      </p>
      <div className="stamp-prints" aria-hidden="true">
        {prints.map(({ id, x, y, tilt, flight }) => (
          <span
            key={id}
            className="stamp-copy"
            data-landing={flight && ""}
            style={{ left: `${x * 100}%`, top: `${y * 100}%`, rotate: `${tilt}deg` }}
            // The print shows as the crown comes down on it.
            onAnimationStart={thud}
          >
            <Notice />
          </span>
        ))}
      </div>
      {/* It reaches across the page, behind everything on it. workbench.css says how. */}
      <button
        type="button"
        className="stamp-pad"
        aria-label="Stamp the notice on the page again"
        data-sound="off"
        onClick={press}
      />
      <div className="stamp-crowns">
        {prints.map(
          ({ id, tilt, flight }) =>
            flight && (
              <svg
                key={id}
                className="stamp-crown"
                viewBox="0 0 328 60"
                fill="currentColor"
                aria-hidden="true"
                style={
                  {
                    left: flight.left,
                    top: flight.top,
                    width: flight.width,
                    height: flight.height,
                    "--stamp-across": `${flight.across}px`,
                    "--stamp-down": `${flight.down}px`,
                    "--stamp-scale": flight.scale,
                    "--stamp-tilt": `${tilt}deg`,
                  } as CSSProperties
                }
                onAnimationEnd={() => back(id)}
              >
                <path d={brandPaths.crown} />
              </svg>
            ),
        )}
      </div>
    </>
  );
}
