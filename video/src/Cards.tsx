import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { halftone, theme } from "./theme";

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
      <div style={{
        position: "absolute",
        right: 3,
        top: 3,
        width: 420,
        height: 245,
        background: halftone(theme.teal),
        maskImage: "linear-gradient(225deg, black, transparent 76%)",
      }} />
      <div style={{
        position: "absolute",
        right: 0,
        bottom: 0,
        width: 315,
        height: 170,
        background: halftone(theme.violet),
        maskImage: "linear-gradient(315deg, black, transparent 76%)",
      }} />
      <div
        style={{
          alignSelf: "flex-start",
          padding: "8px 18px",
          border: `2px solid ${theme.ink}`,
          background: theme.cream,
          boxShadow: `6px 6px 0 ${theme.teal}`,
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
          fontVariationSettings: '"SOFT" 60, "WONK" 1',
          lineHeight: 1.05,
          whiteSpace: mono ? "nowrap" : "normal",
          maxWidth: 1410,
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
          maxWidth: 1300,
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
            fontSize: 26,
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
