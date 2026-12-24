"use client";

import {
  type ComponentPropsWithRef,
  type CSSProperties,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Mosaic } from "./image-mosaic";
import { useLabels } from "./labels";
import { useMotionTiming } from "./motion";
import { useLatest } from "./refs";
import { TextShimmer } from "./text-shimmer";

export type ImageGenerationProps = ComponentPropsWithRef<"figure"> & {
  /**
   * The finished image. Leave it out while the image is being made, and give it once it arrives. It
   * then forms out of the mosaic. Taking it away again, to make another, breaks the image back into
   * the mosaic.
   */
  src?: string;
  /**
   * A rough early version of the image, for services that send one while they work, such as
   * OpenAI's partial images. The mosaic takes its colours from it. Most services send only the
   * finished image.
   */
  preview?: string;
  /** Describes the finished image. */
  alt: string;
  /** The image's size, or any size with its proportions. */
  width: number;
  height: number;
  /**
   * How far along the work is, from 0 to 1, for services that report it. A bar and the share done
   * show with the label. Leave it out when the service reports only that it is done.
   */
  progress?: number;
  /** What is being made, such as "Making the poster". */
  label?: ReactNode;
};

/**
 * What the frame shows. An image is in the frame, beneath any cells, in every phase but `making`,
 * and `src` is the image. A `failed` image did not load.
 */
type Phase =
  | { name: "making"; src?: undefined }
  | { name: "forming"; src: string; image: HTMLImageElement }
  | { name: "made" | "breaking" | "failed"; src: string };

/**
 * Loads an image once, and keeps it for the mosaic to read. An image that fails is loaded again
 * when it is next asked for.
 */
function load(src: string, cache: Map<string, Promise<HTMLImageElement>>) {
  let image = cache.get(src);
  if (!image) {
    image = new Promise((resolve, reject) => {
      const picture = new Image();
      picture.decoding = "async";
      picture.onload = () =>
        picture.decode().then(
          () => resolve(picture),
          () => resolve(picture),
        );
      picture.onerror = reject;
      picture.src = src;
    });
    cache.set(src, image);
    image.catch(() => cache.delete(src));
  }
  return image;
}

/** The words Image generation writes, which a LabelsProvider can change. */
export type ImageGenerationLabels = {
  /** What is being made, while it is made. */
  creating: string;
};

export const defaultImageGenerationLabels: ImageGenerationLabels = {
  creating: "Creating image",
};

/**
 * An image being made by an agent. Most services report only when the image is done. Until then, a
 * mosaic of small cells fills the frame, with ridges of brand tint flowing through it and cells
 * popping now and then. If the service sends a rough preview, the mosaic takes its colours.
 *
 * When the image arrives, it forms out of the cells in a sweep from the top left, with the success
 * sound. Making another breaks it back into cells, which keep its colours while the next is made.
 * A band at the foot shows the label in Text shimmer. If the service reports progress, the band
 * also shows a bar and the share done. Screen readers hear a progress bar while the work goes on,
 * and the image's description once it is made. An image that cannot load ends the work without the
 * sound, and shows its description, as the browser shows it.
 */
export function ImageGeneration({
  src,
  preview,
  alt,
  width,
  height,
  progress,
  label: ownLabel,
  className = "",
  style,
  ...props
}: ImageGenerationProps) {
  const words = useLabels("imageGeneration", defaultImageGenerationLabels);
  const label = ownLabel ?? words.creating;
  const canvas = useRef<HTMLCanvasElement>(null);
  const tones = useRef<HTMLSpanElement>(null);
  const mosaic = useRef<Mosaic | null>(null);
  const images = useRef(new Map<string, Promise<HTMLImageElement>>());
  const { reduced } = useMotionTiming();
  // An image given from the start is shown as it is, such as one made earlier in a conversation.
  const [phase, setPhase] = useState<Phase>(src ? { name: "made", src } : { name: "making" });
  const share = progress === undefined ? null : Math.max(0, Math.min(1, progress));

  // An image arriving forms out of the cells, once it has loaded. Taking the image away breaks it
  // into cells, which keep its colours while the next is made.
  useEffect(() => {
    if (!src) {
      if (phase.src !== undefined && phase.name !== "breaking") {
        setPhase({ name: "breaking", src: phase.src });
      }
      return;
    }
    if (phase.src === src && phase.name !== "breaking") {
      return;
    }
    let live = true;
    load(src, images.current).then(
      (image) => live && setPhase({ name: "forming", src, image }),
      () => live && setPhase({ name: "failed", src }),
    );
    return () => {
      live = false;
    };
  }, [src, phase]);

  // The mosaic lasts as long as the frame, and starts again if motion preferences change.
  const current = useLatest(phase);
  useLayoutEffect(() => {
    if (!canvas.current || !tones.current) {
      return;
    }
    const resting = current.current.name === "made" || current.current.name === "failed";
    const drawing = new Mosaic(canvas.current, tones.current, reduced, resting);
    mosaic.current = drawing;
    return () => {
      drawing.destroy();
      mosaic.current = null;
    };
  }, [reduced]);

  // The mosaic draws each phase as it comes, before the browser paints it, so an image never shows
  // through the cells it forms out of. The mosaic says when a sweep has ended. A phase that another
  // has taken over from goes no further.
  // biome-ignore lint/correctness/useExhaustiveDependencies: A mosaic that starts again draws the phase from its start.
  useLayoutEffect(() => {
    let live = true;
    const go = (next: Phase) => () => live && setPhase(next);
    switch (phase.name) {
      case "making":
        mosaic.current?.start();
        break;
      case "forming":
        mosaic.current?.form(phase.image, go({ name: "made", src: phase.src }));
        break;
      case "breaking": {
        const broken = go({ name: "making" });
        load(phase.src, images.current).then(
          (image) => live && mosaic.current?.break(image, broken),
          broken,
        );
        break;
      }
      default:
        mosaic.current?.rest();
    }
    return () => {
      live = false;
    };
  }, [phase, reduced]);

  // A rough preview colours the mosaic while the image is made.
  const making = phase.name === "making";
  useEffect(() => {
    if (!preview || !making) {
      return;
    }
    let live = true;
    load(preview, images.current).then(
      (image) => {
        if (live) {
          mosaic.current?.tintWith(image);
        }
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, [preview, making]);

  const made = phase.name === "made";
  const busy = !made && phase.name !== "failed";
  return (
    <figure
      {...props}
      className={`x-govuk-ui-image-generation ${className}`.trim()}
      style={{ ...style, aspectRatio: `${width} / ${height}` } as CSSProperties}
      data-phase={phase.name}
      // SoundScope plays the success sound as an image forms whole.
      data-success={made || undefined}
      aria-busy={busy}
    >
      {phase.src && <img className="x-govuk-ui-image-generation-image" src={phase.src} alt={alt} />}
      {/* A canvas with nothing inside it says nothing to screen readers. */}
      <canvas ref={canvas} className="x-govuk-ui-image-generation-canvas" />
      {/* The mosaic's colours, set by the theme in CSS. */}
      <span ref={tones} className="x-govuk-ui-image-generation-tones" aria-hidden="true">
        <span />
        <span />
        <span />
        <span />
        <span />
      </span>
      {busy && (
        <figcaption className="x-govuk-ui-image-generation-status">
          <span
            role="progressbar"
            aria-valuemin={share === null ? undefined : 0}
            aria-valuemax={share === null ? undefined : 100}
            aria-valuenow={share === null ? undefined : Math.round(share * 100)}
            aria-label={typeof label === "string" ? label : words.creating}
            className="x-govuk-ui-image-generation-meter"
            data-indeterminate={share === null || undefined}
          >
            {share !== null && <span style={{ width: `${share * 100}%` }} />}
          </span>
          <TextShimmer>{label}</TextShimmer>
          {share !== null && (
            <span className="x-govuk-ui-image-generation-share">{Math.round(share * 100)}%</span>
          )}
        </figcaption>
      )}
    </figure>
  );
}
