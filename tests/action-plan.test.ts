/**
 * R3 — action-plan tests.
 */
import { describe, it, expect } from 'vitest';
import { planAction, VACUUM_ACTION_MAP } from '../src/action-plan';

describe('planAction — special cases', () => {
  it('open-clean (v3.2: the header opens the clean dialog)', () => {
    expect(planAction('open-clean')).toEqual({ kind: 'open-clean' });
  });
  it('the 3.1 room picker actions are gone', () => {
    expect(planAction('clean-selected')).toEqual({ kind: 'noop' });
    expect(planAction('toggle-room-picker')).toEqual({ kind: 'noop' });
  });
  it('repeat-last', () => {
    expect(planAction('repeat-last')).toEqual({ kind: 'repeat-last' });
  });
  it('unknown action → noop', () => {
    expect(planAction('frobnicate')).toEqual({ kind: 'noop' });
    expect(planAction('')).toEqual({ kind: 'noop' });
  });
});

describe('planAction — vacuum actions', () => {
  it('maps start/pause/return_home/stop to their services without pulse', () => {
    expect(planAction('start')).toEqual({ kind: 'vacuum', domain: 'vacuum', service: 'start', action: 'start', pulse: false });
    expect(planAction('pause')).toMatchObject({ service: 'pause', pulse: false });
    expect(planAction('return_home')).toMatchObject({ service: 'return_to_base', pulse: false });
    expect(planAction('stop')).toMatchObject({ service: 'stop', pulse: false });
  });

  it('resume and retry both map to vacuum.start', () => {
    expect(planAction('resume')).toMatchObject({ domain: 'vacuum', service: 'start' });
    expect(planAction('retry')).toMatchObject({ domain: 'vacuum', service: 'start' });
  });

  it('locate is the only pulse action', () => {
    expect(planAction('locate')).toEqual({ kind: 'vacuum', domain: 'vacuum', service: 'locate', action: 'locate', pulse: true });
  });

  it('VACUUM_ACTION_MAP has exactly the expected keys', () => {
    expect(Object.keys(VACUUM_ACTION_MAP).sort()).toEqual(
      ['cancel-waiting', 'locate', 'pause', 'resume', 'retry', 'return_home', 'start', 'stop'].sort(),
    );
  });

  it('cancel-waiting is Roomba+ cancel_waiting_start (I34), not vacuum.stop', () => {
    expect(planAction('cancel-waiting')).toEqual({ kind: 'vacuum', domain: 'roomba_plus', service: 'cancel_waiting_start', action: 'cancel-waiting', pulse: false });
  });
});
