import { useEffect, useRef } from "react";
import type { Map as MapInstance } from "maplibre-gl";
import { useIsMobile } from "@/shared/hooks/use-mobile";
import { easeOutCubic } from "@/shared/lib/utils";

const MOBILE_DETAIL_OCCLUSION_RATIO = 0.82;

export function MapZoomTracker(props: {
  map: MapInstance;
  onZoomChange: (zoom: number) => void;
  followPosition?: [number, number];
  focusKey?: string;
  focusRequestId?: number;
  minFocusZoom?: number;
  onUserMoveStart?: () => void;
}) {
  const {
    map,
    onZoomChange,
    onUserMoveStart,
    followPosition,
    focusKey,
    focusRequestId = 0,
    minFocusZoom,
  } = props;
  const isMobile = useIsMobile();
  const previousFocusKeyRef = useRef<string | undefined>(undefined);
  const previousFocusRequestIdRef = useRef<number>(focusRequestId);
  const previousFollowPositionRef = useRef<[number, number] | undefined>(
    undefined,
  );
  const followLongitude = followPosition?.[0];
  const followLatitude = followPosition?.[1];

  useEffect(() => {
    const handleDragStart = () => {
      onUserMoveStart?.();
    };
    const handleZoomEnd = () => {
      onZoomChange(map.getZoom());
    };

    map.on("dragstart", handleDragStart);
    map.on("zoomend", handleZoomEnd);

    return () => {
      map.off("dragstart", handleDragStart);
      map.off("zoomend", handleZoomEnd);
    };
  }, [map, onUserMoveStart, onZoomChange]);

  useEffect(() => {
    if (followLongitude === undefined || followLatitude === undefined) {
      previousFocusKeyRef.current = focusKey;
      previousFocusRequestIdRef.current = focusRequestId;
      previousFollowPositionRef.current = undefined;
      return;
    }

    const nextPosition: [number, number] = [
      followLongitude,
      followLatitude,
    ];
    const isNewFocus =
      previousFocusKeyRef.current !== focusKey ||
      previousFocusRequestIdRef.current !== focusRequestId;
    const previousPosition = previousFollowPositionRef.current;
    const hasPositionChanged =
      !previousPosition ||
      previousPosition[0] !== followLongitude ||
      previousPosition[1] !== followLatitude;

    previousFocusKeyRef.current = focusKey;
    previousFocusRequestIdRef.current = focusRequestId;
    previousFollowPositionRef.current = nextPosition;

    if (isNewFocus && focusKey) {
      map.resize();
      const currentZoom = map.getZoom();
      const nextZoom =
        minFocusZoom !== undefined
          ? Math.max(currentZoom, minFocusZoom)
          : currentZoom;
      map.flyTo({
        center: nextPosition,
        zoom: nextZoom,
        offset: getFollowOffset(map, isMobile),
        duration: 1_250,
        easing: easeOutCubic,
      });
      return;
    }

    if (!hasPositionChanged) {
      return;
    }

    map.panTo(
      nextPosition,
      {
        offset: getFollowOffset(map, isMobile),
        duration: 900,
        easing: easeOutCubic,
      },
    );
  }, [
    followLatitude,
    followLongitude,
    map,
    isMobile,
    focusKey,
    focusRequestId,
    minFocusZoom,
  ]);

  useEffect(() => {
    if (followLongitude === undefined || followLatitude === undefined) {
      return;
    }

    const handleResize = () => {
      if (map.isMoving()) return;
      map.easeTo({
        center: [followLongitude, followLatitude],
        offset: getFollowOffset(map, isMobile),
        duration: 220,
        easing: easeOutCubic,
      });
    };

    map.on("resize", handleResize);
    return () => {
      map.off("resize", handleResize);
    };
  }, [followLatitude, followLongitude, isMobile, map]);

  return null;
}

function getFollowOffset(
  map: MapInstance,
  isMobile: boolean,
): [number, number] {
  if (!isMobile) {
    return [0, 0];
  }

  const verticalOffset =
    (map.getContainer().clientHeight * MOBILE_DETAIL_OCCLUSION_RATIO) / 2;
  return [0, -verticalOffset];
}
