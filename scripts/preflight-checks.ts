#!/usr/bin/env bun
/**
 * preflight-checks — pure functions for Oracle preflight validation, plus
 * a thin CLI dispatch so the bash orchestrator (preflight-oracle.sh) can
 * call into them.
 *
 * Why this file is separate from preflight-oracle.sh:
 *   The OCI CLI returns JSON. Parsing JSON in bash without jq is brittle
 *   (see this commit's history: my line-counting trick miscounted AD lists
 *   as 0). TypeScript parses JSON natively, the logic becomes testable
 *   with Bun unit tests, and the bash script reduces to OCI CLI shelling
 *   + glue.
 *
 * Each exported function takes structured input (parsed JSON or primitives)
 * and returns a verdict; no side effects, no I/O. The CLI dispatch at the
 * bottom of this file is the only thing that reads stdin / writes stdout.
 */

export type CheckResult = {
  ok: boolean;
  message: string;
  meta?: Record<string, unknown>;
};

/**
 * Confirms the user's config region matches their tenancy's home region.
 * Always Free A1 Compute only runs in the home region — apply in any other
 * region either fails (insufficient quota) or silently bills.
 *
 * @param homeKey OCI region key returned by `oci iam tenancy get` (e.g. "GRU")
 * @param configRegion full region name from konsensu.config.toml (e.g. "sa-saopaulo-1")
 * @param regions full region map from `oci iam region list`
 */
export function checkHomeRegion(
  homeKey: string,
  configRegion: string,
  regions: Array<{ key: string; name: string }>,
): CheckResult {
  const home = regions.find((r) => r.key === homeKey);
  if (!home) {
    return {
      ok: false,
      message: `home region key '${homeKey}' not found in region list`,
      meta: { homeKey },
    };
  }
  if (home.name !== configRegion) {
    return {
      ok: false,
      message: `config region '${configRegion}' != home region '${home.name}' — Always Free works only in your home region.`,
      meta: { homeKey, homeName: home.name, configRegion },
    };
  }
  return {
    ok: true,
    message: `config region matches home region '${home.name}' → Always Free eligible`,
    meta: { homeKey, homeName: home.name },
  };
}

/**
 * Parses the JSON returned by `oci iam availability-domain list ... --query 'data[*].name'`.
 * Returns `{ count, first }` so the caller can sanity-check (count > 0) and
 * report which AD `firstAvailabilityDomain()` (oracle-discovery.ts) will pick.
 *
 * Handles both shapes the CLI returns:
 *   ["bJwF:SA-SAOPAULO-1-AD-1"]                        ← --query 'data[*].name'
 *   {"data":[{"name":"bJwF:SA-SAOPAULO-1-AD-1",...}]}  ← no --query
 */
export function parseAvailabilityDomains(jsonRaw: string): { count: number; first?: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonRaw);
  } catch {
    return { count: 0 };
  }
  // shape 1: array of strings
  if (Array.isArray(parsed) && parsed.every((x) => typeof x === "string")) {
    return { count: parsed.length, first: parsed[0] as string | undefined };
  }
  // shape 2: { data: [{ name }] }
  if (parsed && typeof parsed === "object" && "data" in parsed) {
    const data = (parsed as { data: unknown }).data;
    if (Array.isArray(data)) {
      const names = data
        .map((entry) =>
          entry && typeof entry === "object" && "name" in entry
            ? String((entry as { name: unknown }).name)
            : null,
        )
        .filter((n): n is string => n !== null);
      return { count: names.length, first: names[0] };
    }
  }
  return { count: 0 };
}

/**
 * Picks the newest Canonical Ubuntu 24.04 ARM64 image from
 * `oci compute image list` output. Mirrors what `latestUbuntuArm64Image()`
 * in oracle-discovery.ts will resolve to at Pulumi apply time.
 */
export function pickLatestUbuntuArm64Image(
  jsonRaw: string,
): { id: string; name: string } | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonRaw);
  } catch {
    return null;
  }
  const list: unknown =
    parsed && typeof parsed === "object" && "data" in parsed
      ? (parsed as { data: unknown }).data
      : parsed;
  if (!Array.isArray(list) || list.length === 0) return null;
  // already filtered by OS + version + shape at query time; pick newest by time-created
  const sorted = [...list].sort((a, b) => {
    const ta = String((a as Record<string, unknown>)["time-created"] ?? "");
    const tb = String((b as Record<string, unknown>)["time-created"] ?? "");
    return tb.localeCompare(ta); // descending
  });
  const top = sorted[0] as Record<string, unknown>;
  const id = top.id;
  const name = top["display-name"];
  if (typeof id !== "string" || typeof name !== "string") return null;
  return { id, name };
}

/**
 * Checks whether the post-apply A1 footprint stays within Always Free band.
 * Cap: 4 OCPUs + 24 GB memory total across the entire account. Exceeding
 * either is metered.
 */
export function evaluateAlwaysFreeBand(
  used: { ocpu: number; mem: number },
  requested: { ocpu: number; mem: number },
): { withinBand: boolean; totalOcpu: number; totalMem: number } {
  const totalOcpu = used.ocpu + requested.ocpu;
  const totalMem = used.mem + requested.mem;
  return {
    withinBand: totalOcpu <= 4 && totalMem <= 24,
    totalOcpu,
    totalMem,
  };
}

/**
 * Sums OCPU + memory across A1 instances returned by `oci compute instance list`.
 * Used to compute current Always Free footprint before adding a new VM.
 */
export function sumA1Usage(
  jsonRaw: string,
): { ocpu: number; mem: number } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonRaw);
  } catch {
    return { ocpu: 0, mem: 0 };
  }
  const list: unknown =
    parsed && typeof parsed === "object" && "data" in parsed
      ? (parsed as { data: unknown }).data
      : parsed;
  if (!Array.isArray(list)) return { ocpu: 0, mem: 0 };
  let ocpu = 0;
  let mem = 0;
  for (const entry of list) {
    if (!entry || typeof entry !== "object") continue;
    const e = entry as Record<string, unknown>;
    // Two shapes: flat (--query rewrites) or full instance object
    const o = e.ocpu ?? (e["shape-config"] as Record<string, unknown> | undefined)?.ocpus;
    const m =
      e.mem ?? (e["shape-config"] as Record<string, unknown> | undefined)?.["memory-in-g-bs"];
    if (typeof o === "number") ocpu += o;
    if (typeof m === "number") mem += m;
  }
  return { ocpu, mem };
}

/**
 * Confirms requested compute fits in available AD capacity (independent of
 * Always Free band — capacity is physical availability per AD).
 */
export function evaluateCapacity(
  available: { ocpu: number; mem: number },
  requested: { ocpu: number; mem: number },
): boolean {
  return requested.ocpu <= available.ocpu && requested.mem <= available.mem;
}

// ── CLI dispatch ──────────────────────────────────────────────────────────
// Only runs when this file is invoked directly (not when imported by tests).
if (import.meta.main) {
  const [cmd, ...args] = process.argv.slice(2);
  const printResult = (r: CheckResult) => {
    console.log(JSON.stringify(r));
    process.exit(r.ok ? 0 : 1);
  };
  const readStdin = async (): Promise<string> => {
    const chunks: string[] = [];
    for await (const c of process.stdin) chunks.push(c.toString());
    return chunks.join("");
  };

  switch (cmd) {
    case "home-region": {
      const [homeKey, configRegion, regionsJson] = args;
      if (!homeKey || !configRegion || !regionsJson) {
        console.error("usage: home-region <home-key> <config-region> <regions-json>");
        process.exit(2);
      }
      const regions = JSON.parse(regionsJson);
      printResult(checkHomeRegion(homeKey, configRegion, regions));
      break;
    }
    case "parse-ads": {
      const json = await readStdin();
      const { count, first } = parseAvailabilityDomains(json);
      printResult({
        ok: count > 0,
        message: count > 0 ? `${count} AD(s); first=${first}` : "no AD entries parsed",
        meta: { count, first },
      });
      break;
    }
    case "ubuntu-image": {
      const json = await readStdin();
      const pick = pickLatestUbuntuArm64Image(json);
      printResult({
        ok: pick !== null,
        message: pick ? `image: ${pick.name}` : "no Ubuntu 24.04 ARM image found",
        meta: pick ?? {},
      });
      break;
    }
    case "always-free-band": {
      const [usedOcpu, usedMem, reqOcpu, reqMem] = args.map(Number);
      if (args.length !== 4 || args.some((a, i) => Number.isNaN([usedOcpu, usedMem, reqOcpu, reqMem][i]))) {
        console.error("usage: always-free-band <used-ocpu> <used-mem> <req-ocpu> <req-mem>");
        process.exit(2);
      }
      const r = evaluateAlwaysFreeBand({ ocpu: usedOcpu!, mem: usedMem! }, { ocpu: reqOcpu!, mem: reqMem! });
      printResult({
        ok: r.withinBand,
        message: r.withinBand
          ? `post-apply ${r.totalOcpu} OCPU + ${r.totalMem} GB ≤ Always Free cap (4 / 24) — $0`
          : `post-apply ${r.totalOcpu} OCPU + ${r.totalMem} GB EXCEEDS Always Free cap (4 / 24) — metered overage`,
        meta: { ...r },
      });
      break;
    }
    case "sum-a1-usage": {
      const json = await readStdin();
      const used = sumA1Usage(json);
      console.log(JSON.stringify({ ok: true, message: `current A1 usage: ${used.ocpu} OCPU + ${used.mem} GB`, meta: used }));
      break;
    }
    case "capacity": {
      const [availOcpu, availMem, reqOcpu, reqMem] = args.map(Number);
      const fits = evaluateCapacity({ ocpu: availOcpu!, mem: availMem! }, { ocpu: reqOcpu!, mem: reqMem! });
      printResult({
        ok: fits,
        message: fits
          ? `requested ${reqOcpu} OCPU + ${reqMem} GB fits in available ${availOcpu} / ${availMem}`
          : `requested ${reqOcpu} OCPU + ${reqMem} GB > available ${availOcpu} / ${availMem}`,
      });
      break;
    }
    default:
      console.error("usage: preflight-checks.ts <home-region|parse-ads|ubuntu-image|always-free-band|sum-a1-usage|capacity> [args]");
      process.exit(2);
  }
}
