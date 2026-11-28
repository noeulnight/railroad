import { memo, useMemo } from "react";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Clock,
  MapPin,
  Moon,
  Search,
  Sun,
  X,
} from "lucide-react";
import {
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInput,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarTrigger,
} from "@/shared/ui/sidebar";
import { Button } from "@/shared/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/ui/tooltip";
import {
  cn,
  formatDateTime,
  formatDelay,
  formatTrainRoute,
  getTrainImageSrc,
  getTrainRouteStations,
} from "@/shared/lib/utils";
import { useThemeControl } from "@/app/model/themeContext";
import { useTrainDashboard } from "@/entities/train/model/trainDashboardContext";
import type { Train } from "@/entities/train/model/types";
import { useTrainSelection } from "@/pages/live-map/model/trainSelectionContext";
import { useTrainFilter } from "@/pages/live-map/model/trainFilterContext";
import {
  matchesTrainFilters,
  sortTrains,
} from "@/pages/live-map/model/trainVisualization";
import { TrainSidebarFilters } from "@/app/components/TrainSidebarFilters";

export function TrainSidebar() {
  const { theme, toggleTheme } = useThemeControl();
  const data = useTrainDashboard();
  const { filters, setFilters } = useTrainFilter();
  const { selectedTrainId, selectedStationName, selectTrain, selectStation } =
    useTrainSelection();
  const trimmedQuery = filters.query.trim();
  const sortedTrains = useMemo(
    () =>
      sortTrains(
        data.trains.filter((train) => matchesTrainFilters(train, filters)),
        filters.sortBy,
      ),
    [data.trains, filters],
  );
  const matchedStations = useMemo(() => {
    if (!trimmedQuery) return [];
    const normalized = trimmedQuery.toLowerCase();

    return data.stations
      .filter((station) => station.name.toLowerCase().includes(normalized))
      .sort((a, b) => {
        const aStarts = a.name.toLowerCase().startsWith(normalized) ? 0 : 1;
        const bStarts = b.name.toLowerCase().startsWith(normalized) ? 0 : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
        return (a.grade ?? 9) - (b.grade ?? 9);
      })
      .slice(0, 4);
  }, [data.stations, trimmedQuery]);

  return (
    <>
      <SidebarHeader className="px-2 pt-2 pb-2 group-data-[collapsible=icon]:p-2">
        <div className="relative flex min-h-8 items-center justify-center">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="absolute left-0 text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-foreground group-data-[collapsible=icon]:hidden"
                onClick={toggleTheme}
                aria-label={
                  theme === "dark" ? "라이트 모드로 전환" : "다크 모드로 전환"
                }
              >
                {theme === "dark" ? (
                  <Sun className="size-4" />
                ) : (
                  <Moon className="size-4" />
                )}
              </Button>
            </TooltipTrigger>
            <TooltipContent side="right">
              {theme === "dark" ? "라이트 모드" : "다크 모드"}
            </TooltipContent>
          </Tooltip>
          <span className="block truncate px-10 text-center font-space-grotesk text-lg font-semibold text-sidebar-foreground group-data-[collapsible=icon]:hidden">
            RAILROAD
          </span>
          <Tooltip>
            <TooltipTrigger asChild>
              <SidebarTrigger className="absolute right-0 hidden size-8 md:inline-flex group-data-[collapsible=icon]:static" />
            </TooltipTrigger>
            <TooltipContent side="right">열차 목록 접기/펼치기</TooltipContent>
          </Tooltip>
        </div>
        <div className="mt-2 group-data-[collapsible=icon]:hidden">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-sidebar-foreground/50" />
            <SidebarInput
              aria-label="열차 번호 또는 역 검색"
              className="h-8 border-sidebar-border bg-sidebar-accent pr-7 pl-8 text-xs text-sidebar-foreground placeholder:text-sidebar-foreground/45 focus-visible:border-sidebar-ring focus-visible:ring-0"
              onChange={(event) =>
                setFilters({ ...filters, query: event.target.value })
              }
              placeholder="열차 번호, 역 검색..."
              type="text"
              value={filters.query}
            />
            {filters.query ? (
              <Button
                aria-label="검색어 지우기"
                className="absolute top-1/2 right-1 size-6 -translate-y-1/2 text-sidebar-foreground/55 hover:bg-sidebar hover:text-sidebar-foreground"
                onClick={() => setFilters({ ...filters, query: "" })}
                size="icon-xs"
                type="button"
                variant="ghost"
              >
                <X className="size-3" />
              </Button>
            ) : null}
          </div>
          <TrainSidebarFilters
            trains={data.trains}
            visibleTrainCount={sortedTrains.length}
          />
        </div>
      </SidebarHeader>

      <SidebarContent className="scrollbar-modern">
        {matchedStations.length > 0 ? (
          <SidebarGroup className="pb-0 group-data-[collapsible=icon]:hidden">
            <SidebarGroupLabel className="h-6 px-2 text-[10px] font-semibold">
              역 바로가기
            </SidebarGroupLabel>
            <SidebarGroupContent>
              <div className="flex flex-wrap gap-1 px-1">
                {matchedStations.map((station) => {
                  const isSelected = selectedStationName === station.name;
                  return (
                    <Button
                      key={station.name}
                      type="button"
                      size="xs"
                      variant={isSelected ? "default" : "outline"}
                      className={cn(
                        "h-7 gap-1 px-2 text-xs shadow-none",
                        !isSelected &&
                          "border-sidebar-border bg-sidebar-accent text-sidebar-foreground hover:bg-sidebar-accent/70",
                      )}
                      onClick={() => selectStation(station.name)}
                    >
                      <MapPin className="size-3 shrink-0" />
                      <span>{station.name}역</span>
                    </Button>
                  );
                })}
              </div>
            </SidebarGroupContent>
          </SidebarGroup>
        ) : null}

        <SidebarGroup>
          <SidebarGroupContent>
            {sortedTrains.length === 0 ? (
              <div className="mx-1 rounded-md bg-sidebar-accent px-3 py-6 text-center text-xs text-sidebar-foreground/65 group-data-[collapsible=icon]:hidden">
                {data.connectionState === "connecting"
                  ? "열차 정보를 불러오는 중입니다."
                  : data.trains.length > 0
                    ? "검색 또는 필터 조건에 맞는 열차가 없습니다."
                    : "운행중인 열차가 없습니다."}
              </div>
            ) : (
              <SidebarMenu>
                {sortedTrains.map((train) => (
                  <TrainSidebarItem
                    key={train.id}
                    train={train}
                    isActive={train.id === selectedTrainId}
                    onSelect={selectTrain}
                  />
                ))}
              </SidebarMenu>
            )}
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="px-2 pt-2 pb-1 text-xs text-sidebar-foreground/65 group-data-[collapsible=icon]:hidden">
        <div className="flex items-center gap-1 tabular-nums">
          <Clock className="size-3 shrink-0" />
          <span>
            {data.connectionState === "reconnecting"
              ? "재연결 중..."
              : `갱신 ${formatDateTime(data.lastPolledAt)}`}
          </span>
        </div>
      </SidebarFooter>
    </>
  );
}

const TrainSidebarItem = memo(
  function TrainSidebarItem(props: {
    train: Train;
    isActive: boolean;
    onSelect: (train: Pick<Train, "id" | "type">, follow?: boolean) => void;
  }) {
    const { train, isActive, onSelect } = props;
    const speedLabel =
      train.speedKmh === null
        ? "-"
        : train.speedKmh === 0
          ? "정차"
          : `${Math.round(train.speedKmh)} km/h`;

    return (
      <SidebarMenuItem>
        <SidebarMenuButton
          className="h-auto min-h-12 items-start gap-2 py-2 group-data-[collapsible=icon]:items-center"
          isActive={isActive}
          onClick={() => onSelect(train)}
          closeOnMobile
          size="lg"
          tooltip={`${train.type}#${train.id}`}
          type="button"
        >
          <span
            aria-hidden="true"
            className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-tl-sm"
          >
            <img
              alt=""
              className="h-full w-full -scale-x-100 transform object-contain"
              src={getTrainImageSrc(train.type)}
            />
          </span>
          <span className="min-w-0 flex-1 group-data-[collapsible=icon]:hidden">
            <span className="flex min-w-0 items-center justify-between gap-2">
              <span className="min-w-0 truncate font-semibold">
                {train.type}#{train.id}
              </span>
              <span
                className={cn("shrink-0 text-[11px] font-semibold", {
                  "text-red-500": train.delay > 0,
                  "text-sidebar-foreground/60": train.delay <= 0,
                })}
              >
                {formatDelay(train.delay)}
              </span>
            </span>
            <span className="mt-0.5 flex min-w-0 items-center justify-between gap-2 text-xs text-sidebar-foreground/60">
              <span className="flex min-w-0 items-center gap-1">
                {train.direction === "UP" ? (
                  <ArrowUp className="size-3 shrink-0 text-blue-600" />
                ) : (
                  <ArrowDown className="size-3 shrink-0 text-red-600" />
                )}
                <TrainRouteLabel train={train} />
              </span>
              <span className="shrink-0 tabular-nums text-[11px] font-medium text-sidebar-foreground/75">
                {speedLabel}
              </span>
            </span>
          </span>
        </SidebarMenuButton>
      </SidebarMenuItem>
    );
  },
  (prev, next) =>
    prev.isActive === next.isActive &&
    prev.onSelect === next.onSelect &&
    prev.train.id === next.train.id &&
    prev.train.type === next.train.type &&
    prev.train.direction === next.train.direction &&
    prev.train.delay === next.train.delay &&
    prev.train.speedKmh === next.train.speedKmh &&
    prev.train.currentStation?.name === next.train.currentStation?.name &&
    prev.train.nextStation?.name === next.train.nextStation?.name &&
    prev.train.departure.station?.name ===
      next.train.departure.station?.name &&
    prev.train.arrival.stations?.name === next.train.arrival.stations?.name,
);

function TrainRouteLabel(props: { train: Train }) {
  const { current, next } = getTrainRouteStations(props.train);

  if (current && next) {
    return (
      <span className="flex min-w-0 items-center gap-1 truncate">
        <span className="truncate">{current}</span>
        <ArrowRight className="size-3 shrink-0" />
        <span className="truncate">{next}</span>
      </span>
    );
  }

  return <span className="truncate">{formatTrainRoute(props.train)}</span>;
}
