import { memo, useEffect, useMemo, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowRight, ArrowUp, PanelRight, X } from "lucide-react";
import { trainQueries } from "@/entities/train/model/trainQueries";
import {
  cn,
  formatDateTime,
  formatDelayedArrival,
  formatDelay,
  formatDirectionLabel,
  formatScheduleMeta,
  formatScheduleTime,
  formatTrainSpeed,
  formatTrainRoute,
  getEffectiveScheduleDelay,
  getScheduleDate,
  getTrainImageSrc,
} from "@/shared/lib/utils";
import type {
  DashboardData,
  TrainScheduleItem,
} from "@/entities/train/model/types";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { ScrollArea } from "@/shared/ui/scroll-area";
import { Skeleton } from "@/shared/ui/skeleton";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/ui/tooltip";

export const TrainPopup = memo(function TrainPopup(props: {
  train: DashboardData["trains"][number];
  onStationSelect?: (stationName: string) => void;
  onCollapse?: () => void;
  onClose?: () => void;
}) {
  const { train, onStationSelect, onCollapse, onClose } = props;
  const scheduleQuery = useQuery(
    trainQueries.schedule(train.id, getScheduleDate(train)),
  );
  const scheduleItems = useMemo(
    () => scheduleQuery.data ?? [],
    [scheduleQuery.data],
  );
  const currentStationName = train.currentStation?.name;
  const currentStationIndex = useMemo(
    () =>
      currentStationName
        ? scheduleItems.findIndex(
            (item) => item.station.name === currentStationName,
          )
        : -1,
    [currentStationName, scheduleItems],
  );
  const isAtTerminus =
    (currentStationIndex >= 0 &&
      currentStationIndex === scheduleItems.length - 1) ||
    Boolean(
      currentStationName &&
        train.arrival.stations?.name &&
        currentStationName === train.arrival.stations.name &&
        !train.nextStation?.name,
    );
  const derivedNextScheduleItem =
    currentStationIndex >= 0 && currentStationIndex < scheduleItems.length - 1
      ? scheduleItems[currentStationIndex + 1]
      : undefined;
  const resolvedNextStationName =
    train.nextStation?.name ?? derivedNextScheduleItem?.station.name;
  const isMovingBetweenStations =
    !isAtTerminus &&
    currentStationIndex >= 0 &&
    currentStationIndex < scheduleItems.length - 1 &&
    (train.speedKmh !== null
      ? train.speedKmh > 0
      : Boolean(train.nextStation?.name));
  const routeSummary =
    train.departure.station?.name && train.arrival.stations?.name
      ? `${train.departure.station.name} → ${train.arrival.stations.name}`
      : (train.departure.station?.name ??
        train.arrival.stations?.name ??
        formatTrainRoute(train));
  const scheduleSpan = `${formatDateTime(train.departure.date)} → ${formatDelayedArrival(train.arrival.date, train.delay)}`;

  return (
    <div className="relative flex h-full min-w-0 flex-col overflow-hidden bg-sidebar text-sidebar-foreground">
      <div className="flex min-h-0 flex-1 flex-col gap-2.5 px-3 pt-3 pb-0 md:px-3 md:pt-4 md:pb-3">
        <div className="relative flex min-h-8 items-center justify-center">
          {onCollapse ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="상세 정보 접기"
                  className="absolute left-0 hidden cursor-pointer text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground md:inline-flex"
                  onClick={onCollapse}
                >
                  <PanelRight className="size-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="left">상세 정보 접기</TooltipContent>
            </Tooltip>
          ) : null}
          <span className="text-xs font-semibold tracking-wide text-sidebar-foreground/65">
            열차 상세
          </span>
          {onClose ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="열차 정보 닫기"
              className="absolute right-0 cursor-pointer text-sidebar-foreground/65 hover:bg-sidebar-accent hover:text-sidebar-foreground md:hidden"
              onClick={onClose}
            >
              <X className="size-4" />
            </Button>
          ) : null}
        </div>

        <Card className="w-full min-w-0 flex-row items-start gap-2.5 rounded-lg border-0 bg-sidebar-accent p-2.5 text-sidebar-accent-foreground shadow-none">
          <span
            aria-hidden="true"
            className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-tl-sm"
          >
            <img
              alt=""
              className="h-full w-full -scale-x-100 object-contain"
              src={getTrainImageSrc(train.type)}
            />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center justify-between gap-2">
              <div className="min-w-0 truncate text-[15px] font-semibold tracking-tight">
                {train.type}#{train.id}
              </div>
              <Badge
                variant={train.delay > 0 ? "destructive" : "secondary"}
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums shadow-none",
                  train.delay > 0
                    ? "bg-red-500/15 text-red-500 hover:bg-red-500/15"
                    : "bg-sidebar/60 text-sidebar-foreground/65 hover:bg-sidebar/60",
                )}
              >
                {formatDelay(train.delay)}
              </Badge>
            </div>
            <div className="mt-1 flex min-w-0 items-center gap-1 text-xs text-sidebar-foreground/65">
              {train.direction === "UP" ? (
                <ArrowUp className="size-3 shrink-0 text-blue-500" />
              ) : (
                <ArrowDown className="size-3 shrink-0 text-red-500" />
              )}
              <span>{formatDirectionLabel(train.direction)}</span>
              <span className="text-sidebar-foreground/35">·</span>
              <span className="truncate font-medium text-sidebar-foreground/85">
                {routeSummary}
              </span>
            </div>
          </div>
        </Card>

        <div className="grid w-full grid-cols-2 gap-1.5">
          <InfoItem
            label="추정 속도"
            value={formatTrainSpeed(train.speedKmh)}
          />
          <InfoItem
            label="운행 시간"
            value={scheduleSpan}
            subValue={
              train.delay > 0
                ? `정시 도착 ${formatDateTime(train.arrival.date)}`
                : undefined
            }
          />
        </div>

        <div className="flex min-h-0 flex-1 flex-col">
          {scheduleItems.length > 0 ? (
            <div className="mb-1.5 flex items-center justify-between px-0.5 text-[11px] font-medium text-sidebar-foreground/55">
              <span>정차역 시간표</span>
              <span className="tabular-nums">총 {scheduleItems.length}개 역</span>
            </div>
          ) : null}
          <div className="min-h-0 flex-1">
            <ScheduleTab
              items={scheduleItems}
              loading={scheduleQuery.isPending}
              errorMessage={
                scheduleQuery.isError
                  ? "시간표를 불러오지 못했습니다."
                  : undefined
              }
              currentStation={currentStationName}
              currentStationIndex={currentStationIndex}
              nextStation={resolvedNextStationName}
              isMovingBetweenStations={isMovingBetweenStations}
              speedKmh={train.speedKmh}
              trainDelay={train.delay}
              onStationSelect={onStationSelect}
            />
          </div>
        </div>
      </div>
    </div>
  );
});

const ScheduleTab = memo(function ScheduleTab(props: {
  items: TrainScheduleItem[];
  currentStation?: string;
  currentStationIndex: number;
  nextStation?: string;
  isMovingBetweenStations: boolean;
  speedKmh: number | null;
  trainDelay: number;
  loading: boolean;
  errorMessage?: string;
  onStationSelect?: (stationName: string) => void;
}) {
  const currentStationRef = useRef<HTMLElement | null>(null);
  const didAutoScrollRef = useRef(false);
  const setCurrentStationNode = (node: HTMLElement | null) => {
    currentStationRef.current = node;
  };

  useEffect(() => {
    const currentStation = currentStationRef.current;
    if (
      didAutoScrollRef.current ||
      props.currentStationIndex <= 0 ||
      !currentStation
    ) {
      return;
    }

    const viewport = currentStation.closest<HTMLElement>(
      '[data-slot="scroll-area-viewport"]',
    );
    if (!viewport?.clientHeight) return;

    didAutoScrollRef.current = true;
    const stationBounds = currentStation.getBoundingClientRect();
    const viewportBounds = viewport.getBoundingClientRect();
    viewport.scrollTo({
      top:
        viewport.scrollTop +
        stationBounds.top -
        viewportBounds.top -
        (viewport.clientHeight - stationBounds.height) / 2,
      behavior: "smooth",
    });
  }, [props.currentStationIndex, props.items.length]);

  if (props.loading) {
    return (
      <div className="space-y-2 py-1">
        {Array.from({ length: 6 }).map((_, index) => (
          <div key={index} className="flex items-center gap-3 px-2 py-1.5">
            <Skeleton className="size-2.5 shrink-0 rounded-full" />
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-3.5 w-24" />
              <Skeleton className="h-3 w-32" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (props.errorMessage) {
    return (
      <Card className="border-0 bg-sidebar-accent px-3 py-6 text-center text-sm text-red-500 shadow-none">
        {props.errorMessage}
      </Card>
    );
  }

  if (props.items.length === 0) {
    return (
      <Card className="border-0 bg-sidebar-accent px-3 py-6 text-center text-sm text-sidebar-foreground/65 shadow-none">
        시간표 데이터가 없습니다.
      </Card>
    );
  }

  return (
    <ScrollArea className="h-full w-full [&_[data-slot=scroll-area-viewport]]:overscroll-y-contain">
      <div className="w-full">
        {props.items.map((item, index) => {
          const effectiveDelay = getEffectiveScheduleDelay(
            item,
            index,
            props.currentStationIndex,
            props.trainDelay,
          );
          const isDelayed = effectiveDelay > 0;
          const isCurrentStation = props.currentStation === item.station.name;
          const isStoppedHere =
            isCurrentStation && !props.isMovingBetweenStations;
          const isPassed =
            props.currentStationIndex >= 0 &&
            (index < props.currentStationIndex ||
              (props.isMovingBetweenStations &&
                index === props.currentStationIndex));
          const isNext =
            !isCurrentStation &&
            ((props.currentStationIndex >= 0 &&
              index === props.currentStationIndex + 1) ||
              props.nextStation === item.station.name);
          const showInTransitAfter =
            props.isMovingBetweenStations &&
            index === props.currentStationIndex;
          const isOrigin = index === 0;
          const isTerminus = index === props.items.length - 1;
          const canSelectStation = Boolean(
            props.onStationSelect && item.station.geometry,
          );
          const arrivalLabel = formatScheduleTime(
            item.arrivalTime,
            effectiveDelay,
          );
          const departureLabel = formatScheduleTime(
            item.departureTime,
            effectiveDelay,
          );
          const topLineClass =
            props.currentStationIndex >= 0 &&
            index === props.currentStationIndex + 1
              ? "bg-blue-500/60"
              : "bg-sidebar-foreground/20";
          const bottomLineClass = isCurrentStation
            ? "bg-blue-500/60"
            : "bg-sidebar-foreground/20";
          const rowClassName = cn(
            "relative flex h-auto w-full items-stretch justify-start gap-3 rounded-lg px-2 py-0 text-left font-normal transition-colors",
            canSelectStation && "cursor-pointer hover:bg-sidebar-accent/55",
            isStoppedHere && "bg-sidebar-accent/80",
          );
          const content = (
            <>
              <div aria-hidden="true" className="relative w-4 shrink-0">
                {!isOrigin ? (
                  <span
                    className={cn(
                      "absolute top-0 left-1/2 h-[18px] w-0.5 -translate-x-1/2",
                      topLineClass,
                    )}
                  />
                ) : null}
                {!isTerminus ? (
                  <span
                    className={cn(
                      "absolute top-[18px] bottom-0 left-1/2 w-0.5 -translate-x-1/2",
                      bottomLineClass,
                    )}
                  />
                ) : null}
                <span
                  className={cn(
                    "absolute top-[13px] left-1/2 z-10 size-2.5 -translate-x-1/2 rounded-full border-2",
                    isStoppedHere
                      ? "border-blue-500 bg-blue-500 shadow-[0_0_0_3px_rgba(59,130,246,0.22)]"
                      : isPassed
                        ? "border-sidebar-foreground/30 bg-sidebar-foreground/30"
                        : isNext
                          ? "border-blue-500 bg-sidebar"
                          : "border-sidebar-foreground/45 bg-sidebar",
                  )}
                />
              </div>
              <div
                className={cn(
                  "min-w-0 flex-1 py-2",
                  isPassed && "opacity-55 transition-opacity hover:opacity-90",
                )}
              >
                <div className="flex items-center justify-between gap-2 leading-5">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="truncate text-[13px] font-semibold text-sidebar-foreground">
                      {item.station.name}
                    </span>
                    {isStoppedHere ? (
                      <Badge
                        variant="secondary"
                        className="h-4 rounded bg-blue-500/15 px-1.5 py-0 text-[10px] font-semibold text-blue-600 hover:bg-blue-500/15 dark:text-blue-400"
                      >
                        정차
                      </Badge>
                    ) : isNext ? (
                      <Badge
                        variant="secondary"
                        className="h-4 rounded bg-sidebar-foreground/10 px-1.5 py-0 text-[10px] font-semibold text-sidebar-foreground/75 hover:bg-sidebar-foreground/10"
                      >
                        다음
                      </Badge>
                    ) : null}
                  </div>
                  <span
                    className={cn(
                      "shrink-0 text-[11px] font-medium tabular-nums text-sidebar-foreground/55",
                      isDelayed && "font-semibold text-red-500",
                    )}
                  >
                    {formatScheduleMeta(
                      index,
                      props.items.length,
                      effectiveDelay,
                    )}
                  </span>
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 text-xs tabular-nums text-sidebar-foreground/65">
                  {isOrigin ? (
                    <span>
                      <span className="text-sidebar-foreground/45">출발 </span>
                      <span className="font-medium text-sidebar-foreground/85">
                        {departureLabel}
                      </span>
                    </span>
                  ) : isTerminus ? (
                    <span>
                      <span className="text-sidebar-foreground/45">도착 </span>
                      <span className="font-medium text-sidebar-foreground/85">
                        {arrivalLabel}
                      </span>
                    </span>
                  ) : (
                    <>
                      <span>{arrivalLabel}</span>
                      <ArrowRight className="size-3 text-sidebar-foreground/40" />
                      <span className="font-medium text-sidebar-foreground/85">
                        {departureLabel}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </>
          );

          const stationRow = canSelectStation ? (
            <Button
              ref={isStoppedHere ? setCurrentStationNode : undefined}
              variant="ghost"
              className={rowClassName}
              onClick={() => props.onStationSelect?.(item.station.name)}
              title={`${item.station.name}역 정보 보기`}
              type="button"
            >
              {content}
            </Button>
          ) : (
            <div
              ref={isStoppedHere ? setCurrentStationNode : undefined}
              className={rowClassName}
            >
              {content}
            </div>
          );

          return (
            <div key={`${item.id}-${index}`} className="w-full">
              {stationRow}
              {showInTransitAfter ? (
                <div
                  ref={setCurrentStationNode}
                  className="relative flex w-full items-stretch gap-3 rounded-lg bg-blue-500/10 px-2"
                >
                  <div aria-hidden="true" className="relative w-4 shrink-0">
                    <span className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-blue-500/60" />
                    <span className="absolute top-1/2 left-1/2 z-10 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-blue-500 bg-blue-500 shadow-[0_0_0_3px_rgba(59,130,246,0.25)]" />
                  </div>
                  <div className="flex min-w-0 flex-1 items-center justify-between gap-2 py-1.5">
                    <Badge
                      variant="secondary"
                      className="h-4.5 rounded bg-blue-500/15 px-1.5 py-0 text-[10px] font-semibold text-blue-600 hover:bg-blue-500/15 dark:text-blue-400"
                    >
                      이동 중
                    </Badge>
                    {props.speedKmh !== null && props.speedKmh > 0 ? (
                      <span className="text-[11px] font-semibold tabular-nums text-blue-600/85 dark:text-blue-400/90">
                        {Math.round(props.speedKmh)} km/h
                      </span>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </ScrollArea>
  );
});

function InfoItem(props: {
  label: string;
  value: string;
  subValue?: string;
  className?: string;
}) {
  return (
    <Card
      className={cn(
        "w-full gap-0 rounded-lg border-0 bg-sidebar-accent px-2.5 py-2 shadow-none",
        props.className,
      )}
    >
      <div className="w-full min-w-0 text-left">
        <div className="text-[11px] font-medium text-sidebar-foreground/55">
          {props.label}
        </div>
        <div className="mt-0.5 truncate text-[13px] font-semibold tabular-nums text-sidebar-foreground">
          {props.value}
        </div>
        {props.subValue ? (
          <div className="mt-0.5 text-[11px] tabular-nums text-sidebar-foreground/50">
            {props.subValue}
          </div>
        ) : null}
      </div>
    </Card>
  );
}
