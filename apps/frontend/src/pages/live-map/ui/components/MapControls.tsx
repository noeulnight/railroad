import { memo, useCallback, useEffect, useState } from "react";
import type { Map as MapInstance } from "maplibre-gl";
import { Compass, Maximize2, Minus, Plus } from "lucide-react";
import { cn, easeOutCubic } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { Separator } from "@/shared/ui/separator";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/ui/tooltip";

const KOREA_OVERVIEW_CENTER: [number, number] = [127.83, 36.17];
const KOREA_OVERVIEW_ZOOM = 7.5;

export const MapControls = memo(function MapControls(props: {
  map: MapInstance;
  onStopFollowing?: () => void;
}) {
  const { map, onStopFollowing } = props;
  const [bearing, setBearing] = useState(0);

  useEffect(() => {
    const syncBearing = () => {
      const next = Math.round(map.getBearing());
      setBearing((current) => (current === next ? current : next));
    };

    syncBearing();
    map.on("rotate", syncBearing);
    map.on("moveend", syncBearing);

    return () => {
      map.off("rotate", syncBearing);
      map.off("moveend", syncBearing);
    };
  }, [map]);

  const handleZoomIn = useCallback(() => {
    map.zoomIn({ duration: 220, easing: easeOutCubic });
  }, [map]);

  const handleZoomOut = useCallback(() => {
    map.zoomOut({ duration: 220, easing: easeOutCubic });
  }, [map]);

  const handleResetNorth = useCallback(() => {
    map.easeTo({
      bearing: 0,
      pitch: 0,
      duration: 320,
      easing: easeOutCubic,
    });
  }, [map]);

  const handleResetOverview = useCallback(() => {
    onStopFollowing?.();
    map.flyTo({
      center: KOREA_OVERVIEW_CENTER,
      zoom: KOREA_OVERVIEW_ZOOM,
      bearing: 0,
      pitch: 0,
      duration: 750,
      easing: easeOutCubic,
    });
  }, [map, onStopFollowing]);

  const isRotated = Math.abs(bearing) > 1;
  const buttonClass =
    "size-8 cursor-pointer rounded-none text-card-foreground/80 hover:bg-accent hover:text-card-foreground";

  return (
    <div className="pointer-events-none absolute right-2.5 bottom-11 z-1000 flex flex-col">
      <Card className="pointer-events-auto gap-0 overflow-hidden rounded-lg border-border/70 bg-card/85 p-0 shadow-md backdrop-blur-md">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="지도 확대"
              className={buttonClass}
              onClick={handleZoomIn}
            >
              <Plus className="size-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="left">확대</TooltipContent>
        </Tooltip>

        <Separator className="bg-border/60" />

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="지도 축소"
              className={buttonClass}
              onClick={handleZoomOut}
            >
              <Minus className="size-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="left">축소</TooltipContent>
        </Tooltip>

        <Separator className="bg-border/60" />

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="전체 노선 보기"
              className={buttonClass}
              onClick={handleResetOverview}
            >
              <Maximize2 className="size-3.5" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="left">전체 보기</TooltipContent>
        </Tooltip>

        {isRotated ? (
          <>
            <Separator className="bg-border/60" />
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="지도 북쪽으로 정렬"
                  className={cn(
                    buttonClass,
                    "text-blue-600 dark:text-blue-400",
                  )}
                  onClick={handleResetNorth}
                >
                  <Compass
                    className="size-4 transition-transform"
                    style={{ transform: `rotate(${-bearing}deg)` }}
                  />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="left">북쪽으로 정렬</TooltipContent>
            </Tooltip>
          </>
        ) : null}
      </Card>
    </div>
  );
});
