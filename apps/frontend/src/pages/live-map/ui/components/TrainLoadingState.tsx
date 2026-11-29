import { LoaderCircle } from "lucide-react";

export function TrainLoadingState({ loading }: { loading: boolean }) {
  if (!loading) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="absolute inset-0 z-[1001] flex items-center justify-center bg-background/40 backdrop-grayscale"
    >
      <div className="flex items-center gap-2 rounded-full bg-background/90 px-4 py-2.5 text-sm font-medium text-foreground shadow-sm">
        <LoaderCircle aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />
        <span>열차 정보를 불러오는 중입니다.</span>
      </div>
    </div>
  );
}
