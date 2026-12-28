import type { StareKind } from '@mocha/core';

/**
 * The kinds of stare, written out here because a value import from core would
 * pull the whole core library into the preload bundle; only core's type is
 * imported. A test checks that this is every StareKind.
 */
export const STARE_KINDS = ['stare', 'startle'] as const satisfies readonly StareKind[];

/** What main tells the overlay: a stare begins, or the one on show ends. */
export type StareChangeKind = StareKind | 'end';

export interface StareChange {
  kind: StareChangeKind;
  /** With Reduce motion on, swap at once: no hop in or out. */
  instant?: boolean;
}

const CHANGE_KINDS: readonly unknown[] = [...STARE_KINDS, 'end'];

/**
 * Reads what arrived from main as a StareChange, keeping only known values:
 * a kind from the list and, if given, a boolean `instant`. Anything else is
 * dropped (undefined), so the page never acts on odd data.
 */
export function parseStareChange(value: unknown): StareChange | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const { kind, instant } = value as Record<string, unknown>;
  if (!CHANGE_KINDS.includes(kind)) return undefined;
  if (instant === undefined) return { kind: kind as StareChangeKind };
  if (typeof instant !== 'boolean') return undefined;
  return { kind: kind as StareChangeKind, instant };
}
