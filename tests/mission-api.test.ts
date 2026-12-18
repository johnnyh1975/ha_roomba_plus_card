import { describe, it, expect, vi } from 'vitest';
import { MissionApiClient } from '../src/mission-api';
import type { HomeAssistant, CardConfig } from '../src/types';

function makeHass(overrides?: Partial<HomeAssistant>): HomeAssistant {
  return {
    states: {},
    callService: vi.fn(),
    callWS: vi.fn().mockResolvedValue({ config_entry_id: 'entry-abc' }),
    fetchWithAuth: vi.fn().mockResolvedValue({ ok: true, json: async () => [] } as unknown as Response),
    language: 'en',
    config: { unit_system: { length: 'ft' } },
    ...overrides,
  };
}

const baseConfig: CardConfig = { entity: 'vacuum.roomba' };

describe('MissionApiClient — F3: entityId resolution', () => {
  it('uses config.entity when no explicit entityId passed', async () => {
    const hass = makeHass();
    const client = new MissionApiClient(hass, baseConfig);
    await client.fetchSummary(7);
    expect(hass.callWS).toHaveBeenCalledWith(
      expect.objectContaining({ entity_id: 'vacuum.roomba' })
    );
  });

  it('uses explicit entityId when provided (multi-robot)', async () => {
    const hass = makeHass();
    const client = new MissionApiClient(hass, baseConfig, 'vacuum.braava');
    await client.fetchSummary(7);
    expect(hass.callWS).toHaveBeenCalledWith(
      expect.objectContaining({ entity_id: 'vacuum.braava' })
    );
  });

  it('caches entryId — callWS called only once across multiple fetches', async () => {
    const hass = makeHass();
    const client = new MissionApiClient(hass, baseConfig);
    await client.fetchSummary(7);
    await client.fetchSummary(14);
    expect(hass.callWS).toHaveBeenCalledTimes(1);
  });
});

describe('MissionApiClient — F4: fetchRecords', () => {
  it('fetchRecords calls format=records endpoint', async () => {
    const hass = makeHass();
    const client = new MissionApiClient(hass, baseConfig);
    await client.fetchRecords(7);
    expect(hass.fetchWithAuth).toHaveBeenCalledWith(
      expect.stringContaining('format=records')
    );
  });

  it('fetchRecords returns empty array (not throws) on non-ok response', async () => {
    const hass = makeHass({
      fetchWithAuth: vi.fn().mockResolvedValue({ ok: false, status: 404 } as unknown as Response),
    });
    const client = new MissionApiClient(hass, baseConfig);
    const result = await client.fetchRecords(7);
    expect(result).toEqual([]);
  });

  it('fetchSummary calls format=summary endpoint', async () => {
    const hass = makeHass();
    const client = new MissionApiClient(hass, baseConfig);
    await client.fetchSummary(14);
    expect(hass.fetchWithAuth).toHaveBeenCalledWith(
      expect.stringContaining('format=summary')
    );
  });
});

describe('MissionApiClient.fetchHazards()', () => {
  it('calls format=hazards endpoint with entry_id', async () => {
    const hass = makeHass();
    const client = new MissionApiClient(hass, baseConfig);
    await client.fetchHazards();
    expect(hass.fetchWithAuth).toHaveBeenCalledWith(
      expect.stringContaining('format=hazards')
    );
    expect(hass.fetchWithAuth).toHaveBeenCalledWith(
      expect.stringContaining('entry-abc')
    );
  });

  it('returns empty array (not throws) on non-ok response', async () => {
    // Graceful degradation: pre-v2.2 integration returns 400 for unknown format
    const hass = makeHass({
      fetchWithAuth: vi.fn().mockResolvedValue({ ok: false, status: 400 } as unknown as Response),
    });
    const client = new MissionApiClient(hass, baseConfig);
    const result = await client.fetchHazards();
    expect(result).toEqual([]);
  });

  it('returns hazard records on successful response', async () => {
    const hazards = [
      { gx: 3, gy: 5, x_mm: 450, y_mm: 750, stuck_count: 4,
        room_name: 'Kitchen', bearing_deg: 45, distance_mm: 870, source: 'stuck_events' },
    ];
    const hass = makeHass({
      fetchWithAuth: vi.fn().mockResolvedValue({
        ok: true, json: async () => hazards,
      } as unknown as Response),
    });
    const client = new MissionApiClient(hass, baseConfig);
    const result = await client.fetchHazards();
    expect(result).toEqual(hazards);
  });
});

describe('fetchExplain (v2.2.0 F1)', () => {
  it('fetches the explain endpoint with encoded mission id', async () => {
    const explain = { mission_id: 'm 2', is_anomalous: false, anomaly_reason: null, robot_lifted: false, error_code: null, recommended_action: null };
    const hass = {
      callWS: vi.fn().mockResolvedValue({ config_entry_id: 'entry-abc' }),
      fetchWithAuth: vi.fn().mockResolvedValue({ ok: true, json: async () => explain } as unknown as Response),
    } as unknown as HomeAssistant;
    const client = new MissionApiClient(hass, baseConfig, 'vacuum.roomba');
    const result = await client.fetchExplain('m 2');
    expect(hass.fetchWithAuth).toHaveBeenCalledWith('/api/roomba_plus/entry-abc/mission/m%202/explain');
    expect(result).toEqual(explain);
  });

  it('returns null on 404 (endpoint absent on ≤ 3.1.x, or mission not found)', async () => {
    const hass = {
      callWS: vi.fn().mockResolvedValue({ config_entry_id: 'entry-abc' }),
      fetchWithAuth: vi.fn().mockResolvedValue({ ok: false, status: 404 } as unknown as Response),
    } as unknown as HomeAssistant;
    const client = new MissionApiClient(hass, baseConfig, 'vacuum.roomba');
    expect(await client.fetchExplain('m1')).toBeNull();
  });
});

describe('fetchPath (v2.2.0 F4)', () => {
  it('fetches the path endpoint by nMssn', async () => {
    const path = { nMssn: 425, path: [{ room: 'Kitchen', time: '2026-06-26T09:05:00+02:00' }] };
    const hass = {
      callWS: vi.fn().mockResolvedValue({ config_entry_id: 'entry-abc' }),
      fetchWithAuth: vi.fn().mockResolvedValue({ ok: true, json: async () => path } as unknown as Response),
    } as unknown as HomeAssistant;
    const client = new MissionApiClient(hass, baseConfig, 'vacuum.roomba');
    const result = await client.fetchPath(425);
    expect(hass.fetchWithAuth).toHaveBeenCalledWith('/api/roomba_plus/entry-abc/mission/425/path');
    expect(result).toEqual(path);
  });

  it('returns null on non-OK', async () => {
    const hass = {
      callWS: vi.fn().mockResolvedValue({ config_entry_id: 'entry-abc' }),
      fetchWithAuth: vi.fn().mockResolvedValue({ ok: false, status: 404 } as unknown as Response),
    } as unknown as HomeAssistant;
    const client = new MissionApiClient(hass, baseConfig, 'vacuum.roomba');
    expect(await client.fetchPath(999)).toBeNull();
  });
});

describe('fetchMissionMap (v2.3.0 MISSION-MAP)', () => {
  it('fetches the map.json endpoint with encoded record id and returns ok status', async () => {
    const payload = {
      record_id: 'm_1', mission_id: 'abc', nmssn: 42, pmap_id: 'p1', pmapv_id: 'v1',
      point_area_m: [0.1049, 0.1049], coverage_mm: [[100, 200]], rooms: { Kitchen: [[0, 0], [1000, 0], [1000, 1000]] },
    };
    const hass = {
      callWS: vi.fn().mockResolvedValue({ config_entry_id: 'entry-abc' }),
      fetchWithAuth: vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => payload } as unknown as Response),
    } as unknown as HomeAssistant;
    const client = new MissionApiClient(hass, baseConfig, 'vacuum.roomba');
    const result = await client.fetchMissionMap('m 1');
    expect(hass.fetchWithAuth).toHaveBeenCalledWith('/api/roomba_plus/entry-abc/missions/m%201/map.json');
    expect(result).toEqual({ status: 'ok', data: payload });
  });

  it('returns status "absent" on 404 (no coverage layer — honest absence, not an error)', async () => {
    const hass = {
      callWS: vi.fn().mockResolvedValue({ config_entry_id: 'entry-abc' }),
      fetchWithAuth: vi.fn().mockResolvedValue({ ok: false, status: 404 } as unknown as Response),
    } as unknown as HomeAssistant;
    const client = new MissionApiClient(hass, baseConfig, 'vacuum.roomba');
    expect(await client.fetchMissionMap('m1')).toEqual({ status: 'absent' });
  });

  it('returns status "error" on 409 (map/mission mismatch)', async () => {
    const hass = {
      callWS: vi.fn().mockResolvedValue({ config_entry_id: 'entry-abc' }),
      fetchWithAuth: vi.fn().mockResolvedValue({ ok: false, status: 409 } as unknown as Response),
    } as unknown as HomeAssistant;
    const client = new MissionApiClient(hass, baseConfig, 'vacuum.roomba');
    expect(await client.fetchMissionMap('m1')).toEqual({ status: 'error' });
  });

  it('returns status "error" on 502 (cloud transport failure)', async () => {
    const hass = {
      callWS: vi.fn().mockResolvedValue({ config_entry_id: 'entry-abc' }),
      fetchWithAuth: vi.fn().mockResolvedValue({ ok: false, status: 502 } as unknown as Response),
    } as unknown as HomeAssistant;
    const client = new MissionApiClient(hass, baseConfig, 'vacuum.roomba');
    expect(await client.fetchMissionMap('m1')).toEqual({ status: 'error' });
  });

  it('returns status "error" on a network exception (fetchWithAuth throws)', async () => {
    const hass = {
      callWS: vi.fn().mockResolvedValue({ config_entry_id: 'entry-abc' }),
      fetchWithAuth: vi.fn().mockRejectedValue(new Error('network down')),
    } as unknown as HomeAssistant;
    const client = new MissionApiClient(hass, baseConfig, 'vacuum.roomba');
    expect(await client.fetchMissionMap('m1')).toEqual({ status: 'error' });
  });

  it('returns status "error" when the response body is not valid JSON', async () => {
    const hass = {
      callWS: vi.fn().mockResolvedValue({ config_entry_id: 'entry-abc' }),
      fetchWithAuth: vi.fn().mockResolvedValue({
        ok: true, status: 200, json: async () => { throw new Error('bad json'); },
      } as unknown as Response),
    } as unknown as HomeAssistant;
    const client = new MissionApiClient(hass, baseConfig, 'vacuum.roomba');
    expect(await client.fetchMissionMap('m1')).toEqual({ status: 'error' });
  });
});

// ── v3.0.3 (C7): household answer of another shape ────────────────────────
describe('MissionApiClient.fetchHousehold — shape check (C7)', () => {
  const answer = (body: unknown) => makeHass({
    fetchWithAuth: vi.fn().mockResolvedValue({ ok: true, json: async () => body } as unknown as Response),
  });
  it('an array or an object without robots is no household summary', async () => {
    expect(await new MissionApiClient(answer([]), baseConfig).fetchHousehold(7)).toBeNull();
    expect(await new MissionApiClient(answer({ period_days: 7 }), baseConfig).fetchHousehold(7)).toBeNull();
  });
  it('a real summary passes', async () => {
    const body = { period_days: 7, robots: [], total: {} };
    expect(await new MissionApiClient(answer(body), baseConfig).fetchHousehold(7)).toEqual(body);
  });
});

// ── v3.3 (M7): the REST API version every answer carries ─────────────────
import { beforeEach } from 'vitest';
import { apiVersionSeen, _resetApiVersionSeen, API_VERSION_HEADER } from '../src/mission-api';

describe('MissionApiClient — REST API version (M7)', () => {
  beforeEach(() => _resetApiVersionSeen());
  const answer = (headers: Record<string, string>) =>
    ({ ok: true, status: 200, headers: new Headers(headers), json: async () => ({}) }) as unknown as Response;

  it('is unknown before the first answer', () => {
    expect(apiVersionSeen()).toBeUndefined();
  });

  it('comes from every answer, not only the history ones', async () => {
    const hass = makeHass({ fetchWithAuth: vi.fn().mockResolvedValue(answer({ [API_VERSION_HEADER]: '2' })) });
    await new MissionApiClient(hass, baseConfig).fetchExplain('m1');
    expect(apiVersionSeen()).toBe(2);
  });

  it('an answer without the header leaves it as it was (before 4.6, or an error from a proxy)', async () => {
    const fetchWithAuth = vi.fn().mockResolvedValueOnce(answer({})).mockResolvedValueOnce(answer({ [API_VERSION_HEADER]: '2' }))
      .mockResolvedValueOnce({ ok: false, status: 401, headers: new Headers({}), json: async () => ({}) });
    const client = new MissionApiClient(makeHass({ fetchWithAuth }), baseConfig);
    await client.fetchPath(7);
    expect(apiVersionSeen()).toBeUndefined();
    await client.fetchPath(7);
    await client.fetchPath(7);
    expect(apiVersionSeen()).toBe(2);
  });
});

// v3.4: the Plan tab's two sources.
describe('MissionApiClient — plans', () => {
  const resp = (status: number, body: unknown) => ({ ok: status >= 200 && status < 300, status, json: async () => body } as unknown as Response);
  it('/schedules: the answer; 404 (Roomba+ before 4.9) is no answer; another failure throws', async () => {
    const hass = makeHass({ fetchWithAuth: vi.fn().mockResolvedValue(resp(200, { schedules: [] })) });
    const client = new MissionApiClient(hass, baseConfig);
    await expect(client.fetchSchedules()).resolves.toEqual({ schedules: [] });
    expect(hass.fetchWithAuth).toHaveBeenCalledWith('/api/roomba_plus/entry-abc/schedules');
    (hass.fetchWithAuth as ReturnType<typeof vi.fn>).mockResolvedValue(resp(404, null));
    await expect(client.fetchSchedules()).resolves.toBeUndefined();
    // Review P5: 4.9 answers 503 while starting and on Prime before its
    // first read — not ready yet, the calendar stands in.
    (hass.fetchWithAuth as ReturnType<typeof vi.fn>).mockResolvedValue(resp(503, null));
    await expect(client.fetchSchedules()).resolves.toBeUndefined();
    (hass.fetchWithAuth as ReturnType<typeof vi.fn>).mockResolvedValue(resp(500, null));
    await expect(client.fetchSchedules()).rejects.toThrow('HTTP 500');
  });
  it('a calendar\'s events over a span, through Home Assistant\'s own calendar API', async () => {
    const hass = makeHass({ fetchWithAuth: vi.fn().mockResolvedValue(resp(200, [{ uid: 'mon' }])) });
    const client = new MissionApiClient(hass, baseConfig);
    const events = await client.fetchCalendarEvents('calendar.roomba_schedule', new Date('2026-12-07T00:00:00Z'), new Date('2026-12-14T00:00:00Z'));
    expect(events).toEqual([{ uid: 'mon' }]);
    expect(hass.fetchWithAuth).toHaveBeenCalledWith(
      '/api/calendars/calendar.roomba_schedule?start=2026-12-07T00%3A00%3A00.000Z&end=2026-12-14T00%3A00%3A00.000Z');
    (hass.fetchWithAuth as ReturnType<typeof vi.fn>).mockResolvedValue(resp(200, { not: 'a list' }));
    await expect(client.fetchCalendarEvents('calendar.x', new Date(), new Date())).resolves.toEqual([]);
    (hass.fetchWithAuth as ReturnType<typeof vi.fn>).mockResolvedValue(resp(403, null));
    await expect(client.fetchCalendarEvents('calendar.x', new Date(), new Date())).rejects.toThrow('HTTP 403');
  });
});
