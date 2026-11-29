/**
 * UI state shared across screens.
 * - adding: the add-item sheet opens from the sidebar, top bar, "N" and empty states.
 * - intro: charts grow in on the first screen of a session only; after that pages paint at rest.
 */
export const ui = $state({ adding: false, intro: true });
