/** The map cannot read CSS variables: they are read once per theme change (DESIGN.md 4.1). */
export interface MapTokens {
  readonly night: boolean;
  readonly sea: string;
  readonly land: string;
  readonly coast: string;
  readonly contour: string;
  readonly contourIndex: string;
  readonly label: string;
  readonly labelSea: string;
  readonly halo: string;
  readonly road: string;
  readonly zone: string;
  readonly flow: string;
  readonly danger: string;
  readonly scoreDot: string;
  /** 0, 10 ... 100. */
  readonly score: readonly string[];
  /** 10, 12 ... 22 degrees. */
  readonly temperature: readonly string[];
}
export const TEMPERATURE_RANGE = [10, 22] as const;

export function readTokens(root: Element = document.documentElement): MapTokens {
  const css = getComputedStyle(root);
  const v = (name: string) => css.getPropertyValue(`--${name}`).trim();
  return {
    night: root.getAttribute('data-theme') === 'night',
    sea: v('map-sea'),
    land: v('map-land'),
    coast: v('map-coast'),
    contour: v('map-contour'),
    contourIndex: v('map-contour-index'),
    label: v('map-label'),
    labelSea: v('map-label-sea'),
    halo: v('map-halo'),
    road: v('map-road'),
    zone: v('map-zone'),
    flow: v('map-flow'),
    danger: v('map-danger'),
    scoreDot: v('score-dot'),
    score: Array.from({ length: 11 }, (_, i) => v(`score-${i * 10}`)),
    temperature: Array.from({ length: 7 }, (_, i) => v(`temp-${10 + i * 2}`)),
  };
}
