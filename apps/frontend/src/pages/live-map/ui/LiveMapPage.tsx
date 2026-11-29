import "maplibre-gl/dist/maplibre-gl.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Map as MapLibreMap, type Map as MapInstance } from "maplibre-gl";
import { PanelRight } from "lucide-react";
import { useTheme } from "@/app/model/themeContext";
import type { Station } from "@/entities/station/model/types";
import type { Train } from "@/entities/train/model/types";
import { useTrainDashboard } from "@/entities/train/model/trainDashboardContext";
import { useTrainSelection } from "@/pages/live-map/model/trainSelectionContext";
import {
  matchesTrainFilters,
  type TrainVisualizationMode,
} from "@/pages/live-map/model/trainVisualization";
import { useTrainFilter } from "@/pages/live-map/model/trainFilterContext";
import { MapControls } from "@/pages/live-map/ui/components/MapControls";
import { MapVisualizationControls } from "@/pages/live-map/ui/components/MapVisualizationControls";
import { StationMarkersLayer } from "@/pages/live-map/ui/components/StationMarkersLayer";
import { StaticMapLayers } from "@/pages/live-map/ui/components/StaticMapLayers";
import {
  getMapStyleUrl,
  MAP_CUSTOM_ATTRIBUTION,
  MAX_MAP_ZOOM,
  MIN_MAP_ZOOM,
  withRailwayOverlay,
} from "@/pages/live-map/ui/components/mapStyle";
import { TrainMarkersLayer } from "@/pages/live-map/ui/components/TrainMarkersLayer";
import { TrainLoadingState } from "@/pages/live-map/ui/components/TrainLoadingState";
import { normalizeTrainType } from "@/shared/lib/utils";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/ui/tooltip";

const INITIAL_POSITION: [number, number] = [127.83, 36.17];
const MAP_BOUNDS: [[number, number], [number, number]] = [
  [123.5, 32.5],
  [132.0, 39.0],
];

export function LiveMapPage() {
  const theme = useTheme();
  const initialThemeRef = useRef(theme);
  const initialZoomRef = useRef<number | undefined>(undefined);
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapInstance>();
  const [visualizationMode, setVisualizationMode] =
    useState<TrainVisualizationMode>("type");
  const { filters } = useTrainFilter();
  const data = useTrainDashboard();
  const {
    selectedTrainId,
    selectedTrainType,
    selectedStationName,
    isFollowingTrain,
    isDetailOpen,
    focusRequestId,
    selectTrain,
    setFollowingTrain,
    toggleDetailOpen,
    selectStation,
    clearSelectedTrain,
  } = useTrainSelection();

  const visibleTrains = useMemo(
    () => data.trains.filter((train) => matchesTrainFilters(train, filters)),
    [data.trains, filters],
  );
  const selectedTrain = useMemo(
    () =>
      data.trains.find(
        (train) =>
          train.id === selectedTrainId &&
          (!selectedTrainType ||
            normalizeTrainType(train.type) === selectedTrainType),
      ),
    [data.trains, selectedTrainId, selectedTrainType],
  );
  const selectedStation = useMemo(
    () =>
      selectedStationName
        ? data.stations.find((station) => station.name === selectedStationName)
        : undefined,
    [data.stations, selectedStationName],
  );
  const renderedStations = useMemo(() => {
    if (
      !selectedStation ||
      data.visibleStations.some(
        (station) => station.name === selectedStation.name,
      )
    ) {
      return data.visibleStations;
    }

    return [...data.visibleStations, selectedStation];
  }, [data.visibleStations, selectedStation]);
  const selectedTrainPosition = useMemo<[number, number] | undefined>(
    () =>
      selectedTrain
        ? [selectedTrain.geometry.longitude, selectedTrain.geometry.latitude]
        : undefined,
    [selectedTrain],
  );
  const followPosition = useMemo<[number, number] | undefined>(() => {
    if (isFollowingTrain) {
      return selectedTrainPosition;
    }

    if (selectedStation?.geometry) {
      return [
        selectedStation.geometry.longitude,
        selectedStation.geometry.latitude,
      ];
    }

    return undefined;
  }, [isFollowingTrain, selectedStation, selectedTrainPosition]);
  const handleTrainToggle = useCallback(
    (train: Pick<Train, "id" | "type">, follow = true) => {
      selectTrain(train, follow);
    },
    [selectTrain],
  );
  const handleStationToggle = useCallback(
    (station: Station) => {
      selectStation(station.name, { toggle: true });
    },
    [selectStation],
  );
  const handlePauseFollow = useCallback(() => {
    if (isFollowingTrain) {
      setFollowingTrain(false);
    }
  }, [isFollowingTrain, setFollowingTrain]);

  initialZoomRef.current ??= data.zoomLevel;

  useEffect(() => {
    if (!mapContainerRef.current) {
      return;
    }

    const safePixelRatio =
      typeof window !== "undefined" &&
      typeof window.devicePixelRatio === "number" &&
      Number.isFinite(window.devicePixelRatio) &&
      window.devicePixelRatio > 0
        ? window.devicePixelRatio
        : 1;

    const mapInstance = new MapLibreMap({
      container: mapContainerRef.current,
      pixelRatio: safePixelRatio,
      attributionControl: {
        compact: true,
        customAttribution: MAP_CUSTOM_ATTRIBUTION,
      },
      fadeDuration: 0,
      cancelPendingTileRequestsWhileZooming: false,
      maxTileCacheZoomLevels: 12,
      refreshExpiredTiles: false,
      center: INITIAL_POSITION,
      zoom: initialZoomRef.current,
      minZoom: MIN_MAP_ZOOM,
      maxZoom: MAX_MAP_ZOOM,
      maxBounds: MAP_BOUNDS,
      renderWorldCopies: false,
    });

    mapInstance.setStyle(getMapStyleUrl(initialThemeRef.current), {
      transformStyle: withRailwayOverlay,
    });

    const collapseAttribution = () => {
      const attribEl = mapInstance
        .getContainer()
        .querySelector(".maplibregl-ctrl-attrib");
      if (!attribEl) return;

      attribEl.classList.remove("maplibregl-compact-show");
      attribEl.removeAttribute("open");
    };
    collapseAttribution();
    mapInstance.once("load", collapseAttribution);

    const canvas = mapInstance.getCanvas();
    const handleContextLost = (event: Event) => {
      event.preventDefault();
    };
    const handleContextRestored = () => {
      mapInstance.triggerRepaint();
    };
    canvas.addEventListener("webglcontextlost", handleContextLost);
    canvas.addEventListener("webglcontextrestored", handleContextRestored);

    setMap(mapInstance);

    return () => {
      mapInstance.off("load", collapseAttribution);
      canvas.removeEventListener("webglcontextlost", handleContextLost);
      canvas.removeEventListener("webglcontextrestored", handleContextRestored);
      mapInstance.remove();
    };
  }, []);

  const statusBannerMessage = data.stationError;

  return (
    <div className="relative h-full w-full overflow-hidden" aria-busy={data.connectionState !== "live"}>
      {statusBannerMessage ? (
        <div
          role="status"
          className="pointer-events-none absolute top-4 left-1/2 z-1000 -translate-x-1/2"
        >
          <Badge
            variant="outline"
            className="pointer-events-auto gap-2 rounded-full border-amber-500/40 bg-card/95 px-3.5 py-1.5 text-xs font-medium text-card-foreground shadow-lg backdrop-blur-md"
          >
            <span
              aria-hidden="true"
              className="size-2 animate-pulse rounded-full bg-amber-500"
            />
            <span>{statusBannerMessage}</span>
          </Badge>
        </div>
      ) : null}

      <div className="pointer-events-none absolute top-3.5 right-3.5 z-1000 flex items-start gap-2">
        <MapVisualizationControls
          mode={visualizationMode}
          trains={data.trains}
          onModeChange={setVisualizationMode}
        />
        {(selectedTrain || selectedStation) && !isDetailOpen ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon-lg"
                aria-label="상세 정보 펼치기"
                className="pointer-events-auto hidden cursor-pointer rounded-lg border-border/70 bg-card/90 text-card-foreground shadow-lg backdrop-blur-md hover:bg-card md:inline-flex"
                onClick={toggleDetailOpen}
              >
                <PanelRight className="size-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="left">상세 정보 펼치기</TooltipContent>
          </Tooltip>
        ) : null}
      </div>

      <div ref={mapContainerRef} className="h-full w-full" />

      {map ? (
        <>
          <MapControls map={map} onStopFollowing={handlePauseFollow} />
          <StaticMapLayers
            map={map}
            theme={theme}
            onZoomChange={data.setZoomLevel}
            onUserMoveStart={isFollowingTrain ? handlePauseFollow : undefined}
            followPosition={followPosition}
            focusKey={
              selectedTrain?.id ??
              (selectedStation ? `station:${selectedStation.name}` : undefined)
            }
            focusRequestId={focusRequestId}
            minFocusZoom={
              selectedTrain ? 15 : selectedStation ? 12 : undefined
            }
          />
          <StationMarkersLayer
            map={map}
            stations={renderedStations}
            theme={theme}
            selectedStationName={selectedStationName}
            onStationToggle={handleStationToggle}
          />
          <TrainMarkersLayer
            map={map}
            trains={visibleTrains}
            theme={theme}
            visualizationMode={visualizationMode}
            selectedTrainId={selectedTrainId}
            onTrainToggle={handleTrainToggle}
            onTrainClear={clearSelectedTrain}
          />
        </>
      ) : null}
      <TrainLoadingState loading={data.connectionState !== "live"} />
    </div>
  );
}
