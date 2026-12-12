import "../../scripts/site/tokens.css";
import "@fontsource-variable/fraunces/full.css";
import "@fontsource-variable/space-grotesk";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "@fontsource/ibm-plex-mono/latin-600.css";
import { useEffect, useState } from "react";
import { useDelayRender } from "remotion";

export function VideoFonts() {
  const { delayRender, continueRender, cancelRender } = useDelayRender();
  const [handle] = useState(() => delayRender("Loading the site fonts"));

  useEffect(() => {
    Promise.all([
      document.fonts.load("400 232px Anton"),
      document.fonts.load('800 104px "Fraunces Variable"'),
      document.fonts.load('500 44px "Space Grotesk Variable"'),
      document.fonts.load('400 22px "IBM Plex Mono"'),
      document.fonts.load('500 22px "IBM Plex Mono"'),
      document.fonts.load('600 30px "IBM Plex Mono"'),
    ]).then(() => continueRender(handle), cancelRender);
  }, [handle, continueRender, cancelRender]);

  return null;
}
