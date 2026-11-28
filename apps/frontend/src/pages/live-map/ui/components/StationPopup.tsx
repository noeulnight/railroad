import { memo, useMemo, useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, MapPin, PanelRight, X } from "lucide-react";
import type { Station } from "@/entities/station/model/types";
import { trainQueries } from "@/entities/train/model/trainQueries";
import type { Train } from "@/entities/train/model/types";
import {
  cn,
  formatDateTime,
  formatDelay,
  formatTrainRoute,
  getScheduleDate,
  getTrainImageSrc,
} from "@/shared/lib/utils";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { ScrollArea } from "@/shared/ui/scroll-area";
import { Tabs, TabsList, TabsTrigger } from "@/shared/ui/tabs";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/ui/tooltip";

export const StationPopup = memo(function StationPopup(props: {
  station: Station;
  trains: Train[];
  onCollapse?: () => void;
  onClose: () => void;
  onTrainSelect: (train: Train) => void;
}) {
  const [mode, setMode] = useState<"arrival" | "departure">("arrival");
  const stationTrains = useMemo(
    () =>
      props.trains.filter(
        (train) =>
          train.nextStation?.name === props.station.name ||
          train.currentStation?.name === props.station.name,
      ),
    [props.station.name, props.trains],
  );
  const scheduleQueries = useQueries({
    queries: stationTrains.map((train) =>
      trainQueries.schedule(train.id, getScheduleDate(train)),
    ),
  });
  const { arrivals, departures } = useMemo(() => {
    const services = stationTrains.map((train, index) => {
      const schedule = scheduleQueries[index]?.data?.find(
        (item) => item.station.name === props.station.name,
      );
      const delay = schedule?.delay || train.delay;
      const addDelay = (scheduledAt?: string) =>
        scheduledAt
          ? new Date(
              Date.parse(scheduledAt) + Math.max(delay, 0) * 60_000,
            ).toISOString()
          : undefined;

      return {
        train,
        delay,
        arrivalAt: addDelay(schedule?.arrivalTime ?? schedule?.date),
        departureAt: addDelay(schedule?.departureTime ?? schedule?.date),
        loading: scheduleQueries[index]?.isPending ?? false,
      };
    });

    return {
      arrivals: services
        .filter(({ train }) => train.nextStation?.name === props.station.name)
        .map((service) => ({ ...service, expectedAt: service.arrivalAt }))
        .sort(
          (a, b) =>
            Date.parse(a.expectedAt ?? "9999-12-31") -
            Date.parse(b.expectedAt ?? "9999-12-31"),
        ),
      departures: services
        .filter(
          ({ train }) => train.currentStation?.name === props.station.name,
        )
        .map((service) => ({ ...service, expectedAt: service.departureAt }))
        .sort(
          (a, b) =>
            Date.parse(a.expectedAt ?? "9999-12-31") -
            Date.parse(b.expectedAt ?? "9999-12-31"),
        ),
    };
  }, [props.station.name, scheduleQueries, stationTrains]);
  const displayedServices = mode === "arrival" ? arrivals : departures;
  const trainTypes = [
    ...new Set(displayedServices.map(({ train }) => train.type)),
  ];

  return (
    <div className="flex h-full min-w-0 flex-col overflow-hidden bg-sidebar text-sidebar-foreground">
      <div className="flex flex-col gap-2 px-3 pt-3 md:pt-4">
        <div className="relative flex min-h-8 items-center justify-center">
          {props.onCollapse ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="상세 정보 접기"
                  className="absolute left-0 hidden cursor-pointer text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground md:inline-flex"
                  onClick={props.onCollapse}
                >
                  <PanelRight className="size-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="left">상세 정보 접기</TooltipContent>
            </Tooltip>
          ) : null}
          <span className="text-xs font-semibold tracking-wide text-sidebar-foreground/65">
            역 상세
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="역 정보 닫기"
            className="absolute right-0 cursor-pointer text-sidebar-foreground/65 hover:bg-sidebar-accent hover:text-sidebar-foreground md:hidden"
            onClick={props.onClose}
          >
            <X className="size-4" />
          </Button>
        </div>

        <Card className="w-full min-w-0 flex-row items-center gap-2.5 rounded-lg border-0 bg-sidebar-accent p-2.5 text-sidebar-accent-foreground shadow-none">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-blue-600 text-white">
            <MapPin className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[15px] font-semibold tracking-tight">
              {props.station.name}역
            </div>
            <div className="mt-0.5 text-xs text-sidebar-foreground/60">
              도착 {arrivals.length}대 · 출발 {departures.length}대
            </div>
          </div>
        </Card>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-2 px-3 pt-2.5 pb-3">
        <Tabs
          value={mode}
          onValueChange={(value) => setMode(value as "arrival" | "departure")}
        >
          <TabsList className="grid h-9 w-full grid-cols-2 rounded-lg bg-sidebar-accent p-1">
            <TabsTrigger
              value="arrival"
              className="h-full cursor-pointer rounded-md text-xs font-semibold text-sidebar-foreground/65 data-[state=active]:border-transparent data-[state=active]:bg-sidebar data-[state=active]:text-sidebar-foreground dark:data-[state=active]:border-transparent dark:data-[state=active]:bg-sidebar dark:data-[state=active]:text-sidebar-foreground"
            >
              도착 예정 {arrivals.length}
            </TabsTrigger>
            <TabsTrigger
              value="departure"
              className="h-full cursor-pointer rounded-md text-xs font-semibold text-sidebar-foreground/65 data-[state=active]:border-transparent data-[state=active]:bg-sidebar data-[state=active]:text-sidebar-foreground dark:data-[state=active]:border-transparent dark:data-[state=active]:bg-sidebar dark:data-[state=active]:text-sidebar-foreground"
            >
              출발 열차 {departures.length}
            </TabsTrigger>
          </TabsList>
        </Tabs>

        {trainTypes.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {trainTypes.map((type) => (
              <Badge
                key={type}
                variant="secondary"
                className="rounded-full bg-sidebar-accent px-2 py-0.5 text-[10px] font-semibold text-sidebar-foreground/75 hover:bg-sidebar-accent"
              >
                {type}
              </Badge>
            ))}
          </div>
        ) : null}

        <div className="text-xs font-semibold text-sidebar-foreground/60">
          {mode === "arrival" ? "도착 예정" : "출발 예정 및 최근 출발"}
        </div>

        <ScrollArea className="min-h-0 w-full flex-1">
          <div className="space-y-1.5">
            {displayedServices.length === 0 ? (
              <Card className="border-0 bg-sidebar-accent px-3 py-8 text-center text-sm text-sidebar-foreground/65 shadow-none">
                {mode === "arrival"
                  ? "현재 접근 중인 열차가 없습니다."
                  : "현재 출발 열차가 없습니다."}
              </Card>
            ) : (
              displayedServices.map(
                ({ train, delay, expectedAt, loading }) => (
                  <Button
                    key={train.id}
                    type="button"
                    variant="ghost"
                    className="flex h-auto w-full cursor-pointer items-center justify-start gap-2 rounded-lg bg-sidebar-accent px-2.5 py-2 text-left font-normal hover:bg-sidebar-accent/70"
                    onClick={() => props.onTrainSelect(train)}
                  >
                    <img
                      alt=""
                      className="size-8 shrink-0 -scale-x-100 object-contain"
                      src={getTrainImageSrc(train.type)}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1 text-xs font-semibold text-sidebar-foreground">
                        {train.direction === "UP" ? (
                          <ArrowUp className="size-3 text-blue-500" />
                        ) : (
                          <ArrowDown className="size-3 text-red-500" />
                        )}
                        <span className="truncate">
                          {train.type}#{train.id}
                        </span>
                      </span>
                      <span className="mt-0.5 block truncate text-[10px] text-sidebar-foreground/55">
                        {formatTrainRoute(train)}
                      </span>
                    </span>
                    <span className="shrink-0 text-right tabular-nums">
                      <span className="block text-xs font-semibold text-sidebar-foreground">
                        {loading ? "확인 중" : formatDateTime(expectedAt)}
                      </span>
                      <span
                        className={cn(
                          "block text-[10px] text-sidebar-foreground/55",
                          delay > 0 && "font-semibold text-red-500",
                        )}
                      >
                        {formatDelay(delay)}
                      </span>
                    </span>
                  </Button>
                ),
              )
            )}
          </div>
        </ScrollArea>
      </div>
    </div>
  );
});
