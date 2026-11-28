import { useEffect } from "react";
import { useTrainSelection } from "@/pages/live-map/model/trainSelectionContext";
import { useSelectedMapEntity } from "@/pages/live-map/model/useSelectedMapEntity";
import { StationPopup } from "@/pages/live-map/ui/components/StationPopup";
import { TrainPopup } from "@/pages/live-map/ui/components/TrainPopup";

export function DetailInsetSidebar() {
  const { isDetailOpen, toggleDetailOpen } = useTrainSelection();
  const {
    trains,
    selectedTrain,
    selectedStation,
    hasSelection,
    handleTrainSelect,
    handleStationSelect,
    clearSelectedTrain,
    clearSelectedStation,
  } = useSelectedMapEntity();

  useEffect(() => {
    if (!hasSelection) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const target = event.target as HTMLElement | null;
      if (
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.isContentEditable
      ) {
        return;
      }

      if (selectedTrain) {
        clearSelectedTrain();
      } else if (selectedStation) {
        clearSelectedStation();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [
    clearSelectedStation,
    clearSelectedTrain,
    hasSelection,
    selectedStation,
    selectedTrain,
  ]);

  if (!hasSelection) {
    return null;
  }

  const content = selectedTrain ? (
    <TrainPopup
      key={`${selectedTrain.id}-${selectedTrain.departure.date}`}
      train={selectedTrain}
      onStationSelect={handleStationSelect}
      onCollapse={toggleDetailOpen}
      onClose={clearSelectedTrain}
    />
  ) : selectedStation ? (
    <StationPopup
      key={selectedStation.name}
      station={selectedStation}
      trains={trains}
      onCollapse={toggleDetailOpen}
      onClose={clearSelectedStation}
      onTrainSelect={handleTrainSelect}
    />
  ) : null;

  return (
    <>
      {isDetailOpen ? (
        <aside
          aria-label="선택된 상세 정보"
          className="hidden h-dvh w-80 shrink-0 flex-col bg-sidebar text-sidebar-foreground md:flex lg:w-[21rem]"
        >
          <div className="h-full w-full overflow-hidden">{content}</div>
        </aside>
      ) : null}

      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[1050] flex justify-center px-2 md:hidden">
        <div className="pointer-events-auto relative flex h-[82dvh] w-full max-w-lg flex-col">
          <div className="h-full w-full overflow-hidden rounded-t-2xl border border-sidebar-border bg-sidebar text-sidebar-foreground shadow-xl">
            {content}
          </div>
        </div>
      </div>
    </>
  );
}
