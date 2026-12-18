/**
 * action-plan.ts — R3 (refactor)
 *
 * Pure classification of a header/control action string into one of a few
 * shapes the imperative shell knows how to execute. Extracted from
 * handleAction so the dispatch decisions — which action maps to which
 * domain/service, which is a local-UI toggle, which needs the pulse timing —
 * are unit-testable without the DOM/custom element.
 *
 * The actual side effects (callService, timers, render, loading/error flags)
 * stay on the class in named run* methods. This module decides WHAT; the shell
 * does it.
 */

export type ActionPlan =
  | { kind: 'open-clean' }
  | { kind: 'repeat-last' }
  | { kind: 'vacuum'; domain: string; service: string; action: string; pulse: boolean }
  | { kind: 'noop' };

/**
 * Vacuum domain service map. Verbatim from the original handleAction actionMap.
 * - resume/retry both map to vacuum.start (iRobot treats start-from-error as
 *   resume/retry).
 * - stop is the Paused state's third button.
 */
export const VACUUM_ACTION_MAP: Record<string, [domain: string, service: string]> = {
  start:       ['vacuum', 'start'],
  pause:       ['vacuum', 'pause'],
  resume:      ['vacuum', 'start'],
  return_home: ['vacuum', 'return_to_base'],
  locate:      ['vacuum', 'locate'],
  stop:        ['vacuum', 'stop'],
  retry:       ['vacuum', 'start'],
  // I34 (Roomba+ 4.9.0b7): drops a start that waits for the battery or
  // the blocking sensors.
  'cancel-waiting': ['roomba_plus', 'cancel_waiting_start'],
};

/** Classify an action string. Unknown actions → noop (matches original early return). */
export function planAction(action: string): ActionPlan {
  // v3.2 (R1): "Choose…" opens the clean dialog; the room picker and the
  // header's "Clean N rooms" are gone.
  if (action === 'open-clean')         return { kind: 'open-clean' };
  if (action === 'repeat-last')        return { kind: 'repeat-last' };

  const mapping = VACUUM_ACTION_MAP[action];
  if (!mapping) return { kind: 'noop' };
  const [domain, service] = mapping;
  // locate gets a fixed 2s "pulse" reset; all other vacuum actions use the
  // 5s safety-net timer + immediate reset on resolve.
  return { kind: 'vacuum', domain, service, action, pulse: action === 'locate' };
}
