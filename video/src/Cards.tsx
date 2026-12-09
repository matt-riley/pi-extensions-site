import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { halftone, theme } from "./theme";

const coverArt = new URL("../../scripts/site/art/cover.webp", import.meta.url).href;

/** Paper title card: a spot-ink rule draws in, then the title and line rise into place. */
export function TitleCard({
  kicker,
  title,
  line,
  mono = false,
  note,
}: {
  kicker: string;
  title: string;
  line: string;
  mono?: boolean;
  /** A small line at the foot of the card. */
  note?: string;
}) {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const rise = spring({ frame, fps, config: { damping: 200 } });
  const rule = interpolate(frame, [0, 18], [0, 160], { extrapolateRight: "clamp" });
  const out = interpolate(frame, [durationInFrames - 10, durationInFrames], [1, 0], {
    extrapolateLeft: "clamp",
  });
  return (
    <AbsoluteFill
      style={{
        background: theme.paper,
        justifyContent: "center",
        padding: "0 180px",
        border: `48px solid ${theme.paper}`,
        boxShadow: `inset 0 0 0 2px ${theme.ink}`,
        overflow: "hidden",
        fontFamily: theme.sans,
        opacity: out,
      }}
    >
      {note ? (
        <div style={{ position: "absolute", right: 3, top: 3, bottom: 3, width: 440 }}>
          <div style={{
            position: "absolute",
            inset: 0,
            background: halftone(theme.teal),
            maskImage: "linear-gradient(to left, black, transparent 90%)",
          }} />
          <div style={{
            position: "absolute",
            top: 209,
            right: 53,
            width: 330,
            height: 525,
            background: theme.orange,
            mixBlendMode: "multiply",
            transform: "rotate(-6deg) translate(-3px, 2px)",
            clipPath: "polygon(3% 3%, 97% 0, 100% 92%, 89% 93%, 82% 98%, 61% 96%, 39% 100%, 20% 97%, 0 99%)",
          }} />
          <div style={{
            position: "absolute",
            top: 220,
            right: 41,
            width: 345,
            height: 500,
            background: `url("${coverArt}") center / cover`,
            mixBlendMode: "multiply",
            clipPath: "polygon(2% 2%, 98% 0, 100% 95%, 89% 94%, 77% 98%, 65% 96%, 45% 100%, 30% 97%, 16% 99%, 0 96%)",
            transform: "rotate(-3deg)",
          }} />
          <div style={{
            position: "absolute",
            top: 197,
            right: 164,
            width: 128,
            height: 40,
            background: theme.paperSoft,
            boxShadow: `3px 3px 0 ${theme.ink}`,
            transform: "rotate(9deg)",
          }} />
        </div>
      ) : null}
      <div
        style={{
          alignSelf: "flex-start",
          padding: "8px 18px",
          border: `2px solid ${theme.ink}`,
          background: theme.cream,
          boxShadow: `5px 5px 0 ${theme.teal}`,
          font: `600 30px ${theme.mono}`,
          color: theme.tealDeep,
          letterSpacing: 1,
          opacity: rise,
        }}
      >
        {kicker}
      </div>
      <div style={{ height: 8, width: rule, background: theme.orange, margin: "34px 0 28px" }} />
      <div
        style={{
          fontFamily: mono ? theme.mono : theme.display,
          fontSize: mono ? 59 : 104,
          fontWeight: 800,
          fontVariationSettings: theme.displaySettings,
          lineHeight: 1.05,
          whiteSpace: mono ? "nowrap" : "normal",
          maxWidth: note ? 1050 : 1410,
          color: theme.ink,
          letterSpacing: mono ? -1 : -3,
          transform: `translateY(${(1 - rise) * 40}px)`,
          opacity: rise,
        }}
      >
        {title}
      </div>
      <div
        style={{
          fontSize: 44,
          color: theme.muted,
          marginTop: 24,
          maxWidth: note ? 1050 : 1300,
          lineHeight: 1.3,
          transform: `translateY(${(1 - rise) * 60}px)`,
          opacity: rise,
        }}
      >
        {line}
      </div>
      {note ? (
        <div
          style={{
            position: "absolute",
            left: 180,
            bottom: 62,
            fontSize: 22,
            fontFamily: theme.mono,
            maxWidth: "65ch",
            color: theme.muted,
            opacity: rise,
          }}
        >
          {note}
        </div>
      ) : null}
    </AbsoluteFill>
  );
}
