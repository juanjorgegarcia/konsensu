/**
 * Tests for scripts/preflight-checks.ts.
 *
 * Each test maps to a specific bug or case the live OCI preflight caught
 * during this session — converting empirical surprises into regression
 * tests so they cannot silently re-emerge.
 */

import { describe, test, expect } from "bun:test";
import {
  checkHomeRegion,
  parseAvailabilityDomains,
  pickLatestUbuntuArm64Image,
  evaluateAlwaysFreeBand,
  sumA1Usage,
  evaluateCapacity,
} from "../scripts/preflight-checks.ts";

// Real region list shape (truncated) from `oci iam region list`.
const REGIONS = [
  { key: "AMS", name: "eu-amsterdam-1" },
  { key: "GRU", name: "sa-saopaulo-1" },
  { key: "IAD", name: "us-ashburn-1" },
  { key: "FRA", name: "eu-frankfurt-1" },
];

describe("checkHomeRegion — Always Free constraint", () => {
  test("mismatch: config region != tenancy home region (the exact bug we caught)", () => {
    // Empirical: user's tenancy home is GRU (sa-saopaulo-1), example.toml had us-ashburn-1.
    const r = checkHomeRegion("GRU", "us-ashburn-1", REGIONS);
    expect(r.ok).toBe(false);
    expect(r.message).toContain("config region 'us-ashburn-1' != home region 'sa-saopaulo-1'");
    expect(r.meta).toEqual({ homeKey: "GRU", homeName: "sa-saopaulo-1", configRegion: "us-ashburn-1" });
  });

  test("match: config region == home region → eligible", () => {
    const r = checkHomeRegion("GRU", "sa-saopaulo-1", REGIONS);
    expect(r.ok).toBe(true);
    expect(r.message).toContain("Always Free eligible");
  });

  test("unknown home-region-key returned by OCI", () => {
    const r = checkHomeRegion("XYZ", "us-ashburn-1", REGIONS);
    expect(r.ok).toBe(false);
    expect(r.message).toContain("not found in region list");
  });
});

describe("parseAvailabilityDomains — JSON parsing (line-count bug)", () => {
  test("single-line array of strings (the shape that broke bash grep-count)", () => {
    // This is what bit us live: `oci ... --query 'data[*].name'` returns a
    // one-line JSON array. `grep -c '"' | (n / 2)` returned 0.
    const json = '["bJwF:SA-SAOPAULO-1-AD-1"]';
    const r = parseAvailabilityDomains(json);
    expect(r.count).toBe(1);
    expect(r.first).toBe("bJwF:SA-SAOPAULO-1-AD-1");
  });

  test("multi-AD region (us-ashburn-1 returns 3 ADs)", () => {
    const json = '["IAD-AD-1","IAD-AD-2","IAD-AD-3"]';
    const r = parseAvailabilityDomains(json);
    expect(r.count).toBe(3);
    expect(r.first).toBe("IAD-AD-1");
  });

  test("full {data: [...]} shape (when --query is not used)", () => {
    const json = JSON.stringify({
      data: [
        { name: "AD-1", "compartment-id": "ocid1.tenancy..." },
        { name: "AD-2", "compartment-id": "ocid1.tenancy..." },
      ],
    });
    const r = parseAvailabilityDomains(json);
    expect(r.count).toBe(2);
    expect(r.first).toBe("AD-1");
  });

  test("empty array → count 0, no first", () => {
    expect(parseAvailabilityDomains("[]")).toEqual({ count: 0, first: undefined });
  });

  test("malformed JSON → count 0", () => {
    expect(parseAvailabilityDomains("not json")).toEqual({ count: 0 });
  });

  test("unexpected shape (object, not array) → count 0", () => {
    expect(parseAvailabilityDomains('{"unexpected": "shape"}')).toEqual({ count: 0 });
  });
});

describe("pickLatestUbuntuArm64Image", () => {
  // Realistic image list shape from `oci compute image list`.
  const sample = {
    data: [
      {
        id: "ocid1.image.oc1.sa-saopaulo-1.aaaa1",
        "display-name": "Canonical-Ubuntu-24.04-aarch64-2026.04.30-1",
        "time-created": "2026-04-30T12:00:00Z",
      },
      {
        id: "ocid1.image.oc1.sa-saopaulo-1.aaaa2",
        "display-name": "Canonical-Ubuntu-24.04-aarch64-2026.03.15-0",
        "time-created": "2026-03-15T12:00:00Z",
      },
    ],
  };

  test("picks newest by time-created", () => {
    const r = pickLatestUbuntuArm64Image(JSON.stringify(sample));
    expect(r).toEqual({
      id: "ocid1.image.oc1.sa-saopaulo-1.aaaa1",
      name: "Canonical-Ubuntu-24.04-aarch64-2026.04.30-1",
    });
  });

  test("handles unsorted input (does sort internally)", () => {
    const unsorted = { data: [...sample.data].reverse() };
    const r = pickLatestUbuntuArm64Image(JSON.stringify(unsorted));
    expect(r?.name).toBe("Canonical-Ubuntu-24.04-aarch64-2026.04.30-1");
  });

  test("empty list → null", () => {
    expect(pickLatestUbuntuArm64Image('{"data":[]}')).toBeNull();
  });

  test("malformed JSON → null", () => {
    expect(pickLatestUbuntuArm64Image("garbage")).toBeNull();
  });

  test("missing id or display-name → null (defensive)", () => {
    const bad = { data: [{ id: "x", "time-created": "2026-01-01" }] };
    expect(pickLatestUbuntuArm64Image(JSON.stringify(bad))).toBeNull();
  });
});

describe("evaluateAlwaysFreeBand — billing safety", () => {
  // The user's actual session state when we ran the live probe:
  // 0 OCPU + 0 GB existing, requesting 2 + 12. Within band → $0.
  test("empty account + planned runner stays within band (the safe case)", () => {
    const r = evaluateAlwaysFreeBand({ ocpu: 0, mem: 0 }, { ocpu: 2, mem: 12 });
    expect(r.totalOcpu).toBe(2);
    expect(r.totalMem).toBe(12);
    expect(r.withinBand).toBe(true);
  });

  test("existing VM + planned runner stays within band (4 OCPU, 24 GB cap)", () => {
    // hypothetical: already have 1 OCPU + 6 GB used (e.g. test VM), adding 2 + 12 → 3 + 18
    const r = evaluateAlwaysFreeBand({ ocpu: 1, mem: 6 }, { ocpu: 2, mem: 12 });
    expect(r.withinBand).toBe(true);
    expect(r.totalOcpu).toBe(3);
    expect(r.totalMem).toBe(18);
  });

  test("exceeds OCPU cap → not within band", () => {
    // 3 used + 2 requested = 5 OCPU > 4 cap
    const r = evaluateAlwaysFreeBand({ ocpu: 3, mem: 12 }, { ocpu: 2, mem: 6 });
    expect(r.withinBand).toBe(false);
    expect(r.totalOcpu).toBe(5);
  });

  test("exceeds memory cap → not within band", () => {
    // 14 + 12 = 26 GB > 24 cap (OCPUs fine)
    const r = evaluateAlwaysFreeBand({ ocpu: 1, mem: 14 }, { ocpu: 2, mem: 12 });
    expect(r.withinBand).toBe(false);
    expect(r.totalMem).toBe(26);
  });

  test("exact-cap edge: 4 OCPU + 24 GB is still within band (≤)", () => {
    const r = evaluateAlwaysFreeBand({ ocpu: 2, mem: 12 }, { ocpu: 2, mem: 12 });
    expect(r.withinBand).toBe(true);
    expect(r.totalOcpu).toBe(4);
    expect(r.totalMem).toBe(24);
  });

  test("one-over-cap: 4 OCPU + 25 GB → not within band", () => {
    const r = evaluateAlwaysFreeBand({ ocpu: 2, mem: 12 }, { ocpu: 2, mem: 13 });
    expect(r.withinBand).toBe(false);
  });
});

describe("sumA1Usage", () => {
  test("aggregates ocpu + mem across multiple A1 instances", () => {
    const json = JSON.stringify({
      data: [
        { ocpu: 1, mem: 6 },
        { ocpu: 2, mem: 12 },
      ],
    });
    expect(sumA1Usage(json)).toEqual({ ocpu: 3, mem: 18 });
  });

  test("handles nested shape-config (raw OCI instance list shape)", () => {
    const json = JSON.stringify({
      data: [
        {
          id: "ocid1.instance.oc1...",
          shape: "VM.Standard.A1.Flex",
          "shape-config": { ocpus: 2, "memory-in-g-bs": 12 },
        },
      ],
    });
    expect(sumA1Usage(json)).toEqual({ ocpu: 2, mem: 12 });
  });

  test("empty list → zero usage", () => {
    expect(sumA1Usage('{"data":[]}')).toEqual({ ocpu: 0, mem: 0 });
  });

  test("malformed JSON → zero (defensive)", () => {
    expect(sumA1Usage("garbage")).toEqual({ ocpu: 0, mem: 0 });
  });
});

describe("evaluateCapacity — physical AD capacity", () => {
  // Empirical: sa-saopaulo-1 AD-1 has 41 OCPUs + 277 GB available
  test("requested fits comfortably", () => {
    expect(evaluateCapacity({ ocpu: 41, mem: 277 }, { ocpu: 2, mem: 12 })).toBe(true);
  });

  test("requested exceeds OCPU availability", () => {
    expect(evaluateCapacity({ ocpu: 1, mem: 100 }, { ocpu: 2, mem: 12 })).toBe(false);
  });

  test("requested exceeds memory availability", () => {
    expect(evaluateCapacity({ ocpu: 10, mem: 5 }, { ocpu: 2, mem: 12 })).toBe(false);
  });

  test("exact match passes", () => {
    expect(evaluateCapacity({ ocpu: 2, mem: 12 }, { ocpu: 2, mem: 12 })).toBe(true);
  });
});
