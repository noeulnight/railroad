import type { TransformStyleFunction } from "maplibre-gl";
import { buildExternalUrl } from "@/shared/api/railroadApi";

export const MIN_MAP_ZOOM = 6;
export const MAX_MAP_ZOOM = 19;
export const RAILWAY_SOURCE_ID = "openrailwaymap-tiles";
export const RAILWAY_LAYER_ID = "openrailwaymap-overlay";
export const MAP_CUSTOM_ATTRIBUTION =
  '&copy; <a href="https://www.openrailwaymap.org/" target="_blank" rel="noreferrer">OpenRailwayMap</a> | 열차 정보: <a href="https://www.korail.com/" target="_blank" rel="noreferrer">KORAIL</a>';

const OPENFREEMAP_STYLE_URLS = {
  light: "https://tiles.openfreemap.org/styles/positron",
  dark: "https://tiles.openfreemap.org/styles/dark",
} as const;

export function getMapStyleUrl(theme: "light" | "dark"): string {
  return OPENFREEMAP_STYLE_URLS[theme];
}

export function getRailwayTileUrl(): string {
  const path = decodeURI(buildExternalUrl("/api/map/railway/{z}/{x}/{y}.png"));

  if (/^https?:\/\//.test(path)) {
    return path;
  }

  return `${window.location.origin}${path.startsWith("/") ? path : `/${path}`}`;
}

export const withRailwayOverlay: TransformStyleFunction = (
  _previousStyle,
  nextStyle,
) => ({
  ...nextStyle,
  sources: {
    ...nextStyle.sources,
    [RAILWAY_SOURCE_ID]: {
      type: "raster",
      tiles: [getRailwayTileUrl()],
      tileSize: 256,
      minzoom: 0,
      maxzoom: 18,
    },
  },
  layers: [
    ...nextStyle.layers,
    {
      id: RAILWAY_LAYER_ID,
      type: "raster",
      source: RAILWAY_SOURCE_ID,
      paint: { "raster-fade-duration": 0 },
    },
  ],
});
