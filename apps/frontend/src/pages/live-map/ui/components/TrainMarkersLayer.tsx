import { memo, useEffect, useRef, useState } from "react";
import type {
  GeoJSONSource,
  Map as MapInstance,
  MapLayerMouseEvent,
} from "maplibre-gl";
import type { DashboardData, Train } from "@/entities/train/model/types";
import type { TrainVisualizationMode } from "@/pages/live-map/model/trainVisualization";
import { getTrainVisualizationColor } from "@/pages/live-map/model/trainVisualization";
import { easeOutCubic } from "@/shared/lib/utils";
import { getTrainLabelLayout, TRAIN_LABEL_HEIGHT } from "@/pages/live-map/model/trainLabelLayout";

const SOURCE_ID = "train-markers";
const SHADOW_LAYER_ID = "train-marker-shadows";
const CIRCLE_LAYER_ID = "train-marker-circles";
const ARROW_LAYER_ID = "train-marker-arrows";
const DELAY_LAYER_ID = "train-marker-delays";
const LABEL_LAYER_ID = "train-marker-labels";
const ARROW_IMAGE_ID = "train-marker-arrow";
const STOPPED_IMAGE_ID = "train-marker-stopped";
const INTERACTIVE_LAYER_IDS = [
  LABEL_LAYER_ID,
  DELAY_LAYER_ID,
  ARROW_LAYER_ID,
  CIRCLE_LAYER_ID,
];
const TRAIN_MARKER_EASING_DURATION_MS = 1_400;
const TRAIN_MARKER_FRAME_INTERVAL_MS = 1_000 / 30;
const TRAIN_LABEL_MIN_ZOOM = 11.5;
const IMAGE_PIXEL_RATIO = 2;

type TrainMarkerProperties = {
  id: string;
  type: string;
  color: string;
  bearing: number;
  stopped: number;
  selected: number;
  delayed: number;
  labelImageId: string;
  labelOffset: [number, number];
};

type TrainMarkerData = {
  type: "FeatureCollection";
  features: Array<{
    type: "Feature";
    id: string;
    properties: TrainMarkerProperties;
    geometry: { type: "Point"; coordinates: [number, number] };
  }>;
};

export const TrainMarkersLayer = memo(function TrainMarkersLayer(props: {
  map: MapInstance;
  trains: DashboardData["trains"];
  theme: "light" | "dark";
  visualizationMode: TrainVisualizationMode;
  selectedTrainId?: string;
  onTrainToggle: (train: Pick<Train, "id" | "type">, follow?: boolean) => void;
  onTrainClear: () => void;
}) {
  const {
    map,
    trains,
    theme,
    visualizationMode,
    selectedTrainId,
    onTrainToggle,
    onTrainClear,
  } = props;
  const [styleVersion, setStyleVersion] = useState(0);
  const labelImageIdsRef = useRef(new Set<string>());
  const displayedPositionsRef = useRef(new Map<string, [number, number]>());
  const displayedBearingsRef = useRef(new Map<string, number>());

  useEffect(() => {
    const addLayers = () => {
      if (!map.getStyle()?.layers?.length || map.getSource(SOURCE_ID)) return;

      labelImageIdsRef.current.clear();
      map.addSource(SOURCE_ID, {
        type: "geojson",
        data: emptyTrainData(),
      });
      if (!map.hasImage(ARROW_IMAGE_ID)) {
        map.addImage(ARROW_IMAGE_ID, createArrowImage(), {
          pixelRatio: IMAGE_PIXEL_RATIO,
        });
      }
      if (!map.hasImage(STOPPED_IMAGE_ID)) {
        map.addImage(STOPPED_IMAGE_ID, createStoppedImage(), {
          pixelRatio: IMAGE_PIXEL_RATIO,
        });
      }
      if (!map.getLayer(SHADOW_LAYER_ID)) {
        map.addLayer({
          id: SHADOW_LAYER_ID,
          type: "circle",
          source: SOURCE_ID,
          paint: {
            "circle-color": "rgba(15, 23, 42, 0.22)",
            "circle-blur": 0.35,
            "circle-radius": [
              "step",
              ["zoom"],
              ["case", ["==", ["get", "selected"], 1], 16, 11],
              7.5,
              ["case", ["==", ["get", "selected"], 1], 16, 15],
            ],
          },
        });
      }
      if (!map.getLayer(CIRCLE_LAYER_ID)) {
        map.addLayer({
          id: CIRCLE_LAYER_ID,
          type: "circle",
          source: SOURCE_ID,
          paint: {
            "circle-color": ["get", "color"],
            "circle-radius": [
              "step",
              ["zoom"],
              ["case", ["==", ["get", "selected"], 1], 13, 8],
              7.5,
              ["case", ["==", ["get", "selected"], 1], 13, 12],
            ],
            "circle-stroke-color": "#ffffff",
            "circle-stroke-width": [
              "case",
              ["==", ["get", "selected"], 1],
              2.25,
              0,
            ],
          },
        });
      }
      if (!map.getLayer(ARROW_LAYER_ID)) {
        map.addLayer({
          id: ARROW_LAYER_ID,
          type: "symbol",
          source: SOURCE_ID,
          layout: {
            "icon-image": [
              "case",
              ["==", ["get", "stopped"], 1],
              STOPPED_IMAGE_ID,
              ARROW_IMAGE_ID,
            ],
            "icon-allow-overlap": true,
            "icon-ignore-placement": true,
            "icon-rotate": [
              "case",
              ["==", ["get", "stopped"], 1],
              0,
              ["get", "bearing"],
            ],
            "icon-rotation-alignment": "map",
            "icon-size": [
              "step",
              ["zoom"],
              ["case", ["==", ["get", "selected"], 1], 1.1, 0.72],
              7.5,
              ["case", ["==", ["get", "selected"], 1], 1.1, 0.96],
            ],
          },
        });
      }
      if (!map.getLayer(DELAY_LAYER_ID)) {
        map.addLayer({
          id: DELAY_LAYER_ID,
          type: "circle",
          source: SOURCE_ID,
          filter: ["==", ["get", "delayed"], 1],
          paint: {
            "circle-color": "#ef4444",
            "circle-radius": 3,
            "circle-translate": [7, -7],
            "circle-translate-anchor": "viewport",
          },
        });
      }
      if (!map.getLayer(LABEL_LAYER_ID)) {
        map.addLayer({
          id: LABEL_LAYER_ID,
          type: "symbol",
          source: SOURCE_ID,
          minzoom: TRAIN_LABEL_MIN_ZOOM,
          layout: {
            "icon-image": ["get", "labelImageId"],
            "icon-anchor": "left",
            "icon-offset": ["get", "labelOffset"],
            "icon-rotation-alignment": "viewport",
            "icon-pitch-alignment": "viewport",
            "icon-allow-overlap": true,
            "icon-ignore-placement": true,
          },
        });
      }
      setStyleVersion((version) => version + 1);
    };

    if (map.getStyle()?.layers?.length) addLayers();
    map.on("load", addLayers);
    map.on("styledata", addLayers);

    return () => {
      map.off("load", addLayers);
      map.off("styledata", addLayers);
      try {
        if (!map.getStyle()) return;
        for (const layerId of [
          LABEL_LAYER_ID,
          DELAY_LAYER_ID,
          ARROW_LAYER_ID,
          CIRCLE_LAYER_ID,
          SHADOW_LAYER_ID,
        ]) {
          if (map.getLayer(layerId)) map.removeLayer(layerId);
        }
        if (map.getSource(SOURCE_ID)) map.removeSource(SOURCE_ID);
        for (const imageId of labelImageIdsRef.current) {
          if (map.hasImage(imageId)) map.removeImage(imageId);
        }
        labelImageIdsRef.current.clear();
        if (map.hasImage(ARROW_IMAGE_ID)) {
          map.removeImage(ARROW_IMAGE_ID);
        }
        if (map.hasImage(STOPPED_IMAGE_ID)) {
          map.removeImage(STOPPED_IMAGE_ID);
        }
      } catch {
        labelImageIdsRef.current.clear();
      }
    };
  }, [map]);

  useEffect(() => {
    if (styleVersion === 0) return;

    const source = map.getSource(SOURCE_ID) as GeoJSONSource | undefined;
    if (!source) return;

    const entries = trains.map((train) => {
      const color = getTrainVisualizationColor(train, visualizationMode);
      const labelImageId = getLabelImageId(train, color, theme);
      const target: [number, number] = [
        train.geometry.longitude,
        train.geometry.latitude,
      ];
      const start = displayedPositionsRef.current.get(train.id) ?? target;
      const targetBearing = toArrowRotationDegrees(train.geometry.bearing);
      const startBearing =
        displayedBearingsRef.current.get(train.id) ?? targetBearing;
      const bearingDelta = shortestAngleDelta(startBearing, targetBearing);
      const isStopped =
        train.speedKmh === 0 ||
        (train.speedKmh === null && train.geometry.bearing === 0) ||
        !Number.isFinite(train.geometry.bearing);

      return {
        id: train.id,
        start,
        target,
        startBearing,
        bearingDelta,
        properties: {
          id: train.id,
          type: train.type,
          color,
          bearing: targetBearing,
          stopped: isStopped ? 1 : 0,
          selected: train.id === selectedTrainId ? 1 : 0,
          delayed: train.delay > 0 ? 1 : 0,
          labelImageId,
          labelOffset: [14, 0],
        } satisfies TrainMarkerProperties,
      };
    });

    const nextImageIds = new Set<string>();
    for (let index = 0; index < trains.length; index += 1) {
      const train = trains[index];
      const { color, labelImageId } = entries[index].properties;
      nextImageIds.add(labelImageId);

      if (!map.hasImage(labelImageId)) {
        map.addImage(labelImageId, createLabelImage(train, color, theme), {
          pixelRatio: IMAGE_PIXEL_RATIO,
        });
      }
    }

    const previousImageIds = labelImageIdsRef.current;
    labelImageIdsRef.current = nextImageIds;
    for (const imageId of previousImageIds) {
      if (!nextImageIds.has(imageId) && map.hasImage(imageId)) {
        map.removeImage(imageId);
      }
    }

    const hasMovement = entries.some(
      (entry) =>
        entry.start[0] !== entry.target[0] ||
        entry.start[1] !== entry.target[1] ||
        Math.abs(entry.bearingDelta) > 0.1,
    );

    let currentProgress = hasMovement ? 0 : 1;
    const updateSource = (progress: number) => {
      currentProgress = progress;
      const easedProgress = easeOutCubic(progress);
      const positions = new Map<string, [number, number]>();
      const bearings = new Map<string, number>();
      const features: TrainMarkerData["features"] = new Array(entries.length);

      for (let index = 0; index < entries.length; index += 1) {
        const entry = entries[index];
        const coordinates: [number, number] = [
          entry.start[0] + (entry.target[0] - entry.start[0]) * easedProgress,
          entry.start[1] + (entry.target[1] - entry.start[1]) * easedProgress,
        ];
        const bearing =
          progress === 1 || entry.bearingDelta === 0
            ? entry.properties.bearing
            : normalizeDegrees(
                entry.startBearing + entry.bearingDelta * easedProgress,
              );
        positions.set(entry.id, coordinates);
        bearings.set(entry.id, bearing);
        features[index] = {
          type: "Feature",
          id: entry.id,
          properties:
            bearing === entry.properties.bearing
              ? entry.properties
              : { ...entry.properties, bearing },
          geometry: {
            type: "Point",
            coordinates,
          },
        };
      }

      displayedPositionsRef.current = positions;
      displayedBearingsRef.current = bearings;
      const zoom = map.getZoom();
      const labelLayout = getTrainLabelLayout(features.map((feature) => ({
        id: feature.id,
        ...map.project(feature.geometry.coordinates),
        radius: feature.properties.selected ? 13 : zoom >= 7.5 ? 12 : 8,
      })));
      for (const feature of features) {
        const label = labelLayout.get(feature.id)!;
        feature.properties = {
          ...feature.properties,
          labelOffset: label.offset,
        };
      }
      source.setData({ type: "FeatureCollection", features });
    };

    const updateLabelLayout = () => updateSource(currentProgress);
    map.on("move", updateLabelLayout);
    map.on("resize", updateLabelLayout);
    updateSource(currentProgress);
    const animationStartedAt = performance.now();
    let lastRenderedAt = 0;
    let animationFrameId = hasMovement ? requestAnimationFrame(function animate(frameTime) {
      const progress = Math.min(
        (frameTime - animationStartedAt) / TRAIN_MARKER_EASING_DURATION_MS,
        1,
      );

      if (
        progress === 1 ||
        frameTime - lastRenderedAt >= TRAIN_MARKER_FRAME_INTERVAL_MS
      ) {
        lastRenderedAt = frameTime;
        updateSource(progress);
      }

      if (progress < 1) {
        animationFrameId = requestAnimationFrame(animate);
      }
    }) : undefined;

    return () => {
      if (animationFrameId !== undefined) cancelAnimationFrame(animationFrameId);
      map.off("move", updateLabelLayout);
      map.off("resize", updateLabelLayout);
    };
  }, [
    styleVersion,
    map,
    selectedTrainId,
    theme,
    trains,
    visualizationMode,
  ]);

  useEffect(() => {
    const handleClick = (event: MapLayerMouseEvent) => {
      const feature = event.features?.find((hit) => hit.layer.id === LABEL_LAYER_ID)
        ?? event.features?.[0];
      const train = trains.find((entry) => entry.id === feature?.properties?.id);
      if (!train) return;
      if (train.id === selectedTrainId) onTrainClear();
      else onTrainToggle({ id: train.id, type: train.type });
    };
    const showPointer = () => {
      map.getCanvas().style.cursor = "pointer";
    };
    const hidePointer = () => {
      map.getCanvas().style.cursor = "";
    };

    map.on("click", INTERACTIVE_LAYER_IDS, handleClick);
    map.on("mouseenter", INTERACTIVE_LAYER_IDS, showPointer);
    map.on("mouseleave", INTERACTIVE_LAYER_IDS, hidePointer);

    return () => {
      map.off("click", INTERACTIVE_LAYER_IDS, handleClick);
      map.off("mouseenter", INTERACTIVE_LAYER_IDS, showPointer);
      map.off("mouseleave", INTERACTIVE_LAYER_IDS, hidePointer);
      hidePointer();
    };
  }, [map, onTrainClear, onTrainToggle, selectedTrainId, trains]);

  return null;
});

function emptyTrainData(): TrainMarkerData {
  return { type: "FeatureCollection", features: [] };
}

function normalizeDegrees(degrees: number) {
  return ((degrees % 360) + 360) % 360;
}

function toArrowRotationDegrees(bearingRad: number) {
  if (!Number.isFinite(bearingRad)) return 0;
  return normalizeDegrees((bearingRad * 180) / Math.PI - 90);
}

function shortestAngleDelta(fromDegrees: number, toDegrees: number) {
  return ((toDegrees - fromDegrees + 540) % 360) - 180;
}

let sharedMeasurementContext: CanvasRenderingContext2D | null = null;

function getMeasurementContext() {
  if (!sharedMeasurementContext) {
    const canvas = document.createElement("canvas");
    sharedMeasurementContext = canvas.getContext("2d");
  }
  return sharedMeasurementContext!;
}

function getLabelImageId(
  train: Train,
  color: string,
  theme: "light" | "dark",
) {
  return `train-label:${theme}:${color}:${train.type}:${train.id}:${train.delay}`;
}

function createArrowImage() {
  const size = 20;
  const canvas = document.createElement("canvas");
  canvas.width = size * IMAGE_PIXEL_RATIO;
  canvas.height = size * IMAGE_PIXEL_RATIO;
  const context = canvas.getContext("2d")!;
  context.scale(IMAGE_PIXEL_RATIO, IMAGE_PIXEL_RATIO);
  context.beginPath();
  context.moveTo(5.2, 5.2);
  context.lineTo(15.6, 10);
  context.lineTo(5.2, 14.8);
  context.lineTo(7.8, 10);
  context.closePath();
  context.fillStyle = "rgba(255, 255, 255, 0.96)";
  context.fill();
  context.lineJoin = "round";
  context.lineWidth = 0.85;
  context.strokeStyle = "rgba(15, 23, 42, 0.28)";
  context.stroke();
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

function createStoppedImage() {
  const size = 20;
  const canvas = document.createElement("canvas");
  canvas.width = size * IMAGE_PIXEL_RATIO;
  canvas.height = size * IMAGE_PIXEL_RATIO;
  const context = canvas.getContext("2d")!;
  context.scale(IMAGE_PIXEL_RATIO, IMAGE_PIXEL_RATIO);
  context.beginPath();
  context.roundRect(6.75, 6.75, 6.5, 6.5, 2);
  context.fillStyle = "rgba(255, 255, 255, 0.94)";
  context.fill();
  context.lineWidth = 0.85;
  context.strokeStyle = "rgba(15, 23, 42, 0.25)";
  context.stroke();
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

function createLabelImage(
  train: Train,
  color: string,
  theme: "light" | "dark",
) {
  const label = `${train.type}#${train.id}`;
  const delay = train.delay > 0 ? ` +${train.delay}분` : "";
  const measurementContext = getMeasurementContext();
  measurementContext.font = "700 11px system-ui, sans-serif";
  const labelWidth = measurementContext.measureText(label).width;
  const delayWidth = measurementContext.measureText(delay).width;
  const width = Math.ceil(20 + labelWidth + delayWidth + (delay ? 4 : 0));
  const height = TRAIN_LABEL_HEIGHT;
  const canvas = document.createElement("canvas");
  canvas.width = width * IMAGE_PIXEL_RATIO;
  canvas.height = height * IMAGE_PIXEL_RATIO;
  const context = canvas.getContext("2d")!;
  context.scale(IMAGE_PIXEL_RATIO, IMAGE_PIXEL_RATIO);
  context.beginPath();
  context.roundRect(0.5, 0.5, width - 1, height - 1, height / 2);
  context.fillStyle = theme === "dark" ? "rgba(24, 24, 27, 0.95)" : "rgba(255, 255, 255, 0.95)";
  context.fill();
  context.beginPath();
  context.arc(8, height / 2, 3, 0, Math.PI * 2);
  context.fillStyle = color;
  context.fill();
  context.font = "700 11px system-ui, sans-serif";
  context.textBaseline = "middle";
  context.fillStyle = theme === "dark" ? "#fafafa" : "#18181b";
  context.fillText(label, 14, height / 2);
  if (delay) {
    context.fillStyle = "#ef4444";
    context.fillText(delay, 14 + labelWidth + 4, height / 2);
  }
  return context.getImageData(0, 0, canvas.width, canvas.height);
}
