/**
 * TokenUsageDisplay - Compact token usage display with detailed breakdown on hover.
 * Shows total tokens with an info icon that reveals a popover with:
 * - Input tokens breakdown
 * - Cache read/write tokens
 * - Output tokens
 * - Optional model information
 */

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { COLOR_TEXT_MUTED, COLOR_TEXT_SECONDARY } from '@renderer/constants/cssVariables';
import { calculateTokenCost, getModelPricing } from '@shared/utils/modelPricing';
import { getModelColorClass, parseModelString } from '@shared/utils/modelParser';
import {
  formatCost,
  formatTokensCompact as formatTokens,
  formatTokensDetailed,
} from '@shared/utils/tokenFormatting';
import { ChevronRight, Info } from 'lucide-react';

import type { ClaudeMdStats } from '@renderer/types/claudeMd';
import type { ContextStats } from '@renderer/types/contextInjection';
import type { ModelInfo } from '@shared/utils/modelParser';

interface TokenUsageDisplayProps {
  /** Input tokens count */
  inputTokens: number;
  /** Output tokens count */
  outputTokens: number;
  /** Cache read tokens count */
  cacheReadTokens: number;
  /** Cache creation/write tokens count */
  cacheCreationTokens: number;
  /** Thinking tokens (extended thinking content) - estimated from content */
  thinkingTokens?: number;
  /** Text output tokens (Claude's text responses) - estimated from content */
  textOutputTokens?: number;
  /** Optional model name for display */
  modelName?: string;
  /** Optional model family for color styling */
  modelFamily?: ModelInfo['family'];
  /** Raw model string for pricing lookup (e.g., "claude-sonnet-4-5-20250929") */
  modelString?: string;
  /** Size variant - 'sm' for compact, 'md' for slightly larger */
  size?: 'sm' | 'md';
  /** Optional CLAUDE.md injection statistics (deprecated, use contextStats) */
  claudeMdStats?: ClaudeMdStats;
  /** Optional unified context statistics */
  contextStats?: ContextStats;
  /** Phase number for this AI group */
  phaseNumber?: number;
  /** Total number of phases in the session */
  totalPhases?: number;
  /** Turn-level totals across all API calls (from chunk metrics, for virtual tokens & cost) */
  turnMetrics?: {
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    cacheCreationTokens: number;
    costUsd?: number;
  };
  /** Per-API-call usage breakdown (only provided when turn has multiple calls) */
  apiCalls?: {
    input_tokens: number;
    output_tokens: number;
    cache_read_input_tokens: number;
    cache_creation_input_tokens: number;
    model?: string;
  }[];
  /** Monthly usage limit in USD for showing usage percentage */
  monthlyLimitUsd?: number;
  /** Session-level cumulative cost in USD */
  sessionCostUsd?: number;
}

/**
 * Expandable section showing session-wide context breakdown.
 * Shows accumulated totals for CLAUDE.md, mentioned files, tool outputs, and thinking+text.
 */
const SessionContextSection = ({
  contextStats,
  totalTokens,
  thinkingTokens = 0,
  textOutputTokens = 0,
}: Readonly<{
  contextStats: ContextStats;
  totalTokens: number;
  thinkingTokens?: number;
  textOutputTokens?: number;
}>): React.JSX.Element => {
  const [expanded, setExpanded] = useState(false);

  const { tokensByCategory } = contextStats;

  // Calculate combined thinking+text tokens and include in context total
  const thinkingTextTokens = thinkingTokens + textOutputTokens;
  const adjustedContextTotal = contextStats.totalEstimatedTokens + thinkingTextTokens;
  const contextPercent =
    totalTokens > 0 ? Math.min((adjustedContextTotal / totalTokens) * 100, 100).toFixed(1) : '0.0';

  // Count accumulated injections by category
  const claudeMdCount = contextStats.accumulatedInjections.filter(
    (inj) => inj.category === 'claude-md'
  ).length;
  const mentionedFilesCount = contextStats.accumulatedInjections.filter(
    (inj) => inj.category === 'mentioned-file'
  ).length;
  const toolOutputsCount = contextStats.accumulatedInjections.filter(
    (inj) => inj.category === 'tool-output'
  ).length;
  const taskCoordinationCount = contextStats.accumulatedInjections.filter(
    (inj) => inj.category === 'task-coordination'
  ).length;
  const userMessagesCount = contextStats.accumulatedInjections.filter(
    (inj) => inj.category === 'user-message'
  ).length;

  // Calculate percentages for each category
  const claudeMdPercent =
    totalTokens > 0
      ? Math.min((tokensByCategory.claudeMd / totalTokens) * 100, 100).toFixed(1)
      : '0.0';
  const mentionedFilesPercent =
    totalTokens > 0
      ? Math.min((tokensByCategory.mentionedFiles / totalTokens) * 100, 100).toFixed(1)
      : '0.0';
  const toolOutputsPercent =
    totalTokens > 0
      ? Math.min((tokensByCategory.toolOutputs / totalTokens) * 100, 100).toFixed(1)
      : '0.0';
  const thinkingTextPercent =
    totalTokens > 0 ? Math.min((thinkingTextTokens / totalTokens) * 100, 100).toFixed(1) : '0.0';
  const taskCoordinationPercent =
    totalTokens > 0
      ? Math.min((tokensByCategory.taskCoordination / totalTokens) * 100, 100).toFixed(1)
      : '0.0';
  const userMessagesPercent =
    totalTokens > 0
      ? Math.min((tokensByCategory.userMessages / totalTokens) * 100, 100).toFixed(1)
      : '0.0';

  return (
    <div className="mt-1">
      {/* Divider */}
      <div className="my-1" style={{ borderTop: '1px solid var(--color-border-subtle)' }} />

      {/* Header - clickable to expand */}
      <div
        role="button"
        tabIndex={0}
        className="-mx-1 flex cursor-pointer items-center justify-between gap-3 rounded px-1 py-0.5 transition-colors hover:bg-white/5"
        onClick={() => setExpanded(!expanded)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setExpanded(!expanded);
          }
        }}
      >
        <div className="flex items-center gap-1" style={{ color: COLOR_TEXT_MUTED }}>
          <ChevronRight
            className={`size-3 shrink-0 transition-transform duration-150 ${expanded ? 'rotate-90' : ''}`}
          />
          <span className="whitespace-nowrap text-[10px]">Visible Context</span>
        </div>
        <span
          className="whitespace-nowrap text-[10px] tabular-nums"
          style={{ color: COLOR_TEXT_MUTED }}
        >
          {formatTokens(adjustedContextTotal)} ({contextPercent}%)
        </span>
      </div>

      {/* Expanded details */}
      {expanded && (
        <div className="mt-1 space-y-1.5 pl-4">
          {/* CLAUDE.md */}
          {tokensByCategory.claudeMd > 0 && (
            <div className="flex items-center justify-between text-[10px]">
              <span style={{ color: COLOR_TEXT_MUTED }}>
                CLAUDE.md <span className="opacity-60">×{claudeMdCount}</span>
              </span>
              <span className="tabular-nums" style={{ color: COLOR_TEXT_SECONDARY }}>
                {formatTokens(tokensByCategory.claudeMd)}{' '}
                <span className="opacity-60">({claudeMdPercent}%)</span>
              </span>
            </div>
          )}

          {/* Mentioned Files */}
          {tokensByCategory.mentionedFiles > 0 && (
            <div className="flex items-center justify-between text-[10px]">
              <span style={{ color: COLOR_TEXT_MUTED }}>
                @files <span className="opacity-60">×{mentionedFilesCount}</span>
              </span>
              <span className="tabular-nums" style={{ color: COLOR_TEXT_SECONDARY }}>
                {formatTokens(tokensByCategory.mentionedFiles)}{' '}
                <span className="opacity-60">({mentionedFilesPercent}%)</span>
              </span>
            </div>
          )}

          {/* Tool Outputs */}
          {tokensByCategory.toolOutputs > 0 && (
            <div className="flex items-center justify-between text-[10px]">
              <span style={{ color: COLOR_TEXT_MUTED }}>
                Tool Outputs <span className="opacity-60">×{toolOutputsCount}</span>
              </span>
              <span className="tabular-nums" style={{ color: COLOR_TEXT_SECONDARY }}>
                {formatTokens(tokensByCategory.toolOutputs)}{' '}
                <span className="opacity-60">({toolOutputsPercent}%)</span>
              </span>
            </div>
          )}

          {/* Task Coordination */}
          {tokensByCategory.taskCoordination > 0 && (
            <div className="flex items-center justify-between text-[10px]">
              <span style={{ color: COLOR_TEXT_MUTED }}>
                Task Coordination <span className="opacity-60">×{taskCoordinationCount}</span>
              </span>
              <span className="tabular-nums" style={{ color: COLOR_TEXT_SECONDARY }}>
                {formatTokens(tokensByCategory.taskCoordination)}{' '}
                <span className="opacity-60">({taskCoordinationPercent}%)</span>
              </span>
            </div>
          )}

          {/* User Messages */}
          {tokensByCategory.userMessages > 0 && (
            <div className="flex items-center justify-between text-[10px]">
              <span style={{ color: COLOR_TEXT_MUTED }}>
                User Messages <span className="opacity-60">×{userMessagesCount}</span>
              </span>
              <span className="tabular-nums" style={{ color: COLOR_TEXT_SECONDARY }}>
                {formatTokens(tokensByCategory.userMessages)}{' '}
                <span className="opacity-60">({userMessagesPercent}%)</span>
              </span>
            </div>
          )}

          {/* Thinking + Text */}
          {thinkingTextTokens > 0 && (
            <div className="flex items-center justify-between text-[10px]">
              <span style={{ color: COLOR_TEXT_MUTED }}>Thinking + Text</span>
              <span className="tabular-nums" style={{ color: COLOR_TEXT_SECONDARY }}>
                {formatTokens(thinkingTextTokens)}{' '}
                <span className="opacity-60">({thinkingTextPercent}%)</span>
              </span>
            </div>
          )}

          {/* Hint about session scope */}
          <div
            className="pt-0.5 text-[9px] italic"
            style={{ color: COLOR_TEXT_MUTED, opacity: 0.7 }}
          >
            Accumulated across entire session without duplication
          </div>
        </div>
      )}
    </div>
  );
};

/**
 * Expandable section showing per-API-call token breakdown.
 * Each call gets its own detailed view with model-specific pricing.
 */
const ApiCallsSection = ({
  apiCalls,
}: Readonly<{
  apiCalls: {
    input_tokens: number;
    output_tokens: number;
    cache_read_input_tokens: number;
    cache_creation_input_tokens: number;
    model?: string;
  }[];
}>): React.JSX.Element => {
  const [expanded, setExpanded] = useState(false);

  // Check if calls use different models
  const models = new Set(apiCalls.map((c) => c.model).filter(Boolean));
  const isMixedModel = models.size > 1;

  return (
    <div className="mt-1">
      <div className="my-1" style={{ borderTop: '1px solid var(--color-border-subtle)' }} />
      <div
        role="button"
        tabIndex={0}
        className="-mx-1 flex cursor-pointer items-center justify-between gap-3 rounded px-1 py-0.5 transition-colors hover:bg-white/5"
        onClick={() => setExpanded(!expanded)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setExpanded(!expanded);
          }
        }}
      >
        <div className="flex items-center gap-1" style={{ color: COLOR_TEXT_MUTED }}>
          <ChevronRight
            className={`size-3 shrink-0 transition-transform duration-150 ${expanded ? 'rotate-90' : ''}`}
          />
          <span className="whitespace-nowrap text-[10px]">API Calls</span>
        </div>
        <span
          className="whitespace-nowrap text-[10px] tabular-nums"
          style={{ color: COLOR_TEXT_MUTED }}
        >
          {apiCalls.length} calls{isMixedModel ? ' (mixed models)' : ''}
        </span>
      </div>

      {expanded && (
        <div className="mt-1 space-y-0 pl-2">
          {apiCalls.map((call, i) => (
            <ApiCallRow key={i} call={call} index={i} showModel={isMixedModel} />
          ))}
        </div>
      )}
    </div>
  );
};

/**
 * Single API call row with inline TokenUsageDisplay for full detail popover.
 */
const ApiCallRow = ({
  call,
  index,
  showModel,
}: Readonly<{
  call: {
    input_tokens: number;
    output_tokens: number;
    cache_read_input_tokens: number;
    cache_creation_input_tokens: number;
    model?: string;
  };
  index: number;
  showModel: boolean;
}>): React.JSX.Element => {
  const total =
    call.input_tokens +
    call.output_tokens +
    call.cache_read_input_tokens +
    call.cache_creation_input_tokens;
  const cost = calculateTokenCost(call, call.model);
  const modelInfo = call.model ? parseModelString(call.model) : null;

  return (
    <div
      className="flex items-center justify-between gap-2 rounded py-1"
      style={{ borderBottom: '1px solid var(--color-border-subtle)' }}
    >
      <div className="flex min-w-0 items-center gap-1.5">
        <span
          className="shrink-0 text-[10px] tabular-nums"
          style={{ color: COLOR_TEXT_MUTED, minWidth: '2.5em' }}
        >
          #{index + 1}
        </span>
        {showModel && modelInfo && (
          <span
            className={`shrink-0 text-[10px] ${getModelColorClass(modelInfo.family)}`}
          >
            {modelInfo.name}
          </span>
        )}
        <span className="truncate text-[10px] tabular-nums" style={{ color: COLOR_TEXT_MUTED }}>
          {formatTokens(total)}
        </span>
        <span className="shrink-0 text-[10px] tabular-nums" style={{ color: '#4ade80' }}>
          {formatCost(cost.totalCost)}
        </span>
      </div>
      <TokenUsageDisplay
        inputTokens={call.input_tokens}
        outputTokens={call.output_tokens}
        cacheReadTokens={call.cache_read_input_tokens}
        cacheCreationTokens={call.cache_creation_input_tokens}
        modelName={modelInfo?.name}
        modelFamily={modelInfo?.family}
        modelString={call.model}
        size="sm"
      />
    </div>
  );
};

export const TokenUsageDisplay = ({
  inputTokens,
  outputTokens,
  cacheReadTokens,
  cacheCreationTokens,
  thinkingTokens = 0,
  textOutputTokens = 0,
  modelName,
  modelFamily,
  modelString,
  size = 'sm',
  claudeMdStats,
  contextStats,
  phaseNumber,
  totalPhases,
  turnMetrics,
  apiCalls,
  monthlyLimitUsd,
  sessionCostUsd,
}: Readonly<TokenUsageDisplayProps>): React.JSX.Element => {
  const totalTokens = inputTokens + cacheReadTokens + cacheCreationTokens + outputTokens;
  const formattedTotal = formatTokens(totalTokens);

  // Turn-level totals (sum of all API calls) — falls back to last call values
  const turnInput = turnMetrics?.inputTokens ?? inputTokens;
  const turnOutput = turnMetrics?.outputTokens ?? outputTokens;
  const turnCacheRead = turnMetrics?.cacheReadTokens ?? cacheReadTokens;
  const turnCacheWrite = turnMetrics?.cacheCreationTokens ?? cacheCreationTokens;
  const turnTotalTokens = turnInput + turnOutput + turnCacheRead + turnCacheWrite;
  const hasMultipleCalls = turnMetrics != null && turnTotalTokens !== totalTokens;

  // Calculate cost for the last API call (shown in the per-category breakdown)
  const costBreakdown = React.useMemo(
    () =>
      calculateTokenCost(
        {
          input_tokens: inputTokens,
          output_tokens: outputTokens,
          cache_read_input_tokens: cacheReadTokens,
          cache_creation_input_tokens: cacheCreationTokens,
        },
        modelString
      ),
    [inputTokens, outputTokens, cacheReadTokens, cacheCreationTokens, modelString]
  );

  // Use the full turn cost (sum of all API calls) if provided, otherwise fall back to last call
  const turnCost = turnMetrics?.costUsd ?? costBreakdown.totalCost;

  // Get pricing info for display
  const pricing = React.useMemo(() => getModelPricing(modelString), [modelString]);

  // Virtual token count: each token type multiplied by its cost multiplier relative to base input
  // Uses turn-level totals (all API calls) for accurate billing representation
  const virtualTokens = React.useMemo(() => {
    const baseRate = pricing.inputPerMTok;
    if (baseRate === 0) return null;
    const inputMultiplier = 1;
    const outputMultiplier = pricing.outputPerMTok / baseRate;
    const cacheReadMultiplier = pricing.cacheReadPerMTok / baseRate;
    const cacheWriteMultiplier = pricing.cacheWritePerMTok / baseRate;

    return {
      input: Math.round(turnInput * inputMultiplier),
      output: Math.round(turnOutput * outputMultiplier),
      cacheRead: Math.round(turnCacheRead * cacheReadMultiplier),
      cacheWrite: Math.round(turnCacheWrite * cacheWriteMultiplier),
      total: Math.round(
        turnInput * inputMultiplier +
          turnOutput * outputMultiplier +
          turnCacheRead * cacheReadMultiplier +
          turnCacheWrite * cacheWriteMultiplier
      ),
      outputMultiplier,
      cacheReadMultiplier,
      cacheWriteMultiplier,
    };
  }, [turnInput, turnOutput, turnCacheRead, turnCacheWrite, pricing]);

  // Usage percentage against monthly limit
  const usagePercent =
    monthlyLimitUsd && sessionCostUsd ? Math.min((sessionCostUsd / monthlyLimitUsd) * 100, 100) : null;

  // Size-based classes
  const textSize = size === 'sm' ? 'text-xs' : 'text-sm';
  const iconSize = size === 'sm' ? 'w-3 h-3' : 'w-3.5 h-3.5';

  // Model color based on family
  const modelColorClass = modelFamily ? getModelColorClass(modelFamily) : '';

  // Use React state for hover instead of CSS group-hover to avoid
  // interference with parent components that also use the 'group' class
  const [showPopover, setShowPopover] = useState(false);
  const [popoverStyle, setPopoverStyle] = useState<React.CSSProperties>({});
  const [arrowStyle, setArrowStyle] = useState<React.CSSProperties>({});
  const containerRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const hideTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isDraggingRef = useRef(false);

  // Clear timeout helper
  const clearHideTimeout = (): void => {
    if (hideTimeoutRef.current) {
      clearTimeout(hideTimeoutRef.current);
      hideTimeoutRef.current = null;
    }
  };

  // Show popover immediately, clear any pending hide
  const handleMouseEnter = (): void => {
    clearHideTimeout();
    setShowPopover(true);
  };

  // Hide popover with delay (allows mouse to move to popover)
  const handleMouseLeave = (): void => {
    // Don't hide while dragging inside the popover
    if (isDraggingRef.current) return;
    clearHideTimeout();
    hideTimeoutRef.current = setTimeout(() => {
      setShowPopover(false);
    }, 150);
  };

  // Cleanup timeout on unmount and close on scroll
  useEffect(() => {
    return () => clearHideTimeout();
  }, []);

  // Close popover on scroll
  useEffect(() => {
    if (!showPopover) return;

    const handleScroll = (e: Event): void => {
      // Don't close if scrolling inside the popover
      if (popoverRef.current && e.target instanceof Node && popoverRef.current.contains(e.target)) {
        return;
      }
      setShowPopover(false);
    };

    window.addEventListener('scroll', handleScroll, true);
    return () => window.removeEventListener('scroll', handleScroll, true);
  }, [showPopover]);

  // Calculate popover position based on trigger element
  useEffect(() => {
    if (showPopover && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
      const popoverWidth = 220;
      const margin = 12;

      // Determine if popover should open left or right
      const openLeft = rect.left + popoverWidth > viewportWidth - 20;

      // Determine if popover should open above or below — pick whichever side has more room
      const spaceBelow = viewportHeight - rect.bottom - margin;
      const spaceAbove = rect.top - margin;
      const openAbove = spaceAbove > spaceBelow;

      const maxHeight = Math.max(openAbove ? spaceAbove : spaceBelow, 120) - 8;

      queueMicrotask(() => {
        setPopoverStyle({
          position: 'fixed',
          ...(openAbove ? { bottom: viewportHeight - rect.top + 4 } : { top: rect.bottom + 4 }),
          left: openLeft ? rect.right - popoverWidth : rect.left,
          minWidth: 200,
          maxWidth: 280,
          maxHeight,
          overflowY: 'auto',
          zIndex: 99999,
        });

        setArrowStyle({
          position: 'absolute',
          ...(openAbove
            ? {
                bottom: -4,
                borderRight: '1px solid var(--color-border)',
                borderBottom: '1px solid var(--color-border)',
                borderLeft: 'none',
                borderTop: 'none',
              }
            : {
                top: -4,
                borderLeft: '1px solid var(--color-border)',
                borderTop: '1px solid var(--color-border)',
                borderRight: 'none',
                borderBottom: 'none',
              }),
          [openLeft ? 'right' : 'left']: 8,
          width: 8,
          height: 8,
          transform: 'rotate(45deg)',
          backgroundColor: 'var(--color-surface-raised)',
        });
      });
    }
  }, [showPopover]);

  return (
    <div
      className={`inline-flex items-center gap-1 ${textSize}`}
      style={{ color: COLOR_TEXT_MUTED }}
    >
      <span className="font-medium">{formattedTotal}</span>
      {turnCost > 0 && (
        <span className="tabular-nums opacity-60" style={{ color: '#4ade80', fontSize: '0.65rem' }}>
          {formatCost(turnCost)}
        </span>
      )}
      {totalPhases && totalPhases > 1 && phaseNumber && (
        <span
          className="rounded px-1 py-0.5 text-[10px]"
          style={{ backgroundColor: 'rgba(99, 102, 241, 0.15)', color: '#818cf8' }}
        >
          Phase {phaseNumber}/{totalPhases}
        </span>
      )}
      <div
        ref={containerRef}
        role="button"
        tabIndex={0}
        className="relative"
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onFocus={handleMouseEnter}
        onBlur={(e) => {
          // Don't close if focus moved into the popover
          if (popoverRef.current?.contains(e.relatedTarget as Node)) return;
          handleMouseLeave();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setShowPopover(!showPopover);
          }
        }}
        aria-expanded={showPopover}
        aria-haspopup="true"
      >
        <Info
          className={`${iconSize} cursor-help transition-colors`}
          style={{ color: COLOR_TEXT_MUTED }}
        />
        {/* Popover - rendered via Portal to escape stacking context */}
        {showPopover &&
          createPortal(
            // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/click-events-have-key-events -- tooltip uses mouse handlers for hover/drag behavior, not interactive
            <div
              ref={popoverRef}
              role="tooltip"
              className="rounded-lg p-3 shadow-xl"
              style={{
                ...popoverStyle,
                backgroundColor: 'var(--color-surface-raised)',
                border: '1px solid var(--color-border)',
                boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.3)',
              }}
              onMouseEnter={handleMouseEnter}
              onMouseLeave={handleMouseLeave}
              onMouseDown={(e) => {
                e.stopPropagation();
                isDraggingRef.current = true;
                const handleMouseUp = (): void => {
                  isDraggingRef.current = false;
                  document.removeEventListener('mouseup', handleMouseUp);
                };
                document.addEventListener('mouseup', handleMouseUp);
              }}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Arrow pointer */}
              <div style={arrowStyle} />

              <div className="space-y-2 text-xs">
                {/* Input Tokens */}
                <div className="flex items-center justify-between">
                  <span style={{ color: COLOR_TEXT_MUTED }}>Input Tokens</span>
                  <span
                    className="font-medium tabular-nums"
                    style={{ color: COLOR_TEXT_SECONDARY }}
                  >
                    {formatTokensDetailed(inputTokens)}
                  </span>
                </div>

                {/* Cache Read */}
                <div className="flex items-center justify-between">
                  <span style={{ color: COLOR_TEXT_MUTED }}>Cache Read</span>
                  <span
                    className="font-medium tabular-nums"
                    style={{ color: COLOR_TEXT_SECONDARY }}
                  >
                    {formatTokensDetailed(cacheReadTokens)}
                  </span>
                </div>

                {/* Cache Write/Creation */}
                <div className="flex items-center justify-between">
                  <span style={{ color: COLOR_TEXT_MUTED }}>Cache Write</span>
                  <span
                    className="font-medium tabular-nums"
                    style={{ color: COLOR_TEXT_SECONDARY }}
                  >
                    {formatTokensDetailed(cacheCreationTokens)}
                  </span>
                </div>

                {/* Output Tokens */}
                <div className="flex items-center justify-between">
                  <span style={{ color: COLOR_TEXT_MUTED }}>Output Tokens</span>
                  <span
                    className="font-medium tabular-nums"
                    style={{ color: COLOR_TEXT_SECONDARY }}
                  >
                    {formatTokensDetailed(outputTokens)}
                  </span>
                </div>

                {/* Divider before Total */}
                <div
                  className="my-1"
                  style={{ borderTop: '1px solid var(--color-border-subtle)' }}
                />

                {/* Total (last call snapshot) */}
                <div className="flex items-center justify-between">
                  <span className="font-medium" style={{ color: COLOR_TEXT_SECONDARY }}>
                    {hasMultipleCalls ? 'Last Call' : 'Total'}
                  </span>
                  <span
                    className="font-medium tabular-nums"
                    style={{ color: 'var(--color-text-primary, var(--color-text))' }}
                  >
                    {formatTokensDetailed(totalTokens)}
                  </span>
                </div>

                {/* Turn total tokens (all API calls) - only when multiple calls */}
                {hasMultipleCalls && (
                  <div className="flex items-center justify-between">
                    <span className="font-medium" style={{ color: COLOR_TEXT_SECONDARY }}>
                      Turn Total{' '}
                      <span className="text-[10px] font-normal opacity-50">
                        (all calls)
                      </span>
                    </span>
                    <span
                      className="font-medium tabular-nums"
                      style={{ color: 'var(--color-text-primary, var(--color-text))' }}
                    >
                      {formatTokensDetailed(turnTotalTokens)}
                    </span>
                  </div>
                )}

                {/* Per-API-call breakdown (only when multiple calls in turn) */}
                {apiCalls && apiCalls.length > 1 && (
                  <ApiCallsSection apiCalls={apiCalls} />
                )}

                {/* Virtual Tokens (weighted by cost multipliers, uses turn totals) */}
                {virtualTokens && virtualTokens.total > 0 && (
                  <>
                    <div
                      className="my-1"
                      style={{ borderTop: '1px solid var(--color-border-subtle)' }}
                    />
                    <div className="flex items-center justify-between">
                      <span style={{ color: COLOR_TEXT_MUTED }}>
                        Input{' '}
                        <span className="opacity-50">×1</span>
                      </span>
                      <span
                        className="font-medium tabular-nums"
                        style={{ color: '#c084fc' }}
                      >
                        {formatTokensDetailed(virtualTokens.input)}
                      </span>
                    </div>
                    {cacheReadTokens > 0 && (
                      <div className="flex items-center justify-between">
                        <span style={{ color: COLOR_TEXT_MUTED }}>
                          Cache Read{' '}
                          <span className="opacity-50">
                            ×{virtualTokens.cacheReadMultiplier}
                          </span>
                        </span>
                        <span
                          className="font-medium tabular-nums"
                          style={{ color: '#c084fc' }}
                        >
                          {formatTokensDetailed(virtualTokens.cacheRead)}
                        </span>
                      </div>
                    )}
                    {cacheCreationTokens > 0 && (
                      <div className="flex items-center justify-between">
                        <span style={{ color: COLOR_TEXT_MUTED }}>
                          Cache Write{' '}
                          <span className="opacity-50">
                            ×{virtualTokens.cacheWriteMultiplier}
                          </span>
                        </span>
                        <span
                          className="font-medium tabular-nums"
                          style={{ color: '#c084fc' }}
                        >
                          {formatTokensDetailed(virtualTokens.cacheWrite)}
                        </span>
                      </div>
                    )}
                    <div className="flex items-center justify-between">
                      <span style={{ color: COLOR_TEXT_MUTED }}>
                        Output{' '}
                        <span className="opacity-50">
                          ×{virtualTokens.outputMultiplier}
                        </span>
                      </span>
                      <span
                        className="font-medium tabular-nums"
                        style={{ color: '#c084fc' }}
                      >
                        {formatTokensDetailed(virtualTokens.output)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="font-medium" style={{ color: COLOR_TEXT_SECONDARY }}>
                        Virtual Total
                      </span>
                      <span
                        className="font-medium tabular-nums"
                        style={{ color: '#c084fc' }}
                      >
                        {formatTokens(virtualTokens.total)}
                      </span>
                    </div>
                  </>
                )}

                {/* Cost Breakdown */}
                {turnCost > 0 && (
                  <>
                    <div
                      className="my-1"
                      style={{ borderTop: '1px solid var(--color-border-subtle)' }}
                    />

                    {/* Per-category costs */}
                    <div className="flex items-center justify-between">
                      <span style={{ color: COLOR_TEXT_MUTED }}>
                        Input Cost{' '}
                        <span className="opacity-50">
                          (${pricing.inputPerMTok}/M)
                        </span>
                      </span>
                      <span
                        className="font-medium tabular-nums"
                        style={{ color: '#4ade80' }}
                      >
                        {formatCost(costBreakdown.inputCost)}
                      </span>
                    </div>

                    {costBreakdown.cacheReadCost > 0 && (
                      <div className="flex items-center justify-between">
                        <span style={{ color: COLOR_TEXT_MUTED }}>
                          Cache Read{' '}
                          <span className="opacity-50">
                            (${pricing.cacheReadPerMTok}/M)
                          </span>
                        </span>
                        <span
                          className="font-medium tabular-nums"
                          style={{ color: '#4ade80' }}
                        >
                          {formatCost(costBreakdown.cacheReadCost)}
                        </span>
                      </div>
                    )}

                    {costBreakdown.cacheWriteCost > 0 && (
                      <div className="flex items-center justify-between">
                        <span style={{ color: COLOR_TEXT_MUTED }}>
                          Cache Write{' '}
                          <span className="opacity-50">
                            (${pricing.cacheWritePerMTok}/M)
                          </span>
                        </span>
                        <span
                          className="font-medium tabular-nums"
                          style={{ color: '#4ade80' }}
                        >
                          {formatCost(costBreakdown.cacheWriteCost)}
                        </span>
                      </div>
                    )}

                    <div className="flex items-center justify-between">
                      <span style={{ color: COLOR_TEXT_MUTED }}>
                        Output Cost{' '}
                        <span className="opacity-50">
                          (${pricing.outputPerMTok}/M)
                        </span>
                      </span>
                      <span
                        className="font-medium tabular-nums"
                        style={{ color: '#4ade80' }}
                      >
                        {formatCost(costBreakdown.outputCost)}
                      </span>
                    </div>

                    {/* Last call cost (when turn has multiple API calls) */}
                    {hasMultipleCalls && (
                      <div className="flex items-center justify-between">
                        <span style={{ color: COLOR_TEXT_MUTED }}>
                          Last Call
                        </span>
                        <span
                          className="font-medium tabular-nums"
                          style={{ color: '#4ade80' }}
                        >
                          {formatCost(costBreakdown.totalCost)}
                        </span>
                      </div>
                    )}

                    {/* Total turn cost (sum of all API calls) */}
                    <div className="flex items-center justify-between">
                      <span className="font-medium" style={{ color: COLOR_TEXT_SECONDARY }}>
                        Turn Cost
                      </span>
                      <span
                        className="font-medium tabular-nums"
                        style={{ color: '#4ade80' }}
                      >
                        {formatCost(turnCost)}
                      </span>
                    </div>

                    {/* Session cost + usage % */}
                    {sessionCostUsd != null && sessionCostUsd > 0 && (
                      <div className="flex items-center justify-between">
                        <span className="font-medium" style={{ color: COLOR_TEXT_SECONDARY }}>
                          Session Cost
                        </span>
                        <span
                          className="font-medium tabular-nums"
                          style={{ color: '#4ade80' }}
                        >
                          {formatCost(sessionCostUsd)}
                        </span>
                      </div>
                    )}

                    {/* Usage bar */}
                    {usagePercent !== null && monthlyLimitUsd && (
                      <div className="mt-1">
                        <div className="flex items-center justify-between text-[10px]">
                          <span style={{ color: COLOR_TEXT_MUTED }}>Monthly Limit</span>
                          <span className="tabular-nums" style={{ color: COLOR_TEXT_SECONDARY }}>
                            {formatCost(sessionCostUsd)} / {formatCost(monthlyLimitUsd)}{' '}
                            <span className="opacity-60">({usagePercent.toFixed(1)}%)</span>
                          </span>
                        </div>
                        <div
                          className="mt-1 h-1.5 w-full overflow-hidden rounded-full"
                          style={{ backgroundColor: 'rgba(255, 255, 255, 0.08)' }}
                        >
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${usagePercent}%`,
                              backgroundColor:
                                usagePercent > 90
                                  ? '#ef4444'
                                  : usagePercent > 70
                                    ? '#f59e0b'
                                    : '#4ade80',
                            }}
                          />
                        </div>
                      </div>
                    )}
                  </>
                )}

                {/* Visible Context Breakdown - expandable section */}
                {contextStats &&
                  (contextStats.totalEstimatedTokens > 0 ||
                    thinkingTokens > 0 ||
                    textOutputTokens > 0) && (
                    <SessionContextSection
                      contextStats={contextStats}
                      totalTokens={totalTokens}
                      thinkingTokens={thinkingTokens}
                      textOutputTokens={textOutputTokens}
                    />
                  )}

                {/* CLAUDE.md Breakdown - fallback when contextStats not provided (deprecated) */}
                {!contextStats && claudeMdStats && (
                  <div
                    className="mt-1 flex items-center justify-between text-[10px]"
                    style={{ color: COLOR_TEXT_MUTED }}
                  >
                    <span className="whitespace-nowrap italic">
                      incl. CLAUDE.md ×{claudeMdStats.accumulatedCount}
                    </span>
                    <span className="tabular-nums">
                      {totalTokens > 0
                        ? ((claudeMdStats.totalEstimatedTokens / totalTokens) * 100).toFixed(1)
                        : '0.0'}
                      %
                    </span>
                  </div>
                )}

                {/* Model Info (optional) */}
                {modelName && (
                  <>
                    <div
                      className="my-1"
                      style={{ borderTop: '1px solid var(--color-border-subtle)' }}
                    />
                    <div className="flex items-center justify-between">
                      <span style={{ color: COLOR_TEXT_MUTED }}>Model</span>
                      <span
                        className={`font-medium ${modelColorClass}`}
                        style={!modelColorClass ? { color: COLOR_TEXT_SECONDARY } : {}}
                      >
                        {modelName}
                      </span>
                    </div>
                  </>
                )}
              </div>
            </div>,
            document.body
          )}
      </div>
    </div>
  );
};
