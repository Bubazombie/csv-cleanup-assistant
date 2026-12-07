import { describe, expect, it, vi } from "vitest";

import { browserServices, localDate } from "./services";

describe("browserServices", () => {
  it("dates today by the user's calendar", () => {
    expect(localDate(new Date(2026, 11, 6, 23, 30))).toBe("2026-12-06");
    expect(localDate(new Date(2026, 0, 2))).toBe("2026-01-02");
  });

  it("downloads text through a temporary link and lets the URL go", async () => {
    vi.useFakeTimers();
    const createObjectURL = vi.fn(() => "blob:clean");
    const revokeObjectURL = vi.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    const clicks: string[] = [];
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(function (this: HTMLAnchorElement) {
        clicks.push(`${this.download} ${this.href}`);
      });

    browserServices().download("a-clean.csv", "a\r\n1\r\n");

    expect(clicks).toEqual(["a-clean.csv blob:clean"]);
    expect(document.querySelector("a[download]")).toBeNull();
    vi.runAllTimers();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:clean");
    click.mockRestore();
    vi.useRealTimers();
  });

  it("loads the sample as a CSV file", async () => {
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response("a\n1\n"));

    const file = await browserServices().loadSample();

    expect(fetch).toHaveBeenCalledWith("/samples/listings.csv");
    expect(file.name).toBe("listings.csv");
    expect(await file.text()).toBe("a\n1\n");
    fetch.mockResolvedValue(new Response("", { status: 404 }));
    await expect(browserServices().loadSample()).rejects.toThrow("404");
    fetch.mockRestore();
  });
});
