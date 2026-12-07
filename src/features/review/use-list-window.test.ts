import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { type Issue } from "@/core/model/issue";
import { missingPrice } from "@/features/testing/review-fixture";

import { LIST_PAGE, useListWindow } from "./use-list-window";

const issues: Issue[] = Array.from({ length: 200 }, (_, index) => ({
  ...missingPrice,
  id: `issue-${index}`,
}));

describe("useListWindow", () => {
  it("starts with the first page", () => {
    const { result } = renderHook(() => useListWindow(issues, "issue-3"));

    expect(result.current).toMatchObject({ start: 0, end: LIST_PAGE });
  });

  it("moves to the selection when it leaves the window, keeping some issues above it", () => {
    const { result, rerender } = renderHook(
      ({ selected }) => useListWindow(issues, selected),
      { initialProps: { selected: "issue-0" } },
    );

    rerender({ selected: "issue-120" });
    expect(result.current).toMatchObject({ start: 100, end: 150 });
    rerender({ selected: "issue-105" });
    expect(result.current).toMatchObject({ start: 100, end: 150 });
  });

  it("shows earlier and later pages on request, within the list", () => {
    const { result } = renderHook(() => useListWindow(issues, "issue-180"));

    expect(result.current).toMatchObject({ start: 160, end: 200 });
    act(() => result.current.showEarlier());
    expect(result.current.start).toBe(110);
    act(() => result.current.showEarlier());
    act(() => result.current.showEarlier());
    act(() => result.current.showEarlier());
    expect(result.current.start).toBe(0);
    act(() => result.current.showMore());
    expect(result.current.end).toBe(200);
  });

  it("starts over when the list changes, such as with another filter", () => {
    const { result, rerender } = renderHook(
      ({ list }) => useListWindow(list, null),
      { initialProps: { list: issues } },
    );

    act(() => result.current.showMore());
    expect(result.current.end).toBe(100);
    rerender({ list: issues.slice(0, 80) });
    expect(result.current).toMatchObject({ start: 0, end: 50 });
  });
});
