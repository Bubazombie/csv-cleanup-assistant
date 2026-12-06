import { describe, expect, it } from "vitest";

import { err, ok } from "./result";

describe("result", () => {
  it("wraps a success value", () => {
    expect(ok(3)).toEqual({ ok: true, value: 3 });
  });

  it("wraps an error", () => {
    expect(err("bad")).toEqual({ ok: false, error: "bad" });
  });
});
