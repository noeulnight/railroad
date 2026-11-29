import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { stationQueries } from "@/entities/station/model/stationQueries";
import { getTrainEventsUrl } from "@/entities/train/api/trainApi";
import { subscribeTrainEvents } from "@/entities/train/api/trainEventStream";
import { applyTrainDeltas } from "./applyTrainDeltas";
import { shouldShowStation } from "@/shared/lib/utils";
import type {
  DashboardData,
  Train,
  TrainStreamDelta,
} from "./types";

function getStationZoomTier(zoom: number) {
  if (zoom >= 12) return 12;
  if (zoom >= 10) return 10;
  if (zoom >= 9) return 9;
  return 8;
}

export function useDashboardData(): DashboardData {
  const [trains, setTrains] = useState<Record<string, Train>>({});
  const [connectionState, setConnectionState] = useState<
    "connecting" | "live" | "reconnecting"
  >("connecting");
  const [lastPolledAt, setLastPolledAt] = useState<string>();
  const [errorMessage, setErrorMessage] = useState<string>();
  const [zoomLevel, setZoomLevelState] = useState(8);
  const stationsQuery = useQuery(stationQueries.list());

  const setZoomLevel = useCallback((nextZoom: number) => {
    const nextTier = getStationZoomTier(nextZoom);
    setZoomLevelState((current) => (current === nextTier ? current : nextTier));
  }, []);

  useEffect(() => {
    const pendingDeltas: TrainStreamDelta[] = [];
    let flushTimer: ReturnType<typeof setTimeout> | undefined;
    const clearPendingDeltas = () => {
      if (flushTimer !== undefined) clearTimeout(flushTimer);
      flushTimer = undefined;
      pendingDeltas.length = 0;
    };
    const flushDeltas = () => {
      flushTimer = undefined;
      const deltas = pendingDeltas.splice(0);
      setTrains((current) => applyTrainDeltas(current, deltas));
      setLastPolledAt(deltas.at(-1)?.data.polledAt);
      setConnectionState("live");
    };

    return subscribeTrainEvents(getTrainEventsUrl(), {
      onConnecting: () => {
        setConnectionState("connecting");
        setErrorMessage(undefined);
      },
      onReset: clearPendingDeltas,
      onSnapshot: (data) => {
        clearPendingDeltas();
        setTrains(Object.fromEntries(data.trains.map((train) => [train.id, train])));
        setLastPolledAt(data.polledAt);
        setConnectionState("live");
        setErrorMessage(undefined);
      },
      onDelta: (delta) => {
        pendingDeltas.push(delta);
        if (flushTimer !== undefined) clearTimeout(flushTimer);
        flushTimer = setTimeout(flushDeltas, 16);
      },
      onOpen: () => setErrorMessage(undefined),
      onError: () => {
        setConnectionState("reconnecting");
        setErrorMessage("실시간 연결이 끊어져 재연결을 시도 중입니다.");
      },
    });
  }, []);

  const trainList = useMemo(() => Object.values(trains), [trains]);
  const stations = useMemo(
    () => (stationsQuery.data ?? []).filter((station) => station.geometry),
    [stationsQuery.data],
  );
  const visibleStations = useMemo(
    () =>
      stations.filter((station) => shouldShowStation(zoomLevel, station.grade)),
    [stations, zoomLevel],
  );
  const stationError = stationsQuery.isError
    ? "역 정보를 불러오지 못했습니다."
    : undefined;

  return useMemo(
    () => ({
      connectionState,
      errorMessage,
      lastPolledAt,
      stationError,
      stations,
      trains: trainList,
      visibleStations,
      zoomLevel,
      setZoomLevel,
    }),
    [
      connectionState,
      errorMessage,
      lastPolledAt,
      setZoomLevel,
      stationError,
      stations,
      trainList,
      visibleStations,
      zoomLevel,
    ],
  );
}
