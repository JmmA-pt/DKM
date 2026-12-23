export interface ViewInset {
  left: number;
  right: number;
  bottom: number;
}

/**
 * How to draw the scene in the part of the canvas that menus do not cover.
 * `x` and `y` are the centre of the free area in clip space, `distance` multiplies the camera distance.
 */
export function insetFraming(
  inset: ViewInset,
  width: number,
  height: number,
  /** Width to height ratio the scene needs to be seen whole at the normal distance. */
  sceneAspect = 1.35
): { x: number; y: number; distance: number } {
  if (!(width > 0) || !(height > 0)) return { x: 0, y: 0, distance: 1 };
  const freeW = Math.max(width * 0.25, width - inset.left - inset.right);
  const freeH = Math.max(height * 0.25, height - inset.bottom);
  // Upright screens: the scene may reach the edges, so that it is not too small.
  const needed = width < height ? sceneAspect * 0.75 : sceneAspect;
  return {
    x: (inset.left - inset.right) / width,
    y: inset.bottom / height,
    distance: (height / freeH) * Math.max(1, needed / (freeW / freeH)),
  };
}
