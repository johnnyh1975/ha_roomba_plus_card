import { HomeAssistant, CardConfig } from '../types.js';
import { esc, formatState } from '../utils.js';
import { cleanOptionsRole, CleanSwitchKey } from '../robot-model.js';
import { t, resolveLang } from '../i18n/index.js';

/**
 * F3b: Render the settings panel (edge clean, always finish, carpet boost,
 * and since v3.2 the standing number of passes — the per-run choice moved
 * into the clean dialog).
 * Exported so the ⚙ Settings tab (header.ts / main card) can render it.
 * Returns '' when no settings entities exist or show_settings is explicitly false.
 */
export function renderSettingsPanel(
  hass: HomeAssistant,
  config: CardConfig,
  robotName: string,
  settingsPanelOpen: boolean,
  /** When true, renders inside Status zone: adds "CONTROLS" label, compact divider */
  inStatusZone = false,
): string {
  if (config.show_settings === false) return '';

  const lang = resolveLang(hass.language);
  // v3.1 (B5): the clean-options role, one place for both zones.
  const opts = cleanOptionsRole(hass, robotName);
  if (opts.switches.length === 0 && !opts.carpetBoost && !opts.passes) return '';
  const passOptions = opts.passes
    ? (hass.states[opts.passes.id]?.attributes?.options as unknown)
    : undefined;
  const passList = Array.isArray(passOptions) ? passOptions.map(String) : [];

  const SWITCH_LABEL: Record<CleanSwitchKey, Parameters<typeof t>[1]> = {
    edge_clean: 'settings.edgeClean', always_finish: 'settings.alwaysFinish', gentle_mode: 'settings.gentleMode',
  };
  let panelHtml = '';
  if (settingsPanelOpen) {
    // v3.1 (U32, U36): real switches — role="switch" named by their label,
    // and "On"/"Off" in words, not a green or grey dot alone.
    panelHtml = `
      <div class="rpc-settings-panel">
        ${opts.switches.map(s => {
          const labelId = `rpc-setting-${s.key}`;
          return `
          <div class="rpc-setting-item">
            <span class="rpc-setting-label" id="${labelId}">${t(lang, SWITCH_LABEL[s.key])}</span>
            <button class="rpc-setting-toggle${s.on ? ' rpc-setting-on' : ''}"
                    role="switch" aria-checked="${s.on}" aria-labelledby="${labelId}"
                    data-switch-entity="${esc(s.id)}">
              <span aria-hidden="true">${s.on ? '●' : '○'}</span> ${t(lang, s.on ? 'settings.on' : 'settings.off')}
            </button>
          </div>`;
        }).join('')}
        ${opts.carpetBoost ? `
          <div class="rpc-setting-item">
            <span class="rpc-setting-label" id="rpc-setting-carpet">${t(lang, 'settings.carpetBoost')}</span>
            <button class="rpc-setting-cycle"
                    aria-describedby="rpc-setting-carpet"
                    data-cycle-entity="${esc(opts.carpetBoost.id)}"
                    data-cycle-options="${esc(JSON.stringify(opts.carpetBoost.options))}"
                    data-cycle-current="${esc(opts.carpetBoost.state)}">
              ${esc(formatState(hass, opts.carpetBoost.id))} <span aria-hidden="true">▼</span>
            </button>
          </div>` : ''}
        ${opts.passes && passList.length > 1 ? `
          <div class="rpc-setting-item">
            <span class="rpc-setting-label" id="rpc-setting-passes">${t(lang, 'settings.passes')}</span>
            <button class="rpc-setting-cycle"
                    aria-describedby="rpc-setting-passes"
                    data-cycle-entity="${esc(opts.passes.id)}"
                    data-cycle-options="${esc(JSON.stringify(passList))}"
                    data-cycle-current="${esc(opts.passes.state)}">
              ${esc(formatState(hass, opts.passes.id))} <span aria-hidden="true">▼</span>
            </button>
          </div>` : ''}
      </div>
    `;
  }

  const divider = inStatusZone
    ? '<div class="rpc-settings-divider rpc-settings-divider--compact"></div>'
    : '<div class="rpc-settings-divider"></div>';
  const contextLabel = inStatusZone
    ? `<div class="rpc-zone-header rpc-controls-label">${t(lang, 'settings.controlsLabel')}</div>`
    : '';

  return `
    ${divider}
    ${contextLabel}
    <button class="rpc-settings-row" data-settings-toggle aria-expanded="${settingsPanelOpen}">
      <span class="rpc-settings-icon" aria-hidden="true">⚙</span>
      <span class="rpc-settings-label">${t(lang, 'settings.settingsLabel')}</span>
      <span class="rpc-settings-arrow">${settingsPanelOpen ? '▲' : '▼'}</span>
    </button>
    ${panelHtml}
  `;
}
