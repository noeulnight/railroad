import type {
  TrainCreatedEventData,
  TrainPatchEventData,
  TrainRemovedEventData,
  TrainSnapshotEventData,
  TrainStreamDelta,
} from "../model/types";

type StreamHandlers = {
  onConnecting: () => void;
  onReset: () => void;
  onSnapshot: (snapshot: TrainSnapshotEventData) => void;
  onDelta: (delta: TrainStreamDelta) => void;
  onOpen: () => void;
  onError: () => void;
};

export function subscribeTrainEvents(url: string, handlers: StreamHandlers) {
  let activeSource: EventSource | undefined;
  let disposed = false;

  const disconnect = () => {
    const previous = activeSource;
    activeSource = undefined;
    previous?.close();
    handlers.onReset();
  };
  const connect = () => {
    if (disposed || activeSource || document.visibilityState === "hidden") return;
    handlers.onConnecting();
    const source = new EventSource(url);
    activeSource = source;
    let hasSnapshot = false;

    source.addEventListener("snapshot", (event: MessageEvent<string>) => {
      if (activeSource !== source) return;
      handlers.onSnapshot(JSON.parse(event.data) as TrainSnapshotEventData);
      hasSnapshot = true;
    });
    const listenForDelta = (type: TrainStreamDelta["type"]) => {
      source.addEventListener(type, (event: MessageEvent<string>) => {
        if (activeSource !== source || !hasSnapshot) return;
        const data = JSON.parse(event.data) as
          | TrainCreatedEventData
          | TrainRemovedEventData
          | TrainPatchEventData;
        handlers.onDelta({ type, data } as TrainStreamDelta);
      });
    };
    listenForDelta("created");
    listenForDelta("updated");
    listenForDelta("patched");
    listenForDelta("removed");
    source.onopen = () => {
      if (activeSource === source) handlers.onOpen();
    };
    source.onerror = () => {
      if (activeSource !== source) return;
      hasSnapshot = false;
      handlers.onReset();
      handlers.onError();
    };
  };
  const onVisibilityChange = () => {
    if (document.visibilityState === "hidden") disconnect();
    else connect();
  };

  document.addEventListener("visibilitychange", onVisibilityChange);
  connect();

  return () => {
    disposed = true;
    document.removeEventListener("visibilitychange", onVisibilityChange);
    disconnect();
  };
}
