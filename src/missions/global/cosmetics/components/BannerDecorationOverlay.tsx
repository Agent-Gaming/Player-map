import React, { useState } from 'react';
import type { CosmeticItem } from '../cosmeticsLoadoutApi';

interface BannerDecorationOverlayProps {
  decoration?: CosmeticItem | null;
  reducedMotion: boolean;
  className: string;
}

// A banner decoration is a transparent (usually animated) layer drawn over the banner image. Motion policy:
//  - animated asset (`src`) by default;
//  - static asset (`src_static`) under prefers-reduced-motion, OR when the animated asset fails to load;
//  - nothing at all (never a broken-image icon) when there is no decoration or the static asset fails too.
const BannerDecorationOverlayImpl: React.FC<BannerDecorationOverlayProps> = ({ decoration, reducedMotion, className }) => {
  const [animatedFailed, setAnimatedFailed] = useState(false);
  const [staticFailed, setStaticFailed] = useState(false);
  if (!decoration) return null;

  const useStatic = reducedMotion || animatedFailed;
  if (useStatic && staticFailed) return null;

  return (
    <img
      src={useStatic ? decoration.src_static : decoration.src}
      alt=""
      aria-hidden="true"
      draggable={false}
      className={className}
      onError={() => (useStatic ? setStaticFailed(true) : setAnimatedFailed(true))}
    />
  );
};

// Keyed on the decoration id so switching/clearing the equipped decoration remounts this and resets the failure
// state instead of staying stuck on a previous item's failure (same approach as DecorationOverlay).
export const BannerDecorationOverlay: React.FC<BannerDecorationOverlayProps> = (props) => (
  <BannerDecorationOverlayImpl key={props.decoration?.id ?? 'none'} {...props} />
);
