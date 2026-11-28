import { memo, useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  Clock3,
  Gauge,
  Layers3,
  TrainFront,
} from "lucide-react";
import type { DashboardData } from "@/entities/train/model/types";
import type { TrainVisualizationMode } from "@/pages/live-map/model/trainVisualization";
import { getTrainVisualizationColor } from "@/pages/live-map/model/trainVisualization";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";
import { ScrollArea } from "@/shared/ui/scroll-area";
import { Separator } from "@/shared/ui/separator";

const MODES = [
  {
    id: "type",
    label: "열차 종류",
    description: "열차 종류별 고유 색상",
    icon: TrainFront,
  },
  {
    id: "delay",
    label: "지연 현황",
    description: "지연 시간에 따른 색상",
    icon: Clock3,
  },
  {
    id: "speed",
    label: "운행 속도",
    description: "추정 속도에 따른 색상",
    icon: Gauge,
  },
] as const;

const DELAY_LEGEND = [
  { label: "정상", color: "#16a34a" },
  { label: "1~4분", color: "#eab308" },
  { label: "5~9분", color: "#f97316" },
  { label: "10분+", color: "#dc2626" },
];

const SPEED_LEGEND = [
  { label: "정차/미확인", color: "#64748b" },
  { label: "80 미만", color: "#0ea5e9" },
  { label: "80~179", color: "#2563eb" },
  { label: "180+ km/h", color: "#7c3aed" },
];

export const MapVisualizationControls = memo(
  function MapVisualizationControls(props: {
    mode: TrainVisualizationMode;
    trains: DashboardData["trains"];
    onModeChange: (mode: TrainVisualizationMode) => void;
  }) {
    const [isOpen, setIsOpen] = useState(false);
    const activeMode =
      MODES.find((item) => item.id === props.mode) ?? MODES[0];
    const legend = useMemo(() => {
      if (props.mode === "delay") return DELAY_LEGEND;
      if (props.mode === "speed") return SPEED_LEGEND;

      return Array.from(
        new Map(
          props.trains.map((train) => [
            train.type,
            {
              label: train.type,
              color: getTrainVisualizationColor(train, "type"),
            },
          ]),
        ).values(),
      );
    }, [props.mode, props.trains]);

    return (
      <Popover open={isOpen} onOpenChange={setIsOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            className="pointer-events-auto h-10 cursor-pointer gap-2 rounded-lg border-border/70 bg-card/90 px-3 text-card-foreground shadow-lg backdrop-blur-md hover:bg-card"
            variant="outline"
          >
            <Layers3 className="size-4" />
            <span className="hidden text-xs font-semibold sm:inline">
              {activeMode.label}
            </span>
            <ChevronDown
              className={cn(
                "size-3.5 transition-transform",
                isOpen && "rotate-180",
              )}
            />
          </Button>
        </PopoverTrigger>

        <PopoverContent
          align="end"
          sideOffset={8}
          className="z-[1100] w-64 rounded-xl border-border/70 bg-popover/95 p-1.5 text-popover-foreground shadow-xl backdrop-blur-md"
        >
          <div className="px-2 pt-1 pb-1.5 text-[11px] font-semibold text-muted-foreground">
            지도 표시 기준
          </div>

          <div className="space-y-0.5">
            {MODES.map((item) => {
              const isSelected = props.mode === item.id;
              return (
                <Button
                  key={item.id}
                  type="button"
                  variant={isSelected ? "secondary" : "ghost"}
                  aria-pressed={isSelected}
                  className="h-auto w-full cursor-pointer justify-start gap-3 rounded-lg px-2.5 py-2 text-left shadow-none"
                  onClick={() => {
                    props.onModeChange(item.id);
                    setIsOpen(false);
                  }}
                >
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-background text-foreground shadow-xs">
                    <item.icon className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-semibold">
                      {item.label}
                    </span>
                    <span className="block text-[10px] font-normal text-muted-foreground">
                      {item.description}
                    </span>
                  </span>
                  {isSelected ? <Check className="size-4 text-primary" /> : null}
                </Button>
              );
            })}
          </div>

          <Separator className="my-1.5 bg-border/70" />

          <ScrollArea className="max-h-20 px-2 pb-1">
            <div className="flex flex-wrap gap-x-3 gap-y-1.5 text-[10px] text-muted-foreground">
              {legend.map((item) => (
                <span
                  key={item.label}
                  className="flex items-center gap-1 whitespace-nowrap"
                >
                  <span
                    className="size-1.5 rounded-full"
                    style={{ backgroundColor: item.color }}
                  />
                  {item.label}
                </span>
              ))}
            </div>
          </ScrollArea>
        </PopoverContent>
      </Popover>
    );
  },
);
