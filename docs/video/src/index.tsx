import React from "react";
import { Composition, registerRoot } from "remotion";
import { Demo, TL } from "./Demo";

// Poster: `remotion still Demo --frame=<n> --props='{"captions":false}'` (see README.md).
const Root: React.FC = () => (
  <Composition id="Demo" component={Demo} durationInFrames={TL.total} fps={30} width={1920} height={1080} defaultProps={{ captions: true }} />
);

registerRoot(Root);
