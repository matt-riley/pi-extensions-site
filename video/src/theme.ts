// The print palette is shared with the site. Keep the recording's dark terminal legible.
export const theme = {
  paper: "var(--paper-base)",
  paperSoft: "var(--paper-warm)",
  cream: "var(--paper-cream)",
  ink: "var(--ink-black)",
  muted: "var(--ink-muted)",
  teal: "var(--ink-teal)",
  tealDeep: "var(--ink-teal-deep)",
  orange: "var(--ink-orange)",
  orangeDeep: "var(--ink-orange-deep)",
  violet: "var(--ink-violet)",
  violetDeep: "var(--ink-violet-deep)",
  term: "var(--ink-black)",
  displaySettings: '"SOFT" 60, "WONK" 1',
  display: '"Fraunces Variable", Georgia, serif',
  sans: '"Space Grotesk Variable", system-ui, sans-serif',
  mono: '"IBM Plex Mono", Menlo, monospace',
};

export const halftone = (ink: string) =>
  `radial-gradient(circle, ${ink} 1.4px, transparent 1.5px) 0 0 / 11px 11px`;

export const FPS = 30;
