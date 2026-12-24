import { contrastRatio, readableTextOn } from "./readable-text.ts";

export type AccentTheme = "light" | "dark";

/** The delivered roles of app/design-system.css. The QA of #1351 refuses any difference. */
export const DTSC_ACCENT: Record<AccentTheme, string> = { light: "#0057b8", dark: "#6fb1ff" };
export const ACCENT_SURFACES: Record<AccentTheme, { page: string; surface: string; soft: string; selected: string; ink: string; muted: string; border: string }> = {
  light: { page: "#f9f9f7", surface: "#ffffff", soft: "#efefec", selected: "#e3e3e0", ink: "#0e1116", muted: "#5c6169", border: "#e6e6e2" },
  dark: { page: "#0d0f12", surface: "#171a1e", soft: "#20242a", selected: "#2c3138", ink: "#f2f3f5", muted: "#a4aab3", border: "#262b31" },
};
/** WCAG 1.4.11: a mark has to stand out from what surrounds it. */
export const ACCENT_CONTRAST = 3;

/** `#rrggbb` in lower case from `#rgb`, `#rrggbb` or the same without `#`. Anything else is not a colour. */
export function normalizeAccent(value: unknown) {
  if (typeof value !== "string") return null;
  const digits = value.trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i)?.[1].toLowerCase();
  if (!digits) return null;
  return `#${digits.length === 3 ? [...digits].map((digit) => digit + digit).join("") : digits}`;
}

/**
 * The colour chosen by a company, or null for the DTSC accent. Until #1351 the form saved the DTSC accent with any
 * other setting: that value was never a choice.
 */
export function chosenAccent(value: unknown) {
  const accent = normalizeAccent(value);
  return accent === DTSC_ACCENT.light ? null : accent;
}

export function companyAccent(branding: unknown) {
  if (!branding || typeof branding !== "object" || Array.isArray(branding)) return null;
  return chosenAccent((branding as Record<string, unknown>).primaryColor);
}

const isVisible = (accent: string, theme: AccentTheme) => {
  const { page, surface, soft, selected } = ACCENT_SURFACES[theme];
  return [page, surface, soft, selected].every((back) => contrastRatio(accent, back) >= ACCENT_CONTRAST);
};

/** Mixes with black or white in linear light, which keeps the hue. */
function shade(hex: string, theme: AccentTheme, amount: number) {
  const target = theme === "light" ? 0 : 1;
  return `#${[1, 3, 5].map((index) => {
    const channel = Number.parseInt(hex.slice(index, index + 2), 16) / 255;
    const linear = channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    const mixed = linear + (target - linear) * amount;
    const encoded = mixed <= 0.0031308 ? mixed * 12.92 : 1.055 * mixed ** (1 / 2.4) - 0.055;
    return Math.round(encoded * 255).toString(16).padStart(2, "0");
  }).join("")}`;
}

/** The company colour as each theme shows it: untouched when it is visible, otherwise the closest visible shade. */
export function accentFor(hex: string, theme: AccentTheme) {
  let accent = hex;
  if (!isVisible(hex, theme)) {
    let hidden = 0;
    let visible = 1;
    for (let step = 0; step < 12; step += 1) {
      const middle = (hidden + visible) / 2;
      if (isVisible(shade(hex, theme, middle), theme)) visible = middle;
      else hidden = middle;
    }
    accent = shade(hex, theme, visible);
  }
  return { accent, text: readableTextOn(accent), adjusted: accent !== hex };
}

/** Two rules on the document root, so that dialogs receive the colour too. Only computed `#rrggbb` values enter. */
export function companyAccentCss(hex: string) {
  const rule = (selector: string, theme: AccentTheme) => {
    const { accent, text } = accentFor(hex, theme);
    return `${selector}{--dtsc-accent:${accent};--dtsc-accent-text:${text}}`;
  };
  return rule(":root", "light") + rule(":root.dark", "dark");
}
