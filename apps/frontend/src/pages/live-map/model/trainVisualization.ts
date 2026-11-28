import type { Train } from "@/entities/train/model/types";
import { getTrainPrimaryColor } from "@/shared/lib/utils";

export type TrainVisualizationMode = "type" | "delay" | "speed";

export type TrainSortBy = "default" | "delay-desc" | "speed-desc" | "id-asc";

export type TrainFilters = {
  query: string;
  types: string[];
  direction: "all" | Train["direction"];
  delayedOnly: boolean;
  sortBy: TrainSortBy;
};

export const DEFAULT_TRAIN_FILTERS: TrainFilters = {
  query: "",
  types: [],
  direction: "all",
  delayedOnly: false,
  sortBy: "default",
};

function matchesTrainQuery(train: Train, rawQuery: string) {
  const query = rawQuery.trim().toLowerCase();
  if (!query) return true;

  const compactQuery = query.replaceAll(/[\s#-]+/g, "");
  const trainLabel = `${train.type}#${train.id}`.toLowerCase();
  const compactLabel = trainLabel.replaceAll(/[\s#-]+/g, "");
  if (
    train.id.toLowerCase().includes(query) ||
    train.type.toLowerCase().includes(query) ||
    trainLabel.includes(query) ||
    compactLabel.includes(compactQuery)
  ) {
    return true;
  }

  const stationNames = [
    train.currentStation?.name,
    train.nextStation?.name,
    train.departure.station?.name,
    train.arrival.stations?.name,
  ];

  return stationNames.some((name) => name?.toLowerCase().includes(query));
}

export function matchesTrainFilters(train: Train, filters: TrainFilters) {
  return (
    matchesTrainQuery(train, filters.query) &&
    (filters.types.length === 0 || filters.types.includes(train.type)) &&
    (filters.direction === "all" || train.direction === filters.direction) &&
    (!filters.delayedOnly || train.delay > 0)
  );
}

function compareTrainDefault(a: Train, b: Train) {
  const typeOrder = a.type.localeCompare(b.type, "ko-KR", {
    numeric: true,
  });

  if (typeOrder !== 0) {
    return typeOrder;
  }

  return a.id.localeCompare(b.id, "ko-KR", { numeric: true });
}

export function sortTrains(trains: Train[], sortBy: TrainSortBy): Train[] {
  return [...trains].sort((a, b) => {
    switch (sortBy) {
      case "delay-desc": {
        if (b.delay !== a.delay) {
          return b.delay - a.delay;
        }
        return compareTrainDefault(a, b);
      }
      case "speed-desc": {
        const speedA = a.speedKmh ?? -1;
        const speedB = b.speedKmh ?? -1;
        if (speedB !== speedA) {
          return speedB - speedA;
        }
        return compareTrainDefault(a, b);
      }
      case "id-asc": {
        const idOrder = a.id.localeCompare(b.id, "ko-KR", { numeric: true });
        if (idOrder !== 0) {
          return idOrder;
        }
        return a.type.localeCompare(b.type, "ko-KR", { numeric: true });
      }
      case "default":
      default:
        return compareTrainDefault(a, b);
    }
  });
}

export function getTrainVisualizationColor(
  train: Train,
  mode: TrainVisualizationMode,
) {
  if (mode === "delay") {
    if (train.delay <= 0) return "#16a34a";
    if (train.delay < 5) return "#eab308";
    if (train.delay < 10) return "#f97316";
    return "#dc2626";
  }

  if (mode === "speed") {
    if (train.speedKmh === null) return "#64748b";
    if (train.speedKmh < 5) return "#64748b";
    if (train.speedKmh < 80) return "#0ea5e9";
    if (train.speedKmh < 180) return "#2563eb";
    return "#7c3aed";
  }

  return getTrainPrimaryColor(train.type);
}
