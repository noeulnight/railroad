import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { stationQueries } from "@/entities/station/model/stationQueries";
import { getTrainEventsUrl } from "@/entities/train/api/trainApi";
import { shouldShowStation } from "@/shared/lib/utils";
import type {
  DashboardData,
  Train,
  TrainCreatedEventData,
  TrainRemovedEventData,
  TrainSnapshotEventData,
  TrainUpdatedEventData,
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
    const eventSource = new EventSource(getTrainEventsUrl());
    const pendingDeltas: Array<
      | { train: Train; polledAt: string }
      | { id: string; polledAt: string }
    > = [];
    let flushTimer: ReturnType<typeof setTimeout> | undefined;
    const flushDeltas = () => {
      flushTimer = undefined;
      const deltas = pendingDeltas.splice(0);
      const polledAt = deltas.at(-1)?.polledAt;

      setTrains((current) => {
        const next = { ...current };

        for (const delta of deltas) {
          if ("train" in delta) next[delta.train.id] = delta.train;
          else delete next[delta.id];
        }

        return next;
      });

      setLastPolledAt(polledAt);
      setConnectionState("live");
    };
    const enqueueDelta = (delta: (typeof pendingDeltas)[number]) => {
      pendingDeltas.push(delta);
      if (flushTimer !== undefined) clearTimeout(flushTimer);
      flushTimer = setTimeout(flushDeltas, 16);
    };

    const handleSnapshot = (event: MessageEvent<string>) => {
      const data = JSON.parse(event.data) as TrainSnapshotEventData;
      if (flushTimer !== undefined) clearTimeout(flushTimer);
      flushTimer = undefined;
      pendingDeltas.length = 0;
      const nextTrains = Object.fromEntries(
        data.trains.map((train) => [train.id, train]),
      );

      setTrains(nextTrains);
      setLastPolledAt(data.polledAt);
      setConnectionState("live");
      setErrorMessage(undefined);
    };

    const handleCreated = (event: MessageEvent<string>) => {
      const data = JSON.parse(event.data) as TrainCreatedEventData;
      enqueueDelta(data);
    };

    const handleUpdated = (event: MessageEvent<string>) => {
      const data = JSON.parse(event.data) as TrainUpdatedEventData;
      enqueueDelta(data);
    };

    const handleRemoved = (event: MessageEvent<string>) => {
      const data = JSON.parse(event.data) as TrainRemovedEventData;
      enqueueDelta(data);
    };

    const handleOpen = () => {
      setConnectionState("live");
      setErrorMessage(undefined);
    };

    const handleError = () => {
      setConnectionState("reconnecting");
      setErrorMessage("SSE 연결이 끊어져 재연결을 시도 중입니다.");
    };

    eventSource.addEventListener("snapshot", handleSnapshot as EventListener);
    eventSource.addEventListener("created", handleCreated as EventListener);
    eventSource.addEventListener("updated", handleUpdated as EventListener);
    eventSource.addEventListener("removed", handleRemoved as EventListener);
    eventSource.onopen = handleOpen;
    eventSource.onerror = handleError;

    return () => {
      if (flushTimer !== undefined) clearTimeout(flushTimer);
      eventSource.removeEventListener(
        "snapshot",
        handleSnapshot as EventListener,
      );
      eventSource.removeEventListener(
        "created",
        handleCreated as EventListener,
      );
      eventSource.removeEventListener(
        "updated",
        handleUpdated as EventListener,
      );
      eventSource.removeEventListener(
        "removed",
        handleRemoved as EventListener,
      );
      eventSource.close();
    };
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
