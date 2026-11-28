import { memo, useEffect, useRef, useState } from "react";
import type {
  GeoJSONSource,
  Map as MapInstance,
  MapLayerMouseEvent,
} from "maplibre-gl";
import type { Station } from "@/entities/station/model/types";

const SOURCE_ID = "station-markers";
const RING_LAYER_ID = "station-marker-rings";
const DOT_LAYER_ID = "station-marker-dots";
const LABEL_LAYER_ID = "station-marker-labels";
const INTERACTIVE_LAYER_IDS = [LABEL_LAYER_ID, DOT_LAYER_ID, RING_LAYER_ID];
const BEFORE_TRAIN_LAYER_IDS = ["train-marker-shadows"];
const TRAIN_LAYER_IDS = [
  "train-marker-labels",
  "train-marker-delays",
  "train-marker-arrows",
  "train-marker-circles",
];

type StationFeatureProperties = {
  name: string;
  grade: number;
  selected: number;
};

type StationFeatureCollection = {
  type: "FeatureCollection";
  features: Array<{
    type: "Feature";
    id: string;
    properties: StationFeatureProperties;
    geometry: { type: "Point"; coordinates: [number, number] };
  }>;
};

function createStationData(
  stations: Station[],
  selectedStationName?: string,
): StationFeatureCollection {
  return {
    type: "FeatureCollection",
    features: stations.flatMap((station) => {
      if (!station.geometry) return [];

      return [
        {
          type: "Feature" as const,
          id: station.name,
          properties: {
            name: station.name,
            grade: station.grade ?? 9,
            selected: station.name === selectedStationName ? 1 : 0,
          },
          geometry: {
            type: "Point" as const,
            coordinates: [
              station.geometry.longitude,
              station.geometry.latitude,
            ],
          },
        },
      ];
    }),
  };
}

function emptyStationData(): StationFeatureCollection {
  return { type: "FeatureCollection", features: [] };
}

export const StationMarkersLayer = memo(function StationMarkersLayer(props: {
  map: MapInstance;
  stations: Station[];
  theme: "light" | "dark";
  selectedStationName?: string;
  onStationToggle: (station: Station) => void;
}) {
  const { map, stations, theme, selectedStationName, onStationToggle } = props;
  const [styleVersion, setStyleVersion] = useState(0);
  const stationsByNameRef = useRef(new Map<string, Station>());
  const themeRef = useRef(theme);

  useEffect(() => {
    stationsByNameRef.current = new Map(
      stations.map((station) => [station.name, station]),
    );
  }, [stations]);

  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  useEffect(() => {
    const addLayers = () => {
      if (!map.getStyle()?.layers?.length || map.getSource(SOURCE_ID)) return;

      const beforeId = BEFORE_TRAIN_LAYER_IDS.find((id) =>
        Boolean(map.getLayer(id)),
      );
      const isDark = themeRef.current === "dark";

      map.addSource(SOURCE_ID, {
        type: "geojson",
        data: emptyStationData(),
      });
      map.addLayer(
        {
          id: RING_LAYER_ID,
          type: "circle",
          source: SOURCE_ID,
          paint: {
            "circle-color": [
              "case",
              ["==", ["get", "selected"], 1],
              "#2563eb",
              "#ffffff",
            ],
            "circle-radius": [
              "case",
              ["==", ["get", "selected"], 1],
              7,
              5.5,
            ],
            "circle-stroke-color": "rgba(15, 23, 42, 0.45)",
            "circle-stroke-width": 1.25,
          },
        },
        beforeId,
      );
      map.addLayer(
        {
          id: DOT_LAYER_ID,
          type: "circle",
          source: SOURCE_ID,
          paint: {
            "circle-color": [
              "case",
              ["==", ["get", "selected"], 1],
              "#ffffff",
              "#334155",
            ],
            "circle-radius": [
              "case",
              ["==", ["get", "selected"], 1],
              3.5,
              2.5,
            ],
          },
        },
        beforeId,
      );
      map.addLayer(
        {
          id: LABEL_LAYER_ID,
          type: "symbol",
          source: SOURCE_ID,
          layout: {
            "text-field": ["get", "name"],
            "text-font": ["Noto Sans Regular"],
            "text-size": ["case", ["==", ["get", "selected"], 1], 12, 11],
            "text-anchor": "left",
            "text-offset": [0.85, 0],
            "text-allow-overlap": false,
            "text-optional": true,
            "symbol-sort-key": [
              "case",
              ["==", ["get", "selected"], 1],
              0,
              ["get", "grade"],
            ],
          },
          paint: {
            "text-color": [
              "case",
              ["==", ["get", "selected"], 1],
              isDark ? "#93c5fd" : "#1d4ed8",
              isDark ? "#f4f4f5" : "#18181b",
            ],
            "text-halo-color": isDark
              ? "rgba(15, 23, 42, 0.92)"
              : "rgba(255, 255, 255, 0.94)",
            "text-halo-width": 2,
            "text-halo-blur": 0.5,
          },
        },
        beforeId,
      );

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
        for (const layerId of [LABEL_LAYER_ID, DOT_LAYER_ID, RING_LAYER_ID]) {
          if (map.getLayer(layerId)) map.removeLayer(layerId);
        }
        if (map.getSource(SOURCE_ID)) map.removeSource(SOURCE_ID);
      } catch {
        // Map instance may already be disposed during unmount.
      }
    };
  }, [map]);

  useEffect(() => {
    if (styleVersion === 0) return;

    const source = map.getSource(SOURCE_ID) as GeoJSONSource | undefined;
    source?.setData(createStationData(stations, selectedStationName));
  }, [map, selectedStationName, stations, styleVersion]);

  useEffect(() => {
    if (styleVersion === 0 || !map.getLayer(LABEL_LAYER_ID)) return;

    const isDark = theme === "dark";
    map.setPaintProperty(LABEL_LAYER_ID, "text-color", [
      "case",
      ["==", ["get", "selected"], 1],
      isDark ? "#93c5fd" : "#1d4ed8",
      isDark ? "#f4f4f5" : "#18181b",
    ]);
    map.setPaintProperty(
      LABEL_LAYER_ID,
      "text-halo-color",
      isDark ? "rgba(15, 23, 42, 0.92)" : "rgba(255, 255, 255, 0.94)",
    );
  }, [map, styleVersion, theme]);

  useEffect(() => {
    const handleClick = (event: MapLayerMouseEvent) => {
      const existingTrainLayers = TRAIN_LAYER_IDS.filter((id) =>
        Boolean(map.getLayer(id)),
      );
      if (
        existingTrainLayers.length > 0 &&
        map.queryRenderedFeatures(event.point, { layers: existingTrainLayers })
          .length > 0
      ) {
        return;
      }

      const name = event.features?.[0]?.properties?.name as string | undefined;
      if (!name) return;

      const station = stationsByNameRef.current.get(name);
      if (station) onStationToggle(station);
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
  }, [map, onStationToggle]);

  return null;
});
