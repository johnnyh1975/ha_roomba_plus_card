import { html, nothing, TemplateResult } from 'lit-html';
import { HomeAssistant, CardConfig } from '../types.js';
import { cleanOptionsRole, CleanSwitchKey, passesValue } from '../robot-model.js';
import { t, resolveLang } from '../i18n/index.js';
import { entitySelect } from '../entity-select.js';
import { switchFace, switchAway } from '../switch.js';

/** v3.3 (K2): up to integration 4.8.0b3 the passes select's options are
 *  English display texts ("Auto", "One pass", "Two passes"), which Home
 *  Assistant cannot translate — "Auto" stood beside a translated
 *  "Automatisch". From 4.8.0b4 they are keys (`auto`, `one_pass`,
 *  `two_passes`, card plan I26). The card names both the same way, so the
 *  setting reads alike on every version; it always sends the value from the
 *  entity's `options`. */
export function passesLabel(option: string, lang: string): string | null {
  const v = passesValue(option);
  return v === 'auto' ? t(lang, 'settings.passesAuto')
    : v === 'one_pass' ? t(lang, 'settings.passesOne')
    : v === 'two_passes' ? t(lang, 'settings.passesTwo') : null;
}


/**
 * F3b: Render the settings panel (edge clean, always finish, carpet boost,
 * and since v3.2 the standing number of passes — the per-run choice moved
 * into the clean dialog).
 * Exported so the ⚙ Settings tab (header.ts / main card) can render it.
 * Nothing when no settings entities exist or show_settings is explicitly false.
 */
export function renderSettingsPanel(
  hass: HomeAssistant,
  config: CardConfig,
  robotName: string,
  settingsPanelOpen: boolean,
  /** When true, renders inside Status zone: adds "CONTROLS" label, compact divider */
  inStatusZone = false,
): TemplateResult | typeof nothing {
  if (config.show_settings === false) return nothing;

  const lang = resolveLang(hass.language);
  // v3.1 (B5): the clean-options role, one place for both zones.
  const opts = cleanOptionsRole(hass, robotName);
  if (opts.switches.length === 0 && !opts.carpetBoost && !opts.passes) return nothing;
  const passOptions = opts.passes
    ? (hass.states[opts.passes.id]?.attributes?.options as unknown)
    : undefined;
  const passList = Array.isArray(passOptions) ? passOptions.map(String) : [];

  const SWITCH_LABEL: Record<CleanSwitchKey, Parameters<typeof t>[1]> = {
    edge_clean: 'settings.edgeClean', always_finish: 'settings.alwaysFinish', gentle_mode: 'settings.gentleMode',
  };
  let panelHtml: TemplateResult | typeof nothing = nothing;
  if (settingsPanelOpen) {
    // v3.1 (U32, U36): real switches — role="switch" named by their label,
    // and "On"/"Off" in words, not a green or grey dot alone.
    panelHtml = html`
      <div class="rpc-settings-panel">
        ${opts.switches.map(s => {
          const labelId = `rpc-setting-${s.key}`;
          return html`
          <div class="rpc-setting-item">
            <span class="rpc-setting-label" id="${labelId}">${t(lang, SWITCH_LABEL[s.key])}</span>
            ${s.on === null ? switchAway(lang) : html`<button class="rpc-setting-toggle${s.on ? ' rpc-setting-on' : ''}"
                    role="switch" aria-checked="${s.on}" aria-labelledby="${labelId}"
                    data-switch-entity="${s.id}">
              ${switchFace(s.on, lang)}
            </button>`}
          </div>`;
        })}
        ${opts.carpetBoost ? html`
          <div class="rpc-setting-item">
            <span class="rpc-setting-label" id="rpc-setting-carpet">${t(lang, 'settings.carpetBoost')}</span>
            ${entitySelect(hass, opts.carpetBoost.id, opts.carpetBoost.options, { labelledBy: 'rpc-setting-carpet' })}
          </div>` : nothing}
        ${opts.passes && passList.length > 1 ? html`
          <div class="rpc-setting-item">
            <span class="rpc-setting-label" id="rpc-setting-passes">${t(lang, 'settings.passes')}</span>
            ${entitySelect(hass, opts.passes.id, passList, { labelledBy: 'rpc-setting-passes', optionLabel: o => passesLabel(o, lang) })}
          </div>` : nothing}
      </div>
    `;
  }

  const divider = inStatusZone
    ? html`<div class="rpc-settings-divider rpc-settings-divider--compact"></div>`
    : html`<div class="rpc-settings-divider"></div>`;
  const contextLabel = inStatusZone
    ? html`<div class="rpc-zone-header rpc-controls-label">${t(lang, 'settings.controlsLabel')}</div>`
    : nothing;

  return html`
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
