import { memo, useMemo, useState } from "react";
import {
  ArrowUpDown,
  ChevronDown,
  Clock3,
  RotateCcw,
  SlidersHorizontal,
} from "lucide-react";
import type { DashboardData } from "@/entities/train/model/types";
import { useTrainFilter } from "@/pages/live-map/model/trainFilterContext";
import {
  DEFAULT_TRAIN_FILTERS,
  type TrainFilters,
  type TrainSortBy,
} from "@/pages/live-map/model/trainVisualization";
import { cn, getTrainPrimaryColor } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shared/ui/collapsible";
import { Separator } from "@/shared/ui/separator";
import { Switch } from "@/shared/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/shared/ui/tabs";

const SORT_OPTIONS: ReadonlyArray<[TrainSortBy, string]> = [
  ["default", "기본순"],
  ["delay-desc", "지연 많은 순"],
  ["speed-desc", "속도 빠른 순"],
  ["id-asc", "열차 번호순"],
];

const DIRECTION_OPTIONS: ReadonlyArray<[TrainFilters["direction"], string]> = [
  ["all", "전체"],
  ["UP", "상행"],
  ["DOWN", "하행"],
];

export const TrainSidebarFilters = memo(function TrainSidebarFilters(props: {
  trains: DashboardData["trains"];
  visibleTrainCount: number;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const { filters, setFilters } = useTrainFilter();
  const trainTypes = useMemo(
    () => Array.from(new Set(props.trains.map((train) => train.type))).sort(),
    [props.trains],
  );
  const hasActiveFilters =
    filters.query.trim().length > 0 ||
    filters.types.length > 0 ||
    filters.direction !== "all" ||
    filters.delayedOnly ||
    filters.sortBy !== "default";

  return (
    <Collapsible open={isOpen} onOpenChange={setIsOpen} className="mt-2">
      <CollapsibleTrigger asChild>
        <Button
          type="button"
          className={cn(
            "h-8 w-full justify-start rounded-lg border-sidebar-border bg-sidebar-accent px-2.5 text-xs text-sidebar-accent-foreground shadow-none hover:bg-sidebar-accent/80",
            hasActiveFilters && "border-sidebar-foreground/30",
          )}
          size="sm"
          variant="outline"
        >
          <SlidersHorizontal className="size-3.5 text-sidebar-foreground/75" />
          <span className="flex-1 text-left font-medium">열차 필터</span>
          <span className="tabular-nums text-[11px] text-sidebar-foreground/65">
            {props.visibleTrainCount}/{props.trains.length}
          </span>
          {hasActiveFilters ? (
            <span className="size-1.5 rounded-full bg-blue-500" />
          ) : null}
          <ChevronDown
            className={cn(
              "size-3.5 text-sidebar-foreground/65 transition-transform",
              isOpen && "rotate-180",
            )}
          />
        </Button>
      </CollapsibleTrigger>

      <CollapsibleContent className="mt-1.5">
        <Card className="gap-3 rounded-lg border-sidebar-border bg-sidebar-accent/70 p-2.5 text-sidebar-foreground shadow-none">
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[11px] font-medium text-sidebar-foreground/70">
                열차 종류
              </span>
              {hasActiveFilters ? (
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  className="h-5.5 gap-1 px-1.5 text-[11px] text-sidebar-foreground/70 hover:bg-sidebar hover:text-sidebar-foreground"
                  onClick={() => setFilters(DEFAULT_TRAIN_FILTERS)}
                >
                  <RotateCcw className="size-3" />
                  초기화
                </Button>
              ) : null}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {trainTypes.map((type) => {
                const isSelected = filters.types.includes(type);
                const dotColor = getTrainPrimaryColor(type);

                return (
                  <Button
                    key={type}
                    type="button"
                    size="xs"
                    variant={isSelected ? "default" : "outline"}
                    aria-pressed={isSelected}
                    className={cn(
                      "h-6.5 cursor-pointer gap-1.5 px-2 text-[11px] shadow-none",
                      isSelected
                        ? "border-transparent bg-sidebar-foreground font-semibold text-sidebar hover:bg-sidebar-foreground/90"
                        : "border-sidebar-border bg-sidebar/80 text-sidebar-foreground/85 hover:border-sidebar-foreground/25 hover:bg-sidebar hover:text-sidebar-foreground",
                    )}
                    onClick={() =>
                      setFilters({
                        ...filters,
                        types: isSelected
                          ? filters.types.filter(
                              (selectedType) => selectedType !== type,
                            )
                          : [...filters.types, type],
                      })
                    }
                  >
                    <span
                      aria-hidden="true"
                      className="size-1.5 shrink-0 rounded-full"
                      style={{ backgroundColor: dotColor }}
                    />
                    <span>{type}</span>
                  </Button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="mb-1.5 text-[11px] font-medium text-sidebar-foreground/70">
              운행 방향
            </div>
            <Tabs
              value={filters.direction}
              onValueChange={(value) =>
                setFilters({
                  ...filters,
                  direction: value as TrainFilters["direction"],
                })
              }
            >
              <TabsList className="grid h-8 w-full grid-cols-3 rounded-md border border-sidebar-border bg-sidebar/80 p-0.5">
                {DIRECTION_OPTIONS.map(([direction, label]) => (
                  <TabsTrigger
                    key={direction}
                    value={direction}
                    className="h-full cursor-pointer rounded-[5px] text-[11px] font-medium text-sidebar-foreground/75 data-[state=active]:border-transparent data-[state=active]:bg-sidebar-foreground data-[state=active]:font-semibold data-[state=active]:text-sidebar dark:data-[state=active]:border-transparent dark:data-[state=active]:bg-sidebar-foreground dark:data-[state=active]:text-sidebar"
                  >
                    {label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          </div>

          <label
            className={cn(
              "flex h-8 w-full cursor-pointer items-center justify-between gap-2 rounded-md border px-2.5 text-xs font-medium transition-colors",
              filters.delayedOnly
                ? "border-red-500/50 bg-red-500/15 text-red-500"
                : "border-sidebar-border bg-sidebar/80 text-sidebar-foreground/85 hover:border-sidebar-foreground/25 hover:bg-sidebar hover:text-sidebar-foreground",
            )}
          >
            <span className="flex items-center gap-2">
              <Clock3 className="size-3.5" />
              <span>지연 열차만 표시</span>
            </span>
            <Switch
              size="sm"
              checked={filters.delayedOnly}
              onCheckedChange={(checked) =>
                setFilters({ ...filters, delayedOnly: checked })
              }
              className="data-[state=checked]:bg-red-500"
            />
          </label>

          <Separator className="bg-sidebar-border" />

          <div>
            <div className="mb-1.5 flex items-center gap-1 text-[11px] font-medium text-sidebar-foreground/70">
              <ArrowUpDown className="size-3" />
              <span>정렬</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {SORT_OPTIONS.map(([sortBy, label]) => {
                const isSelected = filters.sortBy === sortBy;

                return (
                  <Button
                    key={sortBy}
                    type="button"
                    size="xs"
                    variant={isSelected ? "default" : "outline"}
                    aria-pressed={isSelected}
                    className={cn(
                      "h-7 cursor-pointer px-2 text-[11px] shadow-none",
                      isSelected
                        ? "border-transparent bg-sidebar-foreground font-semibold text-sidebar hover:bg-sidebar-foreground/90"
                        : "border-sidebar-border bg-sidebar/80 text-sidebar-foreground/80 hover:border-sidebar-foreground/25 hover:bg-sidebar hover:text-sidebar-foreground",
                    )}
                    onClick={() => setFilters({ ...filters, sortBy })}
                  >
                    {label}
                  </Button>
                );
              })}
            </div>
          </div>
        </Card>
      </CollapsibleContent>
    </Collapsible>
  );
});
