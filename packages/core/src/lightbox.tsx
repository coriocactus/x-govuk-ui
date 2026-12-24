"use client";

import { Dialog as Primitive } from "@base-ui/react/dialog";
import { AnimatePresence, motion } from "motion/react";
import {
  type ComponentPropsWithRef,
  type CSSProperties,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { MediaCredit } from "./card";
import { useLabels } from "./labels";
import { duration, useMotionTiming } from "./motion";
import { useOverlaySound } from "./overlay";
import { useScopeSound } from "./sound-scope";

export type LightboxImage = {
  src: string;
  /** Describes the photo, for users who cannot see it. */
  alt: string;
  /**
   * The photo's own size, or any size with its proportions, so rows are laid out before it loads.
   */
  width: number;
  height: number;
  caption?: ReactNode;
  /** Who made the photo. It shows as a MediaCredit on the thumbnail, and beside the caption. */
  credit?: string;
};

export type LightboxProps = ComponentPropsWithRef<"ul"> & {
  images: readonly LightboxImage[];
  /** The height rows aim for, in pixels. Each row grows a little to fill the width exactly. */
  rowHeight?: number;
  /** The space between photos, in pixels. */
  gap?: number;
  /** Names the gallery and the viewer for screen readers. */
  label?: string;
};

type Rect = { left: number; top: number; width: number; height: number };

const centre = (rect: Rect) => [rect.left + rect.width / 2, rect.top + rect.height / 2] as const;

/**
 * Moves the photo between a thumbnail's place and its own, growing or shrinking on the way. At the
 * thumbnail's end it has the thumbnail's corners and no shadow, so the two match where they swap.
 *
 * The photo is moved in two ways, each by properties of its own. Its slide between photos is its
 * `transform`. Its way to and from a thumbnail is its `translate` and `scale`, which the browser
 * applies as well as the slide. Each therefore goes on whatever the other does. A photo that is
 * moved on while it is still on its way out slides away at once, still growing. With both in
 * `transform`, the way out would hold the photo in its place until it ended, as the next photo
 * slid in over it.
 *
 * The movement is an animation of its own, which the browser's compositor runs. The corners and
 * the shadow are another. They need the photo painted again at each frame, which waits for the
 * page's own work. In one animation with them, the movement would wait too, and the photo would
 * stall whenever the page is busy. It is busy for about 80 milliseconds as it makes its first
 * sound, which is often the sound of the viewer opening.
 */
function fly(photo: HTMLElement, thumbnail: Rect, toThumbnail: boolean) {
  const style = getComputedStyle(photo);
  // A photo closed part way through sliding in, or through flying out to its place, leaves from
  // where it has reached. Its own place is where it would come to rest, at its own size. It is
  // scaled about its middle, so its middle is as far from its place as it has been moved.
  const slide = new DOMMatrixReadOnly(style.transform === "none" ? undefined : style.transform);
  const [left = 0, top = 0] =
    style.translate === "none" ? [] : style.translate.split(" ").map(Number.parseFloat);
  const grown = style.scale === "none" ? 1 : Number.parseFloat(style.scale);
  const moved = new DOMMatrixReadOnly().translate(left, top).scale(grown).multiply(slide);
  const box = photo.getBoundingClientRect();
  const [x, y] = centre(box);
  const [width, height] = [box.width / moved.a, box.height / moved.d];
  const own = { left: x - moved.m41 - width / 2, top: y - moved.m42 - height / 2, width, height };
  const [fromX, fromY] = centre(thumbnail);
  const [toX, toY] = centre(own);
  const scale = thumbnail.width / own.width;
  const atThumbnail = { translate: `${fromX - toX}px ${fromY - toY}px`, scale: `${scale}` };
  const movement = toThumbnail
    ? [
        // On its way back, its slide is undone as it goes, so it lands on the thumbnail wherever
        // the slide had taken it.
        { translate: style.translate, scale: style.scale, transform: style.transform },
        { ...atThumbnail, transform: "none" },
      ]
    : [atThumbnail, { translate: "none", scale: "none" }];
  const look = [
    // The corners are scaled with the photo, so they are set larger to land at the thumbnail's.
    { borderRadius: `${6 / scale}px`, boxShadow: "0 0 0 transparent" },
    { borderRadius: style.borderRadius, boxShadow: style.boxShadow },
  ];
  const timing: KeyframeAnimationOptions = {
    duration: toThumbnail ? 340 : 420,
    // It eases out to its place and back, without overshooting.
    easing: toThumbnail ? "cubic-bezier(0.4, 0, 0.2, 1)" : "cubic-bezier(0.22, 1, 0.36, 1)",
    // Back at the thumbnail, it stays there until the viewer has gone. Once it arrives at its own
    // place, it lets go.
    fill: toThumbnail ? "forwards" : "none",
  };
  photo.animate(toThumbnail ? look.reverse() : look, timing);
  return photo.animate(movement, timing);
}

/** The words Lightbox writes, which a LabelsProvider can change. */
export type LightboxLabels = {
  /** Names the gallery for screen readers, unless it is given a name. */
  photos: string;
  close: string;
  previous: string;
  next: string;
  /** Credits a photo's photographer, beneath its caption. */
  credit: (name: ReactNode) => ReactNode;
};

export const defaultLightboxLabels: LightboxLabels = {
  photos: "Photos",
  close: "Close",
  previous: "Previous photo",
  next: "Next photo",
  credit: (name) => <>Photo by {name}</>,
};

/**
 * Photos in justified rows, each row filling the width at the photos' own proportions, laid out by
 * CSS alone. Pressing a photo dips it a little. It then moves to the centre and grows, while the
 * others spread outwards and fade, and the page behind blurs under a light veil.
 *
 * The arrow keys, the buttons or a swipe move between photos, each sliding in from its side. The
 * gallery behind follows, so each photo's place stays in sight. A press anywhere outside the
 * photo, Escape or Close sends it back to its place as the blur clears and the others return. The
 * viewer is a Base UI Dialog, so focus stays inside it and returns to the photo it ends on.
 */
export function Lightbox({
  images,
  rowHeight = 180,
  gap = 8,
  label: ownLabel,
  className = "",
  style,
  ...props
}: LightboxProps) {
  const words = useLabels("lightbox", defaultLightboxLabels);
  const label = ownLabel ?? words.photos;
  // The photo showing. It is kept as asked for, and kept within the photos as it is read, because a
  // service can take one away while it shows, such as by a button in its caption.
  const [asked, setAsked] = useState<number | null>(null);
  const count = images.length;
  const index = asked === null || count === 0 ? null : Math.min(asked, count - 1);
  // It is then the one asked for, so a photo that comes later is not shown in its place.
  if (asked !== index) {
    setAsked(index);
  }
  const [direction, setDirection] = useState(0);
  // How the viewer goes, if it is going. The photo flies back to its thumbnail, and the viewer
  // closes as it lands. Where the photo cannot, the whole viewer fades.
  const [leaving, setLeaving] = useState<"flying" | "fading" | null>(null);
  const thumbnails = useRef<(HTMLButtonElement | null)[]>([]);
  const returnTo = useRef<HTMLElement | null>(null);
  const opening = useRef(false);
  const swipe = useRef<number | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  // How far a photo slides as the next takes its place. It is a whole screen's width, so each photo
  // is fully off the screen at the start and end of its slide, as in a carousel.
  const travel = () => window.innerWidth;
  const { reduced } = useMotionTiming();
  const sound = useOverlaySound();
  const play = useScopeSound();
  const current = index === null ? null : images[index];

  const thumbnailRect = (at: number) => {
    const rect = thumbnails.current[at]?.getBoundingClientRect();
    // A thumbnail scrolled out of sight has nowhere to fly to.
    if (!rect || rect.bottom < 0 || rect.top > window.innerHeight) {
      return null;
    }
    return rect;
  };
  // Where a photo sits in the gallery, leaving out its spread.
  const place = (at: number) => {
    const item = thumbnails.current[at]?.parentElement;
    return item
      ? {
          left: item.offsetLeft,
          top: item.offsetTop,
          width: item.offsetWidth,
          height: item.offsetHeight,
        }
      : null;
  };
  // The other photos spread outwards from the one showing, further the further away they are.
  // Every place is read before any photo moves, so the page is laid out once, not once per photo.
  const spread = (at: number) => {
    const places = thumbnails.current.map((_, other) => place(other));
    const chosen = places[at];
    if (!chosen) {
      return;
    }
    const [fromX, fromY] = centre(chosen);
    for (const [other, thumbnail] of thumbnails.current.entries()) {
      const item = thumbnail?.parentElement;
      const own = places[other];
      if (!item || !own || other === at) {
        continue;
      }
      const [x, y] = centre(own);
      const distance = Math.hypot(x - fromX, y - fromY) || 1;
      const push = Math.min(140, Math.max(48, distance * 0.35));
      item.style.setProperty("--x-govuk-ui-lightbox-dx", `${((x - fromX) / distance) * push}px`);
      item.style.setProperty("--x-govuk-ui-lightbox-dy", `${((y - fromY) / distance) * push}px`);
    }
  };
  const open = (at: number) => {
    const rect = thumbnailRect(at);
    spread(at);
    opening.current = !reduced && rect !== null;
    setLeaving(null);
    setDirection(0);
    setAsked(at);
  };
  const move = (step: number) => {
    // While closing, the photo is on its way back to its place, and another must not take it.
    if (index === null || count < 2 || leaving) {
      return;
    }
    const next = (index + step + count) % count;
    spread(next);
    setDirection(step);
    setAsked(next);
  };
  const close = () => {
    if (index === null || leaving) {
      return;
    }
    returnTo.current = thumbnails.current[index] ?? null;
    // The photo's place comes into sight at once, if it is not already, so it has somewhere to go.
    thumbnails.current[index]?.scrollIntoView({ block: "nearest", behavior: "instant" });
    const rect = thumbnailRect(index);
    // The photo showing is the one with this photo's address, among those still sliding away. It
    // is not always the last to arrive. A photo that comes back while it is sliding away, as
    // when the keys go back and forth or round the gallery, is the element it was.
    const photos = [...(frame.current?.children ?? [])].filter(
      (each) => each instanceof HTMLElement,
    );
    const photo = photos.find((each) => each.getAttribute("src") === images[index]?.src);
    if (reduced || !rect || !photo) {
      setAsked(null);
      return;
    }
    // A photo with more than half its slide still to go has not arrived, as when the keys are held
    // down. Sent back from there, it would cross the page at its full size once the veil had
    // cleared. The viewer fades away instead, with every photo in it.
    const { transform } = getComputedStyle(photo);
    const slid = transform === "none" ? 0 : new DOMMatrixReadOnly(transform).m41;
    if (Math.abs(slid) > window.innerWidth / 2) {
      setLeaving("fading");
      setAsked(null);
      return;
    }
    // The photo goes back to its place as the blur clears and the others return.
    setLeaving("flying");
    fly(photo, rect, true).finished.then(() => setAsked(null));
    // The photos still sliding away fade out with the veil. Left to finish their slides, they
    // would cross the page as it comes back into sight.
    for (const other of photos) {
      if (other !== photo) {
        other.animate({ opacity: 0 }, { duration: duration.fast * 1000, fill: "forwards" });
      }
    }
  };

  // Behind the veil, the gallery follows the photos as they change, so each one's place is in sight
  // for it to go back to. It follows at once. A gallery still scrolling as the viewer closed
  // would carry the place on after the photo had set off for it, and the photo would land beside
  // its thumbnail. The other photos are faded out meanwhile, so the scrolling would not be seen.
  useEffect(() => {
    if (index === null || direction === 0) {
      return;
    }
    thumbnails.current[index]?.scrollIntoView({ block: "nearest", behavior: "instant" });
  }, [index, direction]);

  // Focus moves to Close as it appears, where Base UI's focus would go, but at once. Base UI waits
  // for the next frame, and an arrow key pressed before then would go to the thumbnail, not the
  // viewer. Close appears once each time the viewer opens, so this never takes focus back from
  // another button.
  const focusClose = useCallback((button: HTMLButtonElement | null) => {
    button?.focus({ preventScroll: true });
  }, []);

  // The photos either side load ahead, so moving between them never waits.
  useEffect(() => {
    if (index === null) {
      return;
    }
    for (const step of [1, -1]) {
      const near = images[(index + step + count) % count];
      if (near) {
        new Image().src = near.src;
      }
    }
  }, [index, images, count]);

  return (
    <>
      <ul
        {...props}
        className={`x-govuk-ui-lightbox ${className}`.trim()}
        aria-label={label}
        style={{ ...style, gap } as CSSProperties}
        data-viewing={(index !== null && !leaving) || undefined}
      >
        {images.map((image, at) => (
          <li
            key={image.src}
            className="x-govuk-ui-lightbox-item"
            style={
              {
                "--x-govuk-ui-lightbox-ratio": image.width / image.height,
                "--x-govuk-ui-lightbox-row": `${rowHeight}px`,
              } as CSSProperties
            }
          >
            <button
              type="button"
              ref={(element) => {
                thumbnails.current[at] = element;
              }}
              className="x-govuk-ui-lightbox-thumbnail"
              aria-haspopup="dialog"
              // The photo in the viewer takes its place while it is open.
              data-away={at === index || undefined}
              onClick={() => open(at)}
            >
              <img src={image.src} alt={image.alt} width={image.width} height={image.height} />
              {image.credit && <MediaCredit>{image.credit}</MediaCredit>}
            </button>
          </li>
        ))}
      </ul>
      <Primitive.Root
        open={index !== null}
        onOpenChange={(next, details) => {
          if (next) {
            return;
          }
          sound(false, details.reason);
          close();
        }}
      >
        <Primitive.Portal>
          <Primitive.Backdrop
            className="x-govuk-ui-lightbox-backdrop"
            data-closing={leaving === "flying" || undefined}
          />
          <Primitive.Popup
            className="x-govuk-ui-lightbox-viewer"
            data-closing={leaving === "flying" || undefined}
            data-fading={leaving === "fading" || undefined}
            finalFocus={returnTo}
            aria-label={label}
            onKeyDown={(event) => {
              if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") {
                return;
              }
              // The viewer ignores a key that something in a caption has used, and a key held with
              // a modifier for the browser's own shortcuts.
              if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) {
                return;
              }
              event.preventDefault();
              play("tick");
              move(event.key === "ArrowRight" ? 1 : -1);
            }}
            onPointerDown={(event) => {
              swipe.current = event.clientX;
            }}
            onClick={(event) => {
              // A press anywhere but the photo, its caption and the buttons closes the viewer.
              const target = event.target as Element;
              if (
                !target.closest(".x-govuk-ui-lightbox-photo, .x-govuk-ui-lightbox-caption, button")
              ) {
                close();
              }
            }}
            onPointerUp={(event) => {
              const start = swipe.current;
              swipe.current = null;
              if (start === null || event.pointerType === "mouse") {
                return;
              }
              const distance = event.clientX - start;
              if (Math.abs(distance) > 50) {
                move(distance < 0 ? 1 : -1);
              }
            }}
          >
            <Primitive.Title className="x-govuk-ui-visually-hidden">{label}</Primitive.Title>
            <div className="x-govuk-ui-lightbox-bar">
              <p className="x-govuk-ui-lightbox-count" aria-live="polite">
                {index === null ? "" : `${index + 1} of ${count}`}
              </p>
              <Primitive.Close
                ref={focusClose}
                className="x-govuk-ui-lightbox-button"
                aria-label={words.close}
                data-sound="close"
              >
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                  <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" />
                </svg>
              </Primitive.Close>
            </div>
            <div className="x-govuk-ui-lightbox-stage">
              {count > 1 && (
                <button
                  type="button"
                  className="x-govuk-ui-lightbox-button"
                  aria-label={words.previous}
                  onClick={() => move(-1)}
                >
                  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                    <path d="m15 5-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2" />
                  </svg>
                </button>
              )}
              <figure className="x-govuk-ui-lightbox-figure">
                {/* Photos move as in a carousel. The photo showing slides away to one side as the
                    next slides in from the other. Both share one place. */}
                <div ref={frame} className="x-govuk-ui-lightbox-frame">
                  <AnimatePresence initial={false} custom={direction}>
                    {current && (
                      <motion.img
                        key={`photo-${index}`}
                        ref={(photo: HTMLImageElement | null) => {
                          if (!photo || !opening.current || index === null) {
                            return;
                          }
                          opening.current = false;
                          const rect = thumbnailRect(index);
                          if (rect) {
                            fly(photo, rect, false);
                          }
                        }}
                        className="x-govuk-ui-lightbox-photo"
                        custom={direction}
                        variants={{
                          enter: (step: number) => ({ x: step * travel() }),
                          centre: { x: 0 },
                          leave: (step: number) => ({ x: -step * travel() }),
                        }}
                        initial="enter"
                        animate="centre"
                        exit="leave"
                        transition={
                          reduced ? { duration: 0 } : { duration: 0.42, ease: [0.22, 1, 0.36, 1] }
                        }
                        src={current.src}
                        alt={current.alt}
                        width={current.width}
                        height={current.height}
                        draggable={false}
                      />
                    )}
                  </AnimatePresence>
                </div>
                {(current?.caption || current?.credit) && (
                  <figcaption key={`caption-${index}`} className="x-govuk-ui-lightbox-caption">
                    {current.caption}
                    {current.credit && (
                      <span className="x-govuk-ui-lightbox-credit">
                        {words.credit(current.credit)}
                      </span>
                    )}
                  </figcaption>
                )}
              </figure>
              {count > 1 && (
                <button
                  type="button"
                  className="x-govuk-ui-lightbox-button"
                  aria-label={words.next}
                  onClick={() => move(1)}
                >
                  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                    <path d="m9 5 7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2" />
                  </svg>
                </button>
              )}
            </div>
          </Primitive.Popup>
        </Primitive.Portal>
      </Primitive.Root>
    </>
  );
}
