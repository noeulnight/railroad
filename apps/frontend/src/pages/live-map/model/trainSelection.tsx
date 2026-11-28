import {
  useCallback,
  useMemo,
  useState,
  type PropsWithChildren,
} from "react";
import { useLocation, useNavigate } from "react-router-dom";
import type { Train } from "@/entities/train/model/types";
import { TrainSelectionContext } from "@/pages/live-map/model/trainSelectionContext";
import { normalizeTrainType } from "@/shared/lib/utils";

export function TrainSelectionProvider(props: PropsWithChildren) {
  const [manualSelectedTrain, setManualSelectedTrain] =
    useState<Pick<Train, "id" | "type">>();
  const [followPaused, setFollowPaused] = useState(false);
  const [isDetailOpen, setIsDetailOpen] = useState(true);
  const [focusRequestId, setFocusRequestId] = useState(0);
  const location = useLocation();
  const navigate = useNavigate();
  const urlTrainSelection = useMemo(() => {
    if (location.pathname !== "/map") {
      return undefined;
    }

    const searchParams = new URLSearchParams(location.search);
    const type = normalizeTrainType(searchParams.get("type"));
    const id = searchParams.get("id")?.trim();

    return type && id ? { type, id } : undefined;
  }, [location.pathname, location.search]);
  const selectedTrainId =
    urlTrainSelection?.id ??
    (urlTrainSelection ? undefined : manualSelectedTrain?.id);
  const selectedTrainType =
    urlTrainSelection?.type ??
    (urlTrainSelection
      ? undefined
      : normalizeTrainType(manualSelectedTrain?.type));
  const selectedStationName =
    location.pathname === "/map" && !selectedTrainId
      ? new URLSearchParams(location.search).get("station")?.trim() || undefined
      : undefined;
  const isFollowingTrain = Boolean(selectedTrainId) && !followPaused;

  const updateTrainSearchParams = useCallback(
    (train?: Pick<Train, "id" | "type">) => {
      const nextParams = new URLSearchParams(location.search);

      if (!train) {
        nextParams.delete("type");
        nextParams.delete("id");
      } else {
        nextParams.delete("station");
        nextParams.set("type", normalizeTrainType(train.type) ?? train.type);
        nextParams.set("id", train.id);
      }

      const search = nextParams.toString();

      navigate(
        {
          pathname: train ? "/map" : location.pathname,
          search: search ? `?${search}` : "",
          hash: location.hash,
        },
        { replace: true },
      );
    },
    [location.hash, location.pathname, location.search, navigate],
  );

  const selectTrain = useCallback(
    (train: Pick<Train, "id" | "type">, follow = true) => {
      setManualSelectedTrain(train);
      setFollowPaused(!follow);
      setIsDetailOpen(true);
      if (follow) {
        setFocusRequestId((current) => current + 1);
      }
      updateTrainSearchParams(train);
    },
    [updateTrainSearchParams],
  );

  const setFollowingTrain = useCallback((following: boolean) => {
    setFollowPaused(!following);
    if (following) {
      setFocusRequestId((current) => current + 1);
    }
  }, []);

  const toggleDetailOpen = useCallback(() => {
    setIsDetailOpen((current) => !current);
  }, []);

  const clearSelectedTrain = useCallback(() => {
    setManualSelectedTrain(undefined);
    setFollowPaused(false);
    setIsDetailOpen(true);
    updateTrainSearchParams(undefined);
  }, [updateTrainSearchParams]);

  const selectStation = useCallback(
    (stationName: string, options?: { toggle?: boolean }) => {
      setManualSelectedTrain(undefined);
      setFollowPaused(false);
      const nextParams = new URLSearchParams(location.search);
      const shouldToggleOff =
        Boolean(options?.toggle) && selectedStationName === stationName;

      nextParams.delete("type");
      nextParams.delete("id");
      if (shouldToggleOff) {
        nextParams.delete("station");
      } else {
        nextParams.set("station", stationName);
        setIsDetailOpen(true);
        setFocusRequestId((current) => current + 1);
      }

      const search = nextParams.toString();
      navigate({ pathname: "/map", search: search ? `?${search}` : "" }, {
        replace: true,
      });
    },
    [location.search, navigate, selectedStationName],
  );

  const clearSelectedStation = useCallback(() => {
    setIsDetailOpen(true);
    const nextParams = new URLSearchParams(location.search);
    nextParams.delete("station");
    const search = nextParams.toString();

    navigate({ pathname: location.pathname, search: search ? `?${search}` : "" }, {
      replace: true,
    });
  }, [location.pathname, location.search, navigate]);

  const value = useMemo(
    () => ({
      selectedTrainId,
      selectedTrainType,
      selectedStationName,
      isFollowingTrain,
      isDetailOpen,
      focusRequestId,
      selectTrain,
      setFollowingTrain,
      setDetailOpen: setIsDetailOpen,
      toggleDetailOpen,
      selectStation,
      clearSelectedTrain,
      clearSelectedStation,
    }),
    [
      clearSelectedStation,
      clearSelectedTrain,
      focusRequestId,
      isDetailOpen,
      isFollowingTrain,
      selectStation,
      selectTrain,
      selectedStationName,
      selectedTrainId,
      selectedTrainType,
      setFollowingTrain,
      toggleDetailOpen,
    ],
  );

  return (
    <TrainSelectionContext.Provider value={value}>
      {props.children}
    </TrainSelectionContext.Provider>
  );
}
