import { createContext, useContext } from "react";
import type { Train } from "@/entities/train/model/types";

export type TrainSelectionContextValue = {
  selectedTrainId?: string;
  selectedTrainType?: string;
  selectedStationName?: string;
  isFollowingTrain: boolean;
  isDetailOpen: boolean;
  focusRequestId: number;
  selectTrain: (train: Pick<Train, "id" | "type">, follow?: boolean) => void;
  setFollowingTrain: (following: boolean) => void;
  setDetailOpen: (open: boolean) => void;
  toggleDetailOpen: () => void;
  selectStation: (stationName: string, options?: { toggle?: boolean }) => void;
  clearSelectedTrain: () => void;
  clearSelectedStation: () => void;
};

export const TrainSelectionContext = createContext<TrainSelectionContextValue>({
  isFollowingTrain: false,
  isDetailOpen: true,
  focusRequestId: 0,
  selectTrain: () => {},
  setFollowingTrain: () => {},
  setDetailOpen: () => {},
  toggleDetailOpen: () => {},
  selectStation: () => {},
  clearSelectedTrain: () => {},
  clearSelectedStation: () => {},
});

export function useTrainSelection() {
  return useContext(TrainSelectionContext);
}
