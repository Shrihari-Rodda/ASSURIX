export type BjorkTone = "light" | "dark";

export const BJORK_PALETTE: Record<BjorkTone, { accent: string; text: string; bg: string }> = {
  dark: {
    accent: "#ec5c13",
    text: "#ededed",
    bg: "#121212",
  },
  light: {
    accent: "#dc4a0c",
    text: "#0f172a",
    bg: "#ffffff",
  },
};
