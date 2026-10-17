/** Fade for Center on me, Show list, and Filters while a plant card is up. */
export const BROWSE_FADE_MS = 150;

export function browseFadeDuration(reduceMotion: boolean): number {
  return reduceMotion ? 0 : BROWSE_FADE_MS;
}

/**
 * When those controls hide, focus moves to the card's Close button.
 * It stays on screen whether the card is open or collapsed, and it is the
 * control that brings the browse buttons back.
 */
export const FOCUS_WHEN_CONTROLS_HIDE = "Close preview";

/**
 * When Close restores the browse controls, focus moves to Center on me.
 * That is the first control that returns, so focus does not land on nothing.
 */
export const FOCUS_WHEN_CONTROLS_RETURN = "Center on me";
