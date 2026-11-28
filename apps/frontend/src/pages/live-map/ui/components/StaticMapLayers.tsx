import { memo, useEffect, useRef } from "react";
import type { Map as MapInstance } from "maplibre-gl";
import { MapResizeHandler } from "@/pages/live-map/ui/components/MapResizeHandler";
import { MapZoomTracker } from "@/pages/live-map/ui/components/MapZoomTracker";
import {
  getMapStyleUrl,
  withRailwayOverlay,
} from "@/pages/live-map/ui/components/mapStyle";

export const StaticMapLayers = memo(function StaticMapLayers(props: {
  map: MapInstance;
  theme: "light" | "dark";
  onZoomChange: (zoom: number) => void;
  onUserMoveStart?: () => void;
  followPosition?: [number, number];
  focusKey?: string;
  focusRequestId?: number;
  minFocusZoom?: number;
}) {
  const {
    map,
    theme,
    onZoomChange,
    onUserMoveStart,
    followPosition,
    focusKey,
    focusRequestId,
    minFocusZoom,
  } = props;
  const appliedThemeRef = useRef(theme);

  useEffect(() => {
    if (appliedThemeRef.current === theme) {
      return;
    }

    appliedThemeRef.current = theme;
    map.setStyle(getMapStyleUrl(theme), {
      transformStyle: withRailwayOverlay,
    });
  }, [map, theme]);

  return (
    <>
      <MapResizeHandler map={map} />
      <MapZoomTracker
        map={map}
        onZoomChange={onZoomChange}
        onUserMoveStart={onUserMoveStart}
        followPosition={followPosition}
        focusKey={focusKey}
        focusRequestId={focusRequestId}
        minFocusZoom={minFocusZoom}
      />
    </>
  );
});
