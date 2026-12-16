/*
 * How far and how fast users drag a toast or a notification banner away to dismiss it, so the two
 * feel the same under the hand. Base UI dismisses a toast dragged further than 40 pixels, a number
 * of its own that `SWIPE_DISTANCE` repeats. The library adds the flick. A banner is not a Base UI
 * part, so it drags by its own code, with the same numbers.
 */

/** @internal Pixels. A drag let go further than this dismisses. */
export const SWIPE_DISTANCE = 40;

/** @internal Pixels. A shorter drag is a press that wobbled, however fast. */
export const FLICK_DISTANCE = 8;

/** @internal Pixels per millisecond. Faster than this, a short drag counts as a flick. */
export const FLICK_SPEED = 0.3;
