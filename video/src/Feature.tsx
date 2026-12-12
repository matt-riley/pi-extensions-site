import { AbsoluteFill, Img, interpolate, useCurrentFrame } from "remotion";
import "@fontsource/anton/latin-400.css";
import "@fontsource-variable/fraunces/full-italic.css";
import { theme as ink } from "./theme";
import { Terminal } from "./Terminal";
import { sec, VO_LEAD, type Shot } from "./timeline";
import { GUARDS } from "./guards";

const print = new URL("../../scripts/site/art/cover.webp", import.meta.url).href;
const xerox = new URL("../../scripts/site/art/xerox.webp", import.meta.url).href;
const paperEdge =
  "polygon(0 3%,14% 0,24% 2%,32% 0,40% 2%,53% 1%,62% 3%,76% 0,83% 2%,100% 0,99% 38%,100% 75%,99% 98%,86% 100%,74% 97%,66% 99%,56% 97%,41% 100%,32% 97%,21% 99%,14% 96%,0 100%,1% 74%,0 55%,1% 23%)";
const steps = [
  ["/plan", "Agree on the behaviour"],
  ["/workflow", "Build and test the flag"],
  ["/review", "Try the real command"],
  ["/ship", "Verify, commit and push"],
  ["/retro", "Keep the lesson"],
];
// Word onsets in public/vo/loop.mp3, followed by the pause before “And underneath”.
const workflowCues = [2.038, 2.820, 3.795, 4.632, 5.304, 6.082].map((t) => sec(VO_LEAD + t));
const plate = (frame: number, start: number) =>
  interpolate(Math.floor(frame / 2) * 2, [start, start + 8], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

export function Cover({ closing = false }: { closing?: boolean }) {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: "black", color: ink.paper, fontFamily: ink.mono }}>
      <Img src={xerox} style={{ position: "absolute", right: 0, top: 52, width: 1420 }} />
      <div style={{ position: "absolute", left: 82, top: 52, fontSize: 37 }}>π　pi-extensions　 /　01</div>
      <div style={{ position: "absolute", left: 90, top: 220, transform: "rotate(-6deg)" }}>
        {(closing ? ["HELLO,", "ADA!"] : ["SHIP A", "FEATURE"]).map((text, i) => {
          const p = plate(f, i * 6);
          return (
            <div
              key={text}
              style={{
                font: "400 232px/1.1 Anton",
                width: "fit-content",
                padding: "8px 40px 26px",
                color: ink.ink,
                background: i ? ink.orange : ink.paper,
                clipPath: paperEdge,
                transform: `translateX(${(p - 1) * 130}px) rotate(${i ? 3 : 0}deg)`,
                opacity: p,
              }}
            >
              {text}
            </div>
          );
        })}
      </div>
      <div
        style={{
          position: "absolute",
          left: 80,
          bottom: 65,
          background: ink.paper,
          color: ink.ink,
          padding: "12px 26px",
          fontSize: 40,
          fontWeight: 600,
          clipPath: paperEdge,
          opacity: plate(f, 14),
        }}
      >
        {closing ? "pi-extensions.mattriley.tools" : "node cli.js --shout Ada"}
      </div>
    </AbsoluteFill>
  );
}

export function Contents({ guards = false }: { guards?: boolean }) {
  const f = useCurrentFrame();
  const rows = guards ? GUARDS.map((g) => [g.name, g.line]) : steps;
  return (
    <AbsoluteFill style={{ background: ink.paper, color: ink.ink, padding: "55px 84px" }}>
      <div style={{ font: `600 33px ${ink.mono}`, borderBottom: "3px solid", paddingBottom: 18 }}>
        pi-extensions　 /　{guards ? "Behind the scenes" : "Recorded in Pi with scripted replies"}
      </div>
      <Img
        src={print}
        style={{
          position: "absolute",
          bottom: 0,
          left: 0,
          width: 910,
          mixBlendMode: "multiply",
          filter: "brightness(1.23) contrast(1.18)",
        }}
      />
      <div
        style={{
          font: `900 134px/.95 ${ink.display}`,
          letterSpacing: -7,
          position: "absolute",
          left: 72,
          top: 151,
          transform: "rotate(-2deg)",
        }}
      >
        {guards ? (
          <>
            Six quiet
            <br />
            guards
          </>
        ) : (
          <>
            From /plan
            <br />
            to /retro
          </>
        )}
      </div>
      <div style={{ position: "absolute", top: 160, right: 85, width: 835 }}>
        {rows.map(([name, detail], i) => {
          const p = plate(f, guards ? 6 + i * 9 : 6 + i * 6);
          const active = guards
            ? Math.floor((f - 24) / 60) === i
            : f >= workflowCues[i] && f < workflowCues[i + 1];
          return (
            <div
              key={name}
              style={{
                borderTop: "2px solid",
                height: guards ? 138 : 160,
                paddingTop: 10,
                opacity: p,
                transform: `translateX(${(1 - p) * 40}px)`,
              }}
            >
              <div style={{ font: `600 48px/1.3 ${ink.mono}` }}>
                <span
                  style={{
                    background: active ? ink.orange : ink.ink,
                    color: active ? ink.ink : ink.paper,
                    padding: "0 14px",
                    fontSize: 36,
                  }}
                >
                  0{i + 1}
                </span>{" "}
                {name}
              </div>
              <div style={{ font: `500 ${guards ? 31 : 38}px/1.24 ${ink.sans}`, marginTop: 6 }}>{detail}</div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
}

export function FeatureClip({ shot }: { shot: Shot }) {
  const f = useCurrentFrame();
  const index = steps.findIndex(([cmd]) => cmd === "/" + shot.vo);
  const selected = index < 0 ? 1 : index;
  const label =
    shot.vo === "retro"
      ? "Demo notes stand in for Lore"
      : shot.vo === "ship"
        ? "Local Git remote · no hosted CI"
        : shot.vo === "build"
          ? "Retry with /until"
          : shot.vo === "done-gate"
            ? "Check the example"
            : "greet　/　--shout";
  return (
    <AbsoluteFill style={{ background: ink.ink, color: ink.paper }}>
      <div
        style={{
          position: "absolute",
          top: 16,
          left: 46,
          right: 46,
          display: "flex",
          alignItems: "center",
          gap: 36,
          font: `600 33px ${ink.mono}`,
        }}
      >
        {steps.map(([cmd], i) => (
          <div
            key={cmd}
            style={{
              color: selected === i ? ink.ink : ink.paper,
              background: selected === i ? ink.orange : "transparent",
              padding: "8px 16px",
              clipPath: paperEdge,
              transform: selected === i ? `rotate(${-2 * plate(f, 0)}deg)` : "",
            }}
          >
            {cmd}
          </div>
        ))}
        <span style={{ marginLeft: "auto", fontSize: 27 }}>{label}</span>
      </div>
      <AbsoluteFill
        style={{
          top: 90,
          height: 1080,
          transform: "scale(.91)",
          transformOrigin: "top center",
          overflow: "hidden",
        }}
      >
        <Terminal clip={shot.clip!} frames={shot.frames} press />
      </AbsoluteFill>
    </AbsoluteFill>
  );
}
