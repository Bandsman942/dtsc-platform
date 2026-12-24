const BLACK = "#000000";
const WHITE = "#ffffff";

function luminance(hex: string) {
  const [red, green, blue] = [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16) / 255)
    .map((channel) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** WCAG contrast between two `#rrggbb` colours. */
export function contrastRatio(first: string, second: string) {
  const [low, high] = [luminance(first) + 0.05, luminance(second) + 0.05].sort((one, two) => one - two);
  return high / low;
}

/** White or black, whichever reads best on a `#rrggbb` fill: one of the two always reaches 4.5. */
export function readableTextOn(hex: string) {
  return contrastRatio(WHITE, hex) >= contrastRatio(BLACK, hex) ? WHITE : BLACK;
}
