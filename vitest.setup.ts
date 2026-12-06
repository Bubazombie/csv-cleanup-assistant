import "@testing-library/jest-dom/vitest";
import type {} from "@chialab/vitest-axe/matchers";
import axeMatchers from "@chialab/vitest-axe";
import { cleanup } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, expect } from "vitest";

expect.extend(axeMatchers);

// jsdom has no layout or canvas, so contrast is checked by the end-to-end axe tests instead.
axe.configure({ rules: [{ id: "color-contrast", enabled: false }] });

afterEach(() => {
  cleanup();
});
