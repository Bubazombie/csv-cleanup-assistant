import { prepareFile, type PrepareRequest } from "./prepare-file";

/** Parses and checks a file off the main thread, so the page stays responsive. */
self.addEventListener("message", (event: MessageEvent<PrepareRequest>) => {
  self.postMessage(prepareFile(event.data));
});
