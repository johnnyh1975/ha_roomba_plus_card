import { HomeAssistant, HAState, RobotCapabilities, CardConfig } from '../src/types';

export function st(state: string, attributes: Record<string, unknown> = {}): HAState {
  return { entity_id: '', state, attributes, last_changed: '2025-05-14T10:00:00Z', last_updated: '2025-05-14T10:00:00Z' };
}

export function makeHass(states: Record<string, Partial<HAState>> = {}): HomeAssistant {
  return {
    states: Object.fromEntries(
      Object.entries(states).map(([id, partial]) => [
        id,
        { entity_id: id, state: 'unavailable', attributes: {}, last_changed: '2025-05-14T10:00:00Z', last_updated: '2025-05-14T10:00:00Z', ...partial },
      ])
    ),
    callService: async () => {},
    callWS: async () => ({ config_entry_id: 'test-entry' }),
    fetchWithAuth: async () => ({ ok: true, json: async () => [] } as unknown as Response),
    language: 'en',
    config: { unit_system: { length: 'ft' } },
  };
}

export const defaultCaps: RobotCapabilities = {
  hasArea: false,
  hasSmartZones: false, hasRoomsMap: false,
  hasProblemZone: false,
  isMop: false, hasMissionActive: false,
  // v1.3
  hasCleaningSpeedTrend: false, hasBatteryRetention: false, hasWifiFloor: false,
  hasCoveragePct: false, hasBatteryEol: false, hasConsecutiveSkips: false,
  hasMopBehavior: false,
  // v2.2+ Tier 1
  hasCoverageImage: false,
  // Tier 2
  hasDirtDensity: false,
  // v1.6
  hasCleanedRooms: false, hasDemandBlocked: false, hasEnergyConsumption: false,
  hasOptimalWindow: false,
  // v2.0
  hasRobotHealthScore: false, hasNavStats: false,
  hasMissionProgressSensor: false, hasAlignment: false,
  // v2.1.0
  hasFirmware: false, hasPositionTracker: false,
  // v2.3.0
  hasRoomsOverdue: false,
  hasZoneOverlays: false, hasDoorMarkers: false, hasFurnitureShadows: false,
  hasDirtCorrelation: false,
  // v2.4.0
  hasRoomAccess: false,
};

export const fullCaps: RobotCapabilities = {
  hasArea: true,
  hasSmartZones: true, hasRoomsMap: false,
  hasProblemZone: true,
  isMop: false, hasMissionActive: true,
  // v1.3
  hasCleaningSpeedTrend: true, hasBatteryRetention: true, hasWifiFloor: true,
  hasCoveragePct: true, hasBatteryEol: true, hasConsecutiveSkips: true,
  hasMopBehavior: false,
  // v2.2+ Tier 1
  hasCoverageImage: false,
  // Tier 2
  hasDirtDensity: false,
  // v1.6
  hasCleanedRooms: true, hasDemandBlocked: true, hasEnergyConsumption: true,
  hasOptimalWindow: true,
  // v2.0
  hasRobotHealthScore: true, hasNavStats: true,
  hasMissionProgressSensor: true, hasAlignment: false,
  // v2.1.0
  hasFirmware: true, hasPositionTracker: true,
  // v2.3.0
  hasRoomsOverdue: true,
  hasZoneOverlays: false, hasDoorMarkers: false, hasFurnitureShadows: false,
  hasDirtCorrelation: false,
  // v2.4.0
  hasRoomAccess: false,
};

export const baseConfig: CardConfig = {
  entity: 'vacuum.roomba',
};

/** A string as a literal inside a RegExp: every metacharacter escaped,
 *  backslash included (CodeQL js/incomplete-sanitization, alert #1). */
export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
