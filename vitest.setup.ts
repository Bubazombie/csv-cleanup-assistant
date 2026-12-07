import "@testing-library/jest-dom/vitest";
import "fake-indexeddb/auto";
import type {} from "@chialab/vitest-axe/matchers";
import axeMatchers from "@chialab/vitest-axe";
import { cleanup } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, expect } from "vitest";

expect.extend(axeMatchers);

// jsdom has no layout or canvas, so contrast is checked by the end-to-end axe tests instead.
axe.configure({ rules: [{ id: "color-contrast", enabled: false }] });

// jsdom implements <dialog> without its modal methods; these keep the open state and events.
// Server tests run in Node, which has no DOM at all.
if (
  typeof HTMLDialogElement !== "undefined" &&
  typeof HTMLDialogElement.prototype.showModal !== "function"
) {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
}

afterEach(() => {
  cleanup();
});
