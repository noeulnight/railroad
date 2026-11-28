import { useCallback, useMemo } from "react";
import { useTrainDashboard } from "@/entities/train/model/trainDashboardContext";
import type { Train } from "@/entities/train/model/types";
import { useTrainSelection } from "@/pages/live-map/model/trainSelectionContext";
import { normalizeTrainType } from "@/shared/lib/utils";

export function useSelectedMapEntity() {
  const data = useTrainDashboard();
  const {
    selectedTrainId,
    selectedTrainType,
    selectedStationName,
    selectTrain,
    selectStation,
    clearSelectedTrain,
    clearSelectedStation,
  } = useTrainSelection();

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

  const handleTrainSelect = useCallback(
    (train: Pick<Train, "id" | "type">) => {
      selectTrain(train, true);
    },
    [selectTrain],
  );

  const handleStationSelect = useCallback(
    (stationName: string) => {
      selectStation(stationName);
    },
    [selectStation],
  );

  return {
    trains: data.trains,
    selectedTrain,
    selectedStation,
    hasSelection: selectedTrain !== undefined || selectedStation !== undefined,
    handleTrainSelect,
    handleStationSelect,
    clearSelectedTrain,
    clearSelectedStation,
  };
}
