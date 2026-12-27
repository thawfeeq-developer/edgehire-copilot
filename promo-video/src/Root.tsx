import React from 'react';
import { Composition } from 'remotion';
import { EdgeHireLaunch, TOTAL_FRAMES, FPS } from './EdgeHireLaunch';

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="EdgeHireLaunch"
      component={EdgeHireLaunch}
      durationInFrames={TOTAL_FRAMES}
      fps={FPS}
      width={1920}
      height={1080}
    />
  );
};
