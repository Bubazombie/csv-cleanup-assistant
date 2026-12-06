import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

/** The built server answers the analysis routes with the fake model (AI_PROVIDER=fake). */
const input = JSON.parse(
  readFileSync("src/server/ai/prompts/fixtures/consistency.input.json", "utf8"),
);

test("the consistency route answers the sample summary with findings", async ({
  request,
}) => {
  const response = await request.post("/api/analysis/consistency", {
    data: input,
  });

  expect(response.status()).toBe(200);
  const body = await response.json();
  expect(body.task).toBe("consistency");
  expect(body.findings.groups).toContainEqual(
    expect.objectContaining({
      canonical: "Fort Collins",
      variants: ["Ft Collins"],
    }),
  );
});

test("the consistency route rejects a malformed body with a plain error", async ({
  request,
}) => {
  const response = await request.post("/api/analysis/consistency", {
    data: { columns: "none" },
  });

  expect(response.status()).toBe(400);
  expect((await response.json()).error.code).toBe("invalid-request");
});
