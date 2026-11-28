export const MIN_MAP_ZOOM = 6;
export const KORAIL_ATTRIBUTION =
  '열차 정보: <a href="https://www.korail.com/" target="_blank" rel="noreferrer">KORAIL</a>';

const OPENFREEMAP_STYLE_URLS = {
  light: "https://tiles.openfreemap.org/styles/liberty",
  dark: "https://tiles.openfreemap.org/styles/dark",
} as const;

export function getMapStyleUrl(theme: "light" | "dark"): string {
  return OPENFREEMAP_STYLE_URLS[theme];
}
