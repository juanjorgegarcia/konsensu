import type { ProviderEntry } from "./types.ts";
import { smokeProvider, smokeFleet, type SmokeResult, type SmokeMockOpts } from "./smoke.ts";
import { loadStructuralQuorum, checkStructuralQuorum, type QuorumCheckResult } from "./structural-quorum.ts";

export interface PreflightResult {
  passed: boolean;
  surviving_providers: ProviderEntry[];
  excluded_providers: Array<{ provider: ProviderEntry; reason: string }>;
  quorum_check: QuorumCheckResult;
  smoke_results: SmokeResult[];
  reason?: string;
}

/**
 * Test-injection options for preflightFleet.
 * In production these are never set.
 */
export interface PreflightMockOpts {
  mockFixturePath?: string;
  perProviderMockFixtures?: Map<ProviderEntry, string>;
  repoRoot?: string;
}

/**
 * Run pre-flight checks on the provider fleet.
 *
 * Step 1: smoke test all providers in parallel.
 * Step 2: collect survivors (providers that passed smoke).
 * Step 3: check structural quorum against the loaded policy.
 * Step 4: return PreflightResult.
 */
export async function preflightFleet(
  providers: ProviderEntry[],
  promptDir: string,
  mockOpts?: PreflightMockOpts,
): Promise<PreflightResult> {
  // Run smoke checks — per-provider fixture overrides if provided, else single fixture or real
  let smoke_results: SmokeResult[];

  if (mockOpts?.perProviderMockFixtures) {
    // Per-provider mock: run individually so each gets its own fixture
    smoke_results = await Promise.all(
      providers.map((p) => {
        const fixture = mockOpts.perProviderMockFixtures!.get(p);
        return smokeProvider(p, undefined, promptDir, undefined, fixture ? { mockFixturePath: fixture } : undefined);
      }),
    );
  } else {
    const fleetMockOpts: SmokeMockOpts | undefined = mockOpts?.mockFixturePath
      ? { mockFixturePath: mockOpts.mockFixturePath }
      : undefined;
    smoke_results = await smokeFleet(providers, undefined, promptDir, fleetMockOpts);
  }

  // Partition survivors and excluded
  const surviving_providers: ProviderEntry[] = [];
  const excluded_providers: Array<{ provider: ProviderEntry; reason: string }> = [];

  for (const result of smoke_results) {
    if (result.passed) {
      surviving_providers.push(result.provider);
    } else {
      excluded_providers.push({ provider: result.provider, reason: result.reason });
    }
  }

  // Check structural quorum against survivors
  const policy = await loadStructuralQuorum(mockOpts?.repoRoot);
  const quorum_check = checkStructuralQuorum(surviving_providers, policy);

  if (!quorum_check.passed) {
    return {
      passed: false,
      surviving_providers,
      excluded_providers,
      quorum_check,
      smoke_results,
      reason: quorum_check.reason,
    };
  }

  return {
    passed: true,
    surviving_providers,
    excluded_providers,
    quorum_check,
    smoke_results,
  };
}
