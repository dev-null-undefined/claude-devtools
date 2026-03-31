/**
 * Model pricing data and cost calculation utilities.
 *
 * Prices are sourced from https://docs.anthropic.com/en/docs/about-claude/pricing
 * All rates are in USD per million tokens (MTok).
 *
 * Cache multipliers relative to base input price:
 * - 5-minute cache write: 1.25x base input
 * - Cache read (hit): 0.1x base input
 */

import { parseModelString } from './modelParser';

import type { ModelFamily } from './modelParser';

// =============================================================================
// Pricing Types
// =============================================================================

export interface ModelPricing {
  /** Base input token rate ($/MTok) */
  inputPerMTok: number;
  /** Output token rate ($/MTok) */
  outputPerMTok: number;
  /** 5-minute cache write rate ($/MTok) — 1.25x base input */
  cacheWritePerMTok: number;
  /** Cache read/hit rate ($/MTok) — 0.1x base input */
  cacheReadPerMTok: number;
}

export interface TokenUsageForCost {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens?: number;
  cache_creation_input_tokens?: number;
}

export interface CostBreakdown {
  /** Cost from base input tokens */
  inputCost: number;
  /** Cost from output tokens */
  outputCost: number;
  /** Cost from cache read tokens */
  cacheReadCost: number;
  /** Cost from cache write/creation tokens */
  cacheWriteCost: number;
  /** Total cost (sum of all) */
  totalCost: number;
}

// =============================================================================
// Pricing Data (USD per MTok)
// =============================================================================

/**
 * Pricing by model family and major version.
 * Key format: "{family}-{major}" or "{family}-{major}.{minor}"
 */
const MODEL_PRICING: Record<string, ModelPricing> = {
  // Current generation
  'opus-4.6': { inputPerMTok: 5, outputPerMTok: 25, cacheWritePerMTok: 6.25, cacheReadPerMTok: 0.5 },
  'opus-4.5': { inputPerMTok: 5, outputPerMTok: 25, cacheWritePerMTok: 6.25, cacheReadPerMTok: 0.5 },
  'opus-4.1': { inputPerMTok: 15, outputPerMTok: 75, cacheWritePerMTok: 18.75, cacheReadPerMTok: 1.5 },
  'opus-4': { inputPerMTok: 15, outputPerMTok: 75, cacheWritePerMTok: 18.75, cacheReadPerMTok: 1.5 },
  'opus-3': { inputPerMTok: 15, outputPerMTok: 75, cacheWritePerMTok: 18.75, cacheReadPerMTok: 1.5 },

  'sonnet-4.6': { inputPerMTok: 3, outputPerMTok: 15, cacheWritePerMTok: 3.75, cacheReadPerMTok: 0.3 },
  'sonnet-4.5': { inputPerMTok: 3, outputPerMTok: 15, cacheWritePerMTok: 3.75, cacheReadPerMTok: 0.3 },
  'sonnet-4': { inputPerMTok: 3, outputPerMTok: 15, cacheWritePerMTok: 3.75, cacheReadPerMTok: 0.3 },
  'sonnet-3.7': { inputPerMTok: 3, outputPerMTok: 15, cacheWritePerMTok: 3.75, cacheReadPerMTok: 0.3 },
  'sonnet-3.5': { inputPerMTok: 3, outputPerMTok: 15, cacheWritePerMTok: 3.75, cacheReadPerMTok: 0.3 },

  'haiku-4.5': { inputPerMTok: 1, outputPerMTok: 5, cacheWritePerMTok: 1.25, cacheReadPerMTok: 0.1 },
  'haiku-3.5': { inputPerMTok: 0.8, outputPerMTok: 4, cacheWritePerMTok: 1, cacheReadPerMTok: 0.08 },
  'haiku-3': { inputPerMTok: 0.25, outputPerMTok: 1.25, cacheWritePerMTok: 0.3, cacheReadPerMTok: 0.03 },
};

/**
 * Fallback pricing by family (uses latest version pricing).
 */
const FAMILY_FALLBACK_PRICING: Record<string, ModelPricing> = {
  opus: MODEL_PRICING['opus-4.6'],
  sonnet: MODEL_PRICING['sonnet-4.6'],
  haiku: MODEL_PRICING['haiku-4.5'],
};

/** Default pricing when model is unknown (uses Sonnet pricing as a reasonable middle ground) */
const DEFAULT_PRICING: ModelPricing = MODEL_PRICING['sonnet-4.6'];

// =============================================================================
// Pricing Lookup
// =============================================================================

/**
 * Get pricing for a model string (e.g., "claude-sonnet-4-5-20250929").
 * Falls back to family defaults, then to Sonnet pricing.
 */
export function getModelPricing(modelString: string | undefined): ModelPricing {
  if (!modelString) return DEFAULT_PRICING;

  const parsed = parseModelString(modelString);
  if (!parsed) return DEFAULT_PRICING;

  const { family, majorVersion, minorVersion } = parsed;

  // Try exact version match: "{family}-{major}.{minor}"
  if (minorVersion !== null) {
    const exactKey = `${family}-${majorVersion}.${minorVersion}`;
    if (MODEL_PRICING[exactKey]) return MODEL_PRICING[exactKey];
  }

  // Try major version only: "{family}-{major}"
  const majorKey = `${family}-${majorVersion}`;
  if (MODEL_PRICING[majorKey]) return MODEL_PRICING[majorKey];

  // Fall back to family default
  if (FAMILY_FALLBACK_PRICING[family]) return FAMILY_FALLBACK_PRICING[family];

  return DEFAULT_PRICING;
}

/**
 * Check if a model family is known in the pricing table.
 */
export function isKnownPricingFamily(family: ModelFamily): boolean {
  return family in FAMILY_FALLBACK_PRICING;
}

// =============================================================================
// Cost Calculation
// =============================================================================

/**
 * Calculate the cost breakdown for a single API call's token usage.
 *
 * Pricing formula:
 *   cost = (input × input_rate + output × output_rate
 *         + cache_read × cache_read_rate + cache_write × cache_write_rate) / 1,000,000
 */
export function calculateTokenCost(
  usage: TokenUsageForCost,
  modelString: string | undefined
): CostBreakdown {
  const pricing = getModelPricing(modelString);

  const inputCost = (usage.input_tokens * pricing.inputPerMTok) / 1_000_000;
  const outputCost = (usage.output_tokens * pricing.outputPerMTok) / 1_000_000;
  const cacheReadCost =
    ((usage.cache_read_input_tokens ?? 0) * pricing.cacheReadPerMTok) / 1_000_000;
  const cacheWriteCost =
    ((usage.cache_creation_input_tokens ?? 0) * pricing.cacheWritePerMTok) / 1_000_000;

  return {
    inputCost,
    outputCost,
    cacheReadCost,
    cacheWriteCost,
    totalCost: inputCost + outputCost + cacheReadCost + cacheWriteCost,
  };
}

/**
 * Calculate cost for a single usage snapshot (convenience wrapper).
 * Returns total cost in USD.
 */
export function calculateUsageCost(
  usage: TokenUsageForCost,
  modelString: string | undefined
): number {
  return calculateTokenCost(usage, modelString).totalCost;
}

/**
 * Get all available model pricing entries.
 * Useful for displaying pricing tables.
 */
export function getAllModelPricing(): Record<string, ModelPricing> {
  return { ...MODEL_PRICING };
}
