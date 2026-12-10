/**
 * CAP-1 (Showcase 1, screen 9): the + button. A tap opens a Thought. Hold it,
 * slide up through the menu and let go to choose. Voice note, Photo and Scan a
 * page join this list once their services are chosen (CAP-2 to CAP-4).
 */
export type Capture = 'thought' | 'quote';

export const CAPTURES: { id: Capture; label: string; placeholder: string }[] = [
  { id: 'quote', label: 'Link or quote', placeholder: 'Paste a link or a quote, and where it’s from…' },
  { id: 'thought', label: 'Thought', placeholder: 'A quick thought…' },
];

/** How long a press must last before it becomes a hold and the menu opens. */
export const MENU_HOLD_MS = 350;

/** Which item the finger is over: items stack upwards from the button, `itemHeight` apart. */
export function itemAt(distanceAbove: number, itemHeight: number, count: number): number | null {
  if (distanceAbove < itemHeight * 0.4) return null;
  const i = Math.floor((distanceAbove - itemHeight * 0.4) / itemHeight);
  return i < count ? i : null;
}
