import type { ReactNode } from "react";
import { AbsoluteFill, Audio, Composition, Sequence, Series, staticFile } from "remotion";
import { TitleCard } from "./Cards";
import { GuardRing, LoopIntro } from "./Loop";
import { Terminal } from "./Terminal";
import { VideoFonts } from "./VideoFonts";
import { FPS, theme } from "./theme";
import { PageShort, pageShortMetadata } from "./PageShort";
import { SCRIPTED_NOTE, type PageDefinition } from "./page-timeline";

// Webpack discovers page definitions at bundle time, including folders added after the intro.
declare const require: {
  context: (dir: string, recursive: boolean, pattern: RegExp) => {
    keys: () => string[];
    (key: string): PageDefinition;
  };
};
const definitions = require.context("../pages", true, /^\.\/(extensions|prompts|skills|guides)\/[a-z0-9-]+\/page\.json$/);
import { SHOTS, TOTAL_FRAMES, VO_LEAD, sec, type Shot } from "./timeline.ts";

function draw(shot: Shot): ReactNode {
  switch (shot.kind) {
    case "clip":
      return <Terminal clip={shot.clip!} frames={shot.frames} />;
    case "title":
      return (
        <TitleCard
          kicker="pi-extensions"
          title="Ship a feature without babysitting the agent"
          line="Five commands you type. A handful of guards you don't."
          note={SCRIPTED_NOTE}
        />
      );
    case "loop":
      return <LoopIntro />;
    case "ring":
      return <GuardRing />;
    case "close":
      return (
        <TitleCard
          kicker="pi-extensions.mattriley.tools"
          title="/plan → /workflow → /review → /ship"
          mono
          line="Clone it into ~/.pi/agent/extensions and run /reload."
        />
      );
  }
}

// Each shot with its narration (vo/script.json, voiced by ElevenLabs into public/vo/<shot>.mp3).
function Intro() {
  return (
    <AbsoluteFill style={{ background: theme.paper }}>
      <VideoFonts />
      <Series>
        {SHOTS.map((shot, i) => (
          <Series.Sequence key={i} durationInFrames={shot.frames}>
            {draw(shot)}
            <Sequence from={sec(VO_LEAD)}>
              <Audio src={staticFile(`vo/${shot.vo}.mp3`)} />
            </Sequence>
          </Series.Sequence>
        ))}
      </Series>
    </AbsoluteFill>
  );
}

export function Root() {
  return (
    <>
      <Composition
        id="Intro"
        component={Intro}
        durationInFrames={TOTAL_FRAMES}
        fps={FPS}
        width={1920}
        height={1080}
      />
      {definitions.keys().sort().map((key) => {
        const pagePath = key.slice(2, -"/page.json".length);
        const id = `page-${pagePath.replace("/", "-")}`;
        return (
          <Composition
            key={id}
            id={id}
            component={PageShort}
            defaultProps={{ pagePath, page: definitions(key) }}
            calculateMetadata={pageShortMetadata}
            fps={FPS}
            width={1920}
            height={1080}
          />
        );
      })}
    </>
  );
}
