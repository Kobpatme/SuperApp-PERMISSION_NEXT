import { describe, expect, it } from "vitest";
import { isCurrentDatasetRequest } from "./dataset-workspace";

describe("dataset version request context", () => {
  it("ignores a slower response from the previously selected dataset", () => {
    const datasetA = "permission-out:a:1";
    const datasetB = "permission-out:b:2";
    expect(isCurrentDatasetRequest(datasetA, datasetB)).toBe(false);
    expect(isCurrentDatasetRequest(datasetB, datasetB)).toBe(true);
  });
});
