import { Navigate, Route, Routes } from "react-router-dom";
import { DetailInsetSidebar } from "@/app/components/DetailInsetSidebar";
import { TrainSidebar } from "@/app/components/TrainSidebar";
import { useTrainSelection } from "@/pages/live-map/model/trainSelectionContext";
import { useSelectedMapEntity } from "@/pages/live-map/model/useSelectedMapEntity";
import { LiveMapPage } from "@/pages/live-map/ui/LiveMapPage";
import { cn } from "@/shared/lib/utils";
import {
  Sidebar,
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/shared/ui/sidebar";

function App() {
  const { isDetailOpen } = useTrainSelection();
  const { hasSelection } = useSelectedMapEntity();
  const isRightInsetVisible = hasSelection && isDetailOpen;

  return (
    <SidebarProvider className="h-dvh overflow-hidden">
      <Sidebar collapsible="offcanvas" variant="inset">
        <TrainSidebar />
      </Sidebar>

      <div className="pointer-events-none fixed top-3 left-3 z-1002 md:top-5 md:left-5 md:peer-data-[state=expanded]:hidden">
        <SidebarTrigger className="pointer-events-auto size-9 rounded-lg border border-border/70 bg-card/90 text-card-foreground shadow-md backdrop-blur-md hover:bg-card" />
      </div>

      <SidebarInset
        className={cn(
          "h-dvh min-h-0 min-w-0 overflow-hidden md:h-[calc(100dvh-1rem)] md:border md:border-sidebar-border/80",
          isRightInsetVisible && "md:peer-data-[variant=inset]:mr-0",
        )}
      >
        <Routes>
          <Route path="/" element={<Navigate to="/map" replace />} />
          <Route path="/map" element={<LiveMapPage />} />
          <Route path="*" element={<Navigate to="/map" replace />} />
        </Routes>
      </SidebarInset>

      <DetailInsetSidebar />
    </SidebarProvider>
  );
}

export default App;
