/** Must match .toolbar-btn width + gap and .toolbar-divider width + margins in global.css. */
export const TOOLBAR_BUTTON_WIDTH = 52;
export const TOOLBAR_DIVIDER_WIDTH = 11;

export interface ToolbarSlot {
  key: string;
  /** Lower stays visible longer. */
  priority: number;
  groupStart: boolean;
}

/**
 * Which buttons fit in `available` px. Drops the lowest-priority buttons first and
 * reserves room for a More button (and its divider) whenever anything overflows.
 */
export function toolbarFit(slots: ToolbarSlot[], available: number): Set<string> {
  const widthOf = (keys: Set<string>, withMore: boolean) => {
    let width = 0;
    let shown = false;
    for (const slot of slots) {
      if (!keys.has(slot.key)) continue;
      if (slot.groupStart && shown) width += TOOLBAR_DIVIDER_WIDTH;
      width += TOOLBAR_BUTTON_WIDTH;
      shown = true;
    }
    if (withMore) width += TOOLBAR_DIVIDER_WIDTH + TOOLBAR_BUTTON_WIDTH;
    return width;
  };

  const visible = new Set(slots.map((slot) => slot.key));
  if (widthOf(visible, false) <= available) return visible;

  const byPriority = [...slots].sort((a, b) => b.priority - a.priority);
  for (const slot of byPriority) {
    visible.delete(slot.key);
    if (widthOf(visible, true) <= available) break;
  }
  return visible;
}
