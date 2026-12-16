/**
 * Keyboard behaviour for a tab list (WAI-ARIA tabs pattern, automatic activation): Left/Up and
 * Right/Down move to the previous/next tab and wrap; Home/End go to the first/last. Any other key
 * returns null (not handled). Pure, so it's unit-tested.
 */
export function nextTab(key: string, current: number, count: number): number | null {
  if (count <= 0) return null;
  switch (key) {
    case "ArrowRight":
    case "ArrowDown":
      return (current + 1) % count;
    case "ArrowLeft":
    case "ArrowUp":
      return (current - 1 + count) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}
