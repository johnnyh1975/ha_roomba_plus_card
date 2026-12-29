import { html, nothing, TemplateResult } from 'lit-html';
import { HomeAssistant, CardConfig, RobotCapabilities } from '../types.js';
import { robot } from '../registry.js';
import { errorRole, readinessRole } from '../robot-model.js';
import { normalisedWifiFloor } from '../heatmap.js';
import { t, resolveLang } from '../i18n/index.js';

/**
 * v2.0: each alert is tagged with the tab whose badge it should surface on,
 * per the plan's example ("A WiFi floor problem gets a badge on History.
 * A maintenance alert gets a badge on Health."). Priority 1 (live error) is
 * tagged 'none' — it's already surfaced continuously via the persistent
 * header's Error state, so a duplicate tab badge would be redundant noise.
 */
export type AlertCategory = 'history' | 'health' | 'none';

interface Alert {
  priority: number;
  text: string;
  subtext?: string;
  category: AlertCategory;
  /** v3.3: what the note is about, where the To-do list can say the same. */
  about?: 'bin' | 'error';
  /** v3.3: a further line (an error's what-to-do). */
  action?: string;
  /** v3.3: iRobot's help article for an error, https only. */
  helpUrl?: string;
}

/**
 * v2.0: collects every currently-active alert condition, tagged by category.
 * Exported (not just used internally by renderAlertZone) so the tab bar can
 * derive badge state from the exact same thresholds — avoiding a second,
 * separately-maintained copy of "ratio > 1.5" / "nav_quality < 60" style
 * conditions drifting out of sync with the banner logic. This is the same
 * principle the integration itself applies to mission_progress
 * (single source of truth for elapsed/estimate calculations).
 */
export function collectAlerts(
  hass: HomeAssistant,
  caps: RobotCapabilities,
  robotName: string,
): Alert[] {
  const n = robotName;
  const lang = resolveLang(hass.language);
  const alerts: Alert[] = [];

  // Priority 1 — error. Tagged 'none': already live in the persistent header.
  //
  // v2.2.0 B1: gate on the vacuum entity's ACTIVE error, not on
  // sensor.*_last_error_code alone. That sensor is deliberately persistent
  // ("last error" — it keeps its value after the error is resolved, paired
  // with last_error_at). The integration's vacuum entity only carries the
  // `error_code` attribute while an error is live (vacuum.py: attribute is
  // set from roombapy's current error_code and disappears on resolution),
  // and its state is 'error' when the activity mapping reports one. Field
  // report: a brush-jam banner stayed on the Health tab for a week after
  // the jam was physically cleared. The resolved error now renders as a
  // muted informational line in the Health zone instead (see health-zone.ts).
  // v3.0 B2: one error role for both generations (robot-model.ts
  // errorRole): Prime from the error sensor's help-catalogue words; Classic
  // live only while the `error` sensor says so — the vacuum's error_code
  // attribute outlives the error after docking (sensor_helpers.py:150), which
  // kept a banner up for days. Words: Classic last_error_code `label` (from
  // Roomba+ 4.8.0b4), `description` and `action`.
  const e = errorRole(hass, n, robot(hass, n));
  if (e.active) {
    const label = e.title ? e.title
      : e.code ? t(lang, 'alert.errorFallback', { code: e.code })
      : '';
    // v3.3: what it is and what to do, both — up to 3.2 only the first of
    // the two. With Roomba+ 4.8.0b4 these are our words where the app only
    // pointed to a guide.
    const sub = e.description ?? e.action;
    const action = e.description && e.action && e.action !== e.description ? e.action : null;
    alerts.push({
      priority: 1,
      text: label ? t(lang, 'alert.errorPrefixed', { label }) : t(lang, 'header.robotErrorCheckApp'),
      subtext: sub ? sub : undefined,
      action: action ? action : undefined,
      helpUrl: e.helpUrl ?? undefined,
      category: 'none',
      about: 'error',
    });
  }

  // Priority 2 — bin full / bin missing (v3.0.1, #33). Health.
  //
  // Its own alert: up to 3.0.0 the bin-full text lived inside the
  // maintenance-due branch, so a full bin on a robot with fresh parts showed
  // nothing at all (field report @azrael-229, i7+). Read from the binary
  // sensors where they exist — `bin_full` (Classic, bin.full) and
  // `bin_present` (both generations): they change only on a real bin event,
  // while the readiness sensor interleaves `saving_map` / `downloading_map`
  // during a map refresh and would make the banner flap. Readiness is the
  // fallback for installs without those entities. An entity that exists but
  // is unavailable (robot unreachable) decides "unknown" — no alert, rather
  // than a guess from an older readiness value.
  // v3.1 (B5): the same readiness role the header ranks.
  const bin = readinessRole(hass, n).bin;
  if (bin === 'missing') alerts.push({ priority: 2, text: t(lang, 'alert.binMissing'), category: 'health', about: 'bin' });
  else if (bin === 'full') alerts.push({ priority: 2, text: t(lang, 'alert.binFull'), category: 'health', about: 'bin' });

  // v3.3: maintenance (the old `maintenance_due` alert and the card's own
  // filter/brush wear-rate alerts) is the Care tab's "To do" now, from the
  // integration's maintenance model (care-zone.ts) — one place, no
  // second opinion.

  // Priority 5 — navigation quality (Wave B4, v1.9+ robots with VSLAM). Health
  // — grouped with performance/anomaly signals already in the v2.0 Health tab
  // (speed trend, robot health score) rather than Map, despite its spatial
  // origin, for consistency with where other performance signals live.
  const navQualityEntity = robot(hass, n).st('sensor', 'nav_quality');
  if (navQualityEntity
      && navQualityEntity.state !== 'unknown'
      && navQualityEntity.state !== 'unavailable') {
    const navQuality = parseInt(navQualityEntity.state, 10);
    if (!isNaN(navQuality) && navQuality < 60) {
      alerts.push({
        priority: 5,
        text:    t(lang, 'alert.navQualityLow', { nav: navQuality }),
        subtext: t(lang, 'alert.navQualityLowSub'),
        category: 'health',
      });
    }
  }

  // Priority 6 — consecutive clean skips (F6a, v2.1+). Health.
  if (caps.hasConsecutiveSkips) {
    const skipsEntity = robot(hass, n).st('sensor', 'consecutive_clean_skips');
    if (skipsEntity && skipsEntity.state !== 'unknown' && skipsEntity.state !== 'unavailable') {
      const count = parseInt(skipsEntity.state, 10);
      if (!isNaN(count) && count > 0) {
        const text = t(lang, 'alert.consecutiveSkips', { count });
        alerts.push({
          priority: 6,
          text,
          subtext: t(lang, 'alert.consecutiveSkipsSub'),
          category: 'health',
        });
      }
    }
  }

  // Priority 7 — WiFi floor alert (F6a, v2.1+). History — per the v2.0 plan's
  // explicit example for this exact alert.
  //
  // WIFI_FLOOR_MIGRATION (SC1, integration v2.7.0): sensor.*_recent_wifi_floor
  // is deprecated; sensor.*_wifi_health is NOT a like-for-like replacement —
  // its state is a weighted AVERAGE quality %, a different statistic from the
  // old "floor" value. The old sensor was also independently confirmed buggy:
  // despite being declared as a percentage, its value_fn actually returned a
  // raw 0–4 signal-bucket index (which is exactly why normalisedWifiFloor()
  // below has always treated any value ≤4 as a bucket, not a real percentage —
  // that workaround was compensating for this very integration bug).
  //
  // Decision: preserve this alert's actual intent ("was there a dead zone
  // during the last mission") rather than silently swapping in the average.
  // wifi_health's `weakest_bucket_observed` attribute (0–4 int, correctly NOT
  // labelled as a percentage) is the genuine successor to the old floor
  // concept. Read the attribute, not the entity state.
  if (caps.hasWifiFloor) {
    const wifiEntity = robot(hass, n).st('sensor', 'wifi_health');
    const rawBucket   = wifiEntity?.attributes?.weakest_bucket_observed;
    if (wifiEntity && typeof rawBucket === 'number' && !isNaN(rawBucket)) {
      // rawBucket is always 0–4 by construction (see migration note above);
      // normalisedWifiFloor's raw<=4 branch always applies here, kept for
      // continuity with the existing display formatting.
      const wifiPct = normalisedWifiFloor(rawBucket);
      if (wifiPct < 50) {
        alerts.push({
          priority: 7,
          text:    t(lang, 'alert.wifiDrop', { pct: wifiPct }),
          subtext: t(lang, 'alert.wifiDropSub'),
          category: 'history',
        });
      }
    }
  }

  // Priority 8 — layout change detected (v2.2.0, integration ≥ 3.2.0). Health.
  // binary_sensor.*_layout_change_detected (device_class: problem, enabled by
  // default) fires when per-cell coverage history diverges from the robot's
  // own learned layout. Lowest priority: informative, not actionable damage.
  // Presence-based gating — entity absent on ≤ 3.1.x, no cap flag needed.
  const layoutEntity = robot(hass, n).st('binary_sensor', 'layout_change_detected');
  if (layoutEntity && layoutEntity.state === 'on') {
    alerts.push({
      priority: 8,
      text:    t(lang, 'alert.layoutChanged'),
      subtext: t(lang, 'alert.layoutChangedSub'),
      category: 'health',
    });
  }

  return alerts;
}

/**
 * v2.0: whether any currently-active alert is tagged for the given tab.
 * Used by the tab bar to render the attention badge — independent of which
 * single alert is currently shown as the Health tab banner text below.
 */
export function hasAlertForTab(
  hass: HomeAssistant,
  caps: RobotCapabilities,
  robotName: string,
  tab: 'history' | 'health',
): boolean {
  return collectAlerts(hass, caps, robotName).some(a => a.category === tab);
}

/** The notes the Care tab shows, the most important first. The header's ⚠
 *  counts this list, so it never says more than the tab does. */
export function visibleNotes(
  hass: HomeAssistant, config: CardConfig, caps: RobotCapabilities, robotName: string,
): Alert[] {
  if (config.show_alerts === false) return [];
  return collectAlerts(hass, caps, robotName).sort((a, b) => a.priority - b.priority);
}

/**
 * The notes, or null when there is none — no hidden element, which would
 * draw the line between zones. The card keeps the last ones for 100 ms, so
 * a note does not flap (see the root card).
 */
export function renderAlertZone(
  hass: HomeAssistant,
  config: CardConfig,
  caps: RobotCapabilities,
  robotName: string,
): TemplateResult | null {
  const notes = visibleNotes(hass, config, caps, robotName);
  if (notes.length === 0) return null;
  return html`
    <div class="rpc-zone rpc-zone5" role="status">
      ${notes.map(note => html`<div class="rpc-alert-box">
        <span class="rpc-alert-icon" aria-hidden="true">⚠️</span>
        <div class="rpc-alert-content">
          <div class="rpc-alert-text">${note.text}</div>
          ${note.subtext ? html`<div class="rpc-alert-sub">${note.subtext}</div>` : nothing}
          ${note.action ? html`<div class="rpc-alert-sub">${note.action}</div>` : nothing}
          ${note.helpUrl ? html`<a class="rpc-alert-link" href=${note.helpUrl} target="_blank" rel="noopener noreferrer">${t(resolveLang(hass.language), 'care.irobotHelp')}</a>` : nothing}
        </div>
      </div>`)}
    </div>`;
}
