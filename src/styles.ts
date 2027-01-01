/**
 * styles.ts — the card's CSS (moved out of roomba-plus-card.ts in v3.1).
 * Applied once per card through `adoptedStyleSheets` (B1).
 */
export const STYLES = `
  :host {
    display: block;
    font-family: inherit;
    /* Semantic colours — cascade from HA theme when available, fall back to
       accessible defaults that match the standard HA colour palette.
       --state-active-color / --warning-color / --error-color are defined by
       every HA theme including Bubble Card themes and the default theme.      */
    /* B1 fix (v2.0): fixed constant, not var(--state-active-color, ...).
       Themes like Casa5/Bubble Card redefine --state-active-color in ways
       that can render this token amber-ish, breaking the green/amber/red
       health-bar invariant. Health colour semantics must never depend on
       a theme variable that wasn't designed for this purpose. */
    --rpc-green:      #4ade80;
    --rpc-amber:      var(--warning-color,         #d97706);
    --rpc-red:        var(--error-color,           #db4437);
    --rpc-blue:       var(--primary-color,         #2563eb);
    --rpc-grey-light: var(--divider-color,         #e5e7eb);
    --rpc-grey-mid:   var(--disabled-text-color,   #9ca3af);
    /* Heatmap empty-cell colour follows the card's secondary surface */
    --rpc-cell-empty: var(--secondary-background-color, #e5e7eb);
    /* v3.2 (integration I21): one surface under every map — the
       integration's pictures (transparent outside the rooms since 4.7) and
       the card's own mission map. The theme's card colour; a dark square on
       a light dashboard up to 3.1. */
    --rpc-map-bg: var(--ha-card-background, var(--card-background-color, #fff));
    /* v3.1 (U34): text in a status colour, mixed toward the theme's text
       colour — darker on a light theme, lighter on a dark one, ≥ 4.5:1
       either way. The plain colours stay for surfaces, bars and dots. */
    --rpc-green-text: #1b7f3b;
    --rpc-amber-text: #9a5b00;
    --rpc-red-text:   #b3261e;
    --rpc-blue-text:  #0b5cad;
    --rpc-green-text: color-mix(in srgb, #2e9d57 55%, var(--primary-text-color, #212121));
    --rpc-amber-text: color-mix(in srgb, var(--rpc-amber) 55%, var(--primary-text-color, #212121));
    /* v3.3: "due" between "soon" (amber) and "overdue" (red). */
    --rpc-orange: #e8710a;
    --rpc-orange-text: color-mix(in srgb, var(--rpc-orange) 60%, var(--primary-text-color, #212121));
    --rpc-red-text:   color-mix(in srgb, var(--rpc-red) 70%, var(--primary-text-color, #212121));
    --rpc-blue-text:  color-mix(in srgb, var(--rpc-blue) 60%, var(--primary-text-color, #212121));
    /* v3.1 (U38): four text sizes, from the theme where it has them. */
    --rpc-fs-s:  var(--ha-font-size-s, 12px);
    --rpc-fs-m:  var(--ha-font-size-m, 14px);
    --rpc-fs-l:  var(--ha-font-size-l, 16px);
    --rpc-fs-xl: var(--ha-font-size-xl, 20px);
    /* v3.1 (U35): the smallest target a finger hits reliably. */
    --rpc-target: 44px;
    --rpc-card-padding:   16px;
    --rpc-bar-height:     6px;
    --rpc-bar-row-height: 44px;
    --rpc-bar-radius:     3px;
    --rpc-dot-size:       8px;
    --rpc-cell-size:      20px;
    --rpc-cell-touch:     24px;
    --rpc-cell-gap:       3px;
  }

  /* v3.3: the look of Home Assistant's own cards, Bubble Card's or
     Mushroom's (look.ts sets data-look on the card). Each look takes the
     library's own variables, the card's --roomba-plus-* first. Declared on
     the card and on its dialog — not on :host — so a variable set on ha-card
     itself is seen too.
       ctl-*      buttons that are not the main one ("Choose …"), menus
       chip-*     chips (map layers, the run's order, history tabs) at rest
       chip-on-*  a chip that is on
       chip-bg    a filled surface (the bar under the map)
       icon-*     the robot's icon in the header
     Heights stay the card's own (44 px buttons, 40 px chips — U35), above
     Bubble's 36 px sub-buttons and Mushroom's 42 px controls. */
  .rpc-card, .rpc-clean-dialog {
    --rpc-btn-radius: var(--roomba-plus-button-radius, 8px);
    --rpc-chip-radius: var(--roomba-plus-chip-radius, 16px);
    --rpc-panel-radius: var(--roomba-plus-radius, 10px);
    --rpc-chip-bg: var(--roomba-plus-chip-background, var(--secondary-background-color, #f3f4f6));
    --rpc-ctl-bg: transparent;
    --rpc-ctl-border: var(--divider-color, rgba(0,0,0,.15));
    --rpc-select-bg: var(--secondary-background-color, #f3f4f6);
    --rpc-chip-rest-bg: transparent;
    --rpc-chip-border: var(--divider-color, rgba(0,0,0,.2));
    --rpc-chip-border-width: 1px;
    --rpc-chip-font: var(--rpc-fs-m);
    --rpc-chip-weight: 400;
    --rpc-chip-on-bg: var(--rpc-chip-bg);
    --rpc-chip-on-fg: var(--primary-text-color);
    --rpc-chip-on-border: var(--primary-color, #2563eb);
    --rpc-chip-on-weight: 600;
    --rpc-icon-box: auto;
    --rpc-icon-bg: transparent;
    --rpc-icon-radius: 0;
    --rpc-act2-bg: transparent;
    --rpc-act2-fg: var(--rpc-blue-text);
    --rpc-act2-border: color-mix(in srgb, var(--rpc-blue) 50%, transparent);
    --rpc-attn-border: var(--rpc-amber);
  }
  /* Bubble Card: grey pills without a rim (its sub-buttons), "on" filled in
     its accent, icons in a circle. */
  :host([data-look="bubble"]) .rpc-card, :host([data-look="bubble"]) .rpc-clean-dialog {
    --rpc-btn-radius: var(--roomba-plus-button-radius, var(--bubble-button-border-radius, var(--bubble-border-radius, 18px)));
    --rpc-chip-radius: var(--roomba-plus-chip-radius, var(--bubble-sub-button-border-radius, var(--bubble-border-radius, 18px)));
    --rpc-ctl-bg: var(--roomba-plus-chip-background, var(--bubble-sub-button-background-color, var(--bubble-icon-background-color, var(--secondary-background-color, #f3f4f6))));
    --rpc-chip-bg: var(--rpc-ctl-bg);
    --rpc-ctl-border: transparent;
    --rpc-select-bg: var(--rpc-ctl-bg);
    --rpc-chip-rest-bg: var(--rpc-ctl-bg);
    --rpc-chip-border: transparent;
    --rpc-chip-font: var(--rpc-fs-s);
    --rpc-chip-weight: 500;
    --rpc-chip-on-bg: var(--rpc-accent-bg, var(--primary-color));
    --rpc-chip-on-fg: var(--rpc-accent-fg, var(--text-primary-color, #fff));
    --rpc-chip-on-border: transparent;
    --rpc-chip-on-weight: 500;
    --rpc-icon-box: 36px;
    --rpc-icon-bg: var(--bubble-icon-background-color, var(--rpc-ctl-bg));
    --rpc-icon-radius: var(--bubble-icon-border-radius, 50%);
    --rpc-act2-bg: var(--rpc-ctl-bg);
    --rpc-act2-fg: var(--primary-text-color);
    --rpc-act2-border: transparent;
    --rpc-attn-border: transparent;
  }
  /* Mushroom: chips in the card's colour with a thin neutral rim, controls a
     faint fill, icons in a round tint. */
  :host([data-look="mushroom"]) .rpc-card, :host([data-look="mushroom"]) .rpc-clean-dialog {
    --rpc-btn-radius: var(--roomba-plus-button-radius, var(--mush-control-border-radius, 12px));
    --rpc-chip-radius: var(--roomba-plus-chip-radius, var(--mush-chip-border-radius, 19px));
    --rpc-ctl-bg: var(--roomba-plus-chip-background, color-mix(in srgb, var(--primary-text-color, #212121) 6%, transparent));
    --rpc-chip-bg: var(--rpc-ctl-bg);
    --rpc-ctl-border: transparent;
    --rpc-select-bg: var(--rpc-ctl-bg);
    --rpc-chip-rest-bg: var(--mush-chip-background, var(--ha-card-background, var(--card-background-color, #fff)));
    --rpc-chip-border: var(--mush-chip-border-color, var(--ha-card-border-color, var(--divider-color, rgba(0,0,0,.12))));
    --rpc-chip-border-width: var(--mush-chip-border-width, var(--ha-card-border-width, 1px));
    --rpc-chip-font: var(--rpc-fs-s);
    --rpc-chip-weight: 700;
    --rpc-chip-on-bg: color-mix(in srgb, var(--primary-color, #2563eb) 20%, var(--rpc-chip-rest-bg));
    --rpc-chip-on-fg: var(--primary-text-color);
    --rpc-chip-on-border: var(--primary-color, #2563eb);
    --rpc-chip-on-weight: 700;
    --rpc-icon-box: min(var(--mush-icon-size, 36px), 44px);
    --rpc-icon-bg: color-mix(in srgb, var(--primary-text-color, #212121) 6%, transparent);
    --rpc-icon-radius: var(--mush-icon-border-radius, 50%);
    --rpc-act2-bg: var(--rpc-ctl-bg);
    --rpc-act2-fg: var(--primary-text-color);
    --rpc-act2-border: transparent;
  }
  .rpc-card {
    container-type: inline-size; container-name: rpc;
    background: var(--ha-card-background, var(--card-background-color, #fff));
    border-radius: var(--ha-card-border-radius, 12px);
    padding: var(--rpc-card-padding);
    color: var(--primary-text-color);
    box-shadow: var(--ha-card-box-shadow, none);
  }

  /* ─── Zones ─── */
  .rpc-zone { padding: 12px 0; }
  .rpc-zone + .rpc-zone { border-top: 1px solid var(--divider-color, rgba(0,0,0,.08)); }

  .rpc-zone-header {
    font-size: var(--rpc-fs-m); font-weight: 600;
    color: var(--secondary-text-color, #9ca3af);
    margin-bottom: 8px;
  }

  /* ─── v2.0 Persistent header (was Zone 1 — Status) ─── */
  .rpc-header { padding: 0 0 12px; border-bottom: 1px solid var(--divider-color, rgba(0,0,0,.08)); margin-bottom: 4px; }
  .rpc-robot-identity { display: flex; align-items: center; gap: 6px; margin-bottom: 8px; min-width: 0; overflow: hidden; }
  .rpc-robot-icon { font-size: var(--rpc-fs-xl); }
  .rpc-robot-name { font-size: var(--rpc-fs-m); font-weight: 600; color: var(--secondary-text-color, #9ca3af); }

  .rpc-state-row { display: flex; align-items: center; gap: 8px; margin-bottom: 4px; }
  .rpc-state-dot { font-size: var(--rpc-fs-xl); line-height: 1; }




  @keyframes rpc-blink { 0%,100%{opacity:1} 50%{opacity:.4} }

  .rpc-state-label { font-size: var(--rpc-fs-l); font-weight: 500; }



  /* v3.0 B2/B3 — Prime error words, start check, remaining mode */


  /* Wave A3 — area-today */

  /* Progress bar */
  .rpc-progress-track {
    height: 4px; background: var(--rpc-grey-light);
    border-radius: 2px; margin: 8px 0; overflow: hidden;
  }
  .rpc-progress-fill {
    height: 100%; background: var(--rpc-green);
    border-radius: 2px; transition: width 1s ease;
  }

  /* Metrics */
  .rpc-metric { display: flex; flex-direction: column; gap: 2px; }




  .rpc-robot-selector { margin-bottom: 10px; }
  .rpc-robot-bar { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 10px; }
  .rpc-robot-pick { flex: 1 1 auto; min-width: 72px; max-width: 100%; min-height: 40px; padding: 4px 10px; border-radius: var(--rpc-chip-radius); cursor: pointer; font-family: inherit;
    border: var(--rpc-chip-border-width) solid var(--rpc-chip-border); background: var(--rpc-chip-rest-bg); color: var(--primary-text-color); font-size: var(--rpc-fs-m); overflow-wrap: break-word; }
  .rpc-robot-pick.active { background: var(--rpc-primary-bg, var(--primary-color, #2563eb)); color: var(--rpc-primary-fg, var(--text-primary-color, #fff)); border-color: transparent; }
  .rpc-robot-select { width: 100%; background: var(--card-background-color); color: var(--primary-text-color); border: 1px solid var(--divider-color); border-radius: 6px; padding: 6px 8px; font-size: var(--rpc-fs-m); cursor: pointer; }



  /* Action buttons */
  .rpc-actions { display: flex; gap: 8px; margin-top: 10px; flex-wrap: wrap; }
  .rpc-btn {
    display: inline-flex; align-items: center; justify-content: center; gap: 6px;
    padding: 8px 14px; border-radius: var(--rpc-btn-radius); border: none;
    font-size: var(--rpc-fs-m); font-weight: 500; cursor: pointer;
    transition: opacity 0.15s; background: var(--rpc-primary-bg, var(--primary-color, #2563eb)); color: var(--rpc-primary-fg, var(--text-primary-color, #fff));
    min-height: 36px; font-family: inherit;
  }
  .rpc-btn:hover:not(:disabled) { opacity: 0.85; }
  .rpc-btn:disabled, .rpc-btn-disabled { opacity: 0.45; cursor: default; }
  .rpc-btn-loading { opacity: 0.7; cursor: wait; }
  .rpc-btn-primary { width: 100%; padding: 10px; font-size: var(--rpc-fs-m); }
  .rpc-btn-secondary {
    background: var(--rpc-ctl-bg); border: 1px solid var(--rpc-ctl-border);
    color: var(--primary-text-color); width: 100%; margin-top: 10px;
  }
  .rpc-btn-text {
    background: none; border: none; color: var(--secondary-text-color);
    font-size: var(--rpc-fs-m); cursor: pointer; padding: 4px 6px; font-family: inherit;
    margin-top: 4px; align-self: flex-end;
  }
  .rpc-btn-text:hover { color: var(--primary-text-color); }
  .rpc-send-error { font-size: var(--rpc-fs-m); color: var(--rpc-red-text); margin-top: 6px; }
  .rpc-version-notice {
    font-size: var(--rpc-fs-m); line-height: 1.35; color: var(--primary-text-color);
    background: rgba(217, 119, 6, 0.12); border-left: 3px solid var(--rpc-amber);
    border-radius: 6px; padding: 6px 10px; margin-bottom: 10px;
  }

  /* Spinner */
  .rpc-spinner {
    width: 16px; height: 16px; flex-shrink: 0;
    animation: rpc-spin 0.8s linear infinite;
  }
  .rpc-spinner-sm { width: 12px; height: 12px; }
  @keyframes rpc-spin { from{transform:rotate(0deg)} to{transform:rotate(360deg)} }

  /* Option chips (map layers, clean dialog options) */
  .rpc-pass-chip {
    padding: 3px 10px; border-radius: var(--rpc-chip-radius);
    border: var(--rpc-chip-border-width) solid var(--rpc-chip-border);
    background: var(--rpc-chip-rest-bg); color: var(--primary-text-color);
    font-size: var(--rpc-chip-font); font-weight: var(--rpc-chip-weight); cursor: pointer; font-family: inherit; transition: background 0.12s;
  }
  .rpc-pass-chip--selected { background: var(--rpc-chip-on-bg); color: var(--rpc-chip-on-fg); font-weight: var(--rpc-chip-on-weight); border-color: var(--rpc-chip-on-border); }

  /* ─── Zone 3 — Health ─── */
  .rpc-bar-row {
    display: flex; align-items: center; min-height: var(--rpc-bar-row-height);
    gap: 8px; cursor: pointer; border-radius: 6px; padding: 0 2px;
    transition: background 0.12s;
  }
  .rpc-bar-row:hover { background: var(--secondary-background-color, rgba(0,0,0,.04)); }
  .rpc-bar-label { font-size: var(--rpc-fs-m); color: var(--secondary-text-color); min-width: 65px; flex-shrink: 0; }
  .rpc-bar-track { flex: 1; height: var(--rpc-bar-height); background: var(--rpc-grey-light); border-radius: var(--rpc-bar-radius); overflow: hidden; }
  .rpc-bar-fill  { height: 100%; border-radius: var(--rpc-bar-radius); transition: width 0.4s ease; }
  .rpc-bar-pct   { font-size: var(--rpc-fs-m); font-weight: 600; min-width: 36px; text-align: right; flex-shrink: 0; }
  .rpc-bar-hours { font-size: var(--rpc-fs-m); color: var(--secondary-text-color); min-width: 30px; flex-shrink: 0; }
  .rpc-bar-arrow { font-size: var(--rpc-fs-m); font-weight: 600; flex-shrink: 0; }
  .rpc-bar-cleanbase-state { font-size: var(--rpc-fs-m); color: var(--secondary-text-color); flex: 1; }
  .rpc-bar-cleanbase-state--warn { color: var(--rpc-amber-text); font-weight: 500; }
  .rpc-bar-days { font-size: var(--rpc-fs-m); font-weight: 500; flex: 1; }

  /* Wear legend */
  .rpc-wear-legend {
    display: flex; flex-direction: column; gap: 3px;
    background: var(--secondary-background-color, #f3f4f6);
    border-radius: 6px; padding: 8px 10px; margin: 8px 0;
    font-size: var(--rpc-fs-m); color: var(--secondary-text-color);
  }
  .rpc-wear-legend-title {
    font-weight: 600; color: var(--primary-text-color);
    margin-bottom: 2px; font-size: var(--rpc-fs-m);
  }

  /* Wave A4 — Mop config row */
  .rpc-health-divider { height: 1px; background: var(--divider-color, rgba(0,0,0,.08)); margin: 6px 0; }
  .rpc-mop-config { font-size: var(--rpc-fs-m); color: var(--secondary-text-color); padding: 4px 2px; }

  /* F3b — compact divider + CONTROLS label when settings relocate to Status zone */
  .rpc-settings-divider--compact { margin: 8px 0 4px; }
  .rpc-controls-label { margin-top: 4px; margin-bottom: 4px; }

  /* v1.3 — static bar rows (no popover / click interaction) */
  .rpc-bar-row--static { cursor: default; }
  .rpc-bar-row--static:hover { background: transparent; }

  /* v2.0 C1-HEALTH — robot health score */
  .rpc-health-score {
    display: flex; align-items: baseline; gap: 10px;
    padding: 8px 2px 4px;
  }
  .rpc-health-score--calibrating { align-items: center; }
  .rpc-health-score-label {
    font-size: var(--rpc-fs-s); font-weight: 600; color: var(--secondary-text-color, #9ca3af);
  }
  .rpc-health-score-value { font-size: var(--rpc-fs-xl); font-weight: 700; line-height: 1; }
  /* A1 — navigation health detail */
  .rpc-nav-health { margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--divider-color, rgba(0,0,0,.08)); }
  .rpc-nav-header { display: flex; align-items: center; gap: 8px; }
  .rpc-nav-label { font-size: var(--rpc-fs-s); font-weight: 600; color: var(--secondary-text-color); }
  .rpc-nav-score { display: flex; align-items: baseline; gap: 1px; }
  .rpc-nav-score-value { font-size: var(--rpc-fs-xl); font-weight: 700; line-height: 1; }
  .rpc-nav-score-max { font-size: var(--rpc-fs-s); color: var(--secondary-text-color); }
  .rpc-nav-score--na { color: var(--secondary-text-color); }
  .rpc-nav-toggle {
    margin-left: auto; font-size: var(--rpc-fs-s); background: none; border: none;
    color: var(--rpc-blue-text); cursor: pointer; padding: 2px 4px; min-height: var(--rpc-target);
  }
  .rpc-nav-factor { flex-wrap: wrap; }
  .rpc-nav-factor-why { flex: 1 1 100%; font-size: var(--rpc-fs-s); color: var(--secondary-text-color); }
  .rpc-nav-factors { display: flex; flex-direction: column; gap: 4px; margin-top: 8px; }
  .rpc-nav-factor { display: flex; justify-content: space-between; font-size: var(--rpc-fs-m); }
  .rpc-nav-factor-label { color: var(--secondary-text-color); }
  .rpc-nav-factor-value { font-weight: 600; font-variant-numeric: tabular-nums; }
  .rpc-health-score-band  { font-size: var(--rpc-fs-s); font-weight: 600; }
  /* v2.2.0 F2/F3 — plain status + trend */
  .rpc-health-trend { font-size: var(--rpc-fs-s); font-weight: 600; margin-left: 8px; }
  .rpc-health-trend--calibrating { color: var(--secondary-text-color); font-weight: 400; font-style: italic; }
  .rpc-health-plain-status { font-size: var(--rpc-fs-m); margin: 2px 0 6px; }
  .rpc-health-recommendation { font-size: var(--rpc-fs-m); color: var(--secondary-text-color); margin-top: 1px; }
  .rpc-health-score-calibrating {
    font-size: var(--rpc-fs-m); color: var(--secondary-text-color, #9ca3af); font-style: italic;
  }
  .rpc-health-details-toggle {
    background: none; border: none; cursor: pointer; padding: 2px 2px 8px;
    font-size: var(--rpc-fs-m); color: var(--rpc-blue-text);
    font-family: inherit;
  }

  /* v2.0 C5-ANOMALY — mission anomaly banner */
  .rpc-anomaly-banner {
    background: color-mix(in srgb, var(--rpc-amber) 12%, transparent);
    border-left: 3px solid var(--rpc-amber);
    border-radius: 4px;
    padding: 8px 10px;
    font-size: var(--rpc-fs-m);
    margin-bottom: 6px;
  }

  /* v2.0 C2-MAINT — maintenance calendar */
  .rpc-maint-divider { height: 1px; background: var(--divider-color, rgba(0,0,0,.08)); margin: 8px 0 6px; }
  .rpc-maint-header {
    font-size: var(--rpc-fs-s); font-weight: 600; color: var(--secondary-text-color, #9ca3af);
    margin-bottom: 4px;
  }
  .rpc-maint-row {
    display: flex; align-items: center; justify-content: space-between;
    min-height: 36px; cursor: pointer; padding: 2px 2px;
  }
  .rpc-maint-row:hover { background: var(--secondary-background-color, rgba(0,0,0,.04)); }
  .rpc-maint-label { font-size: var(--rpc-fs-m); }
  .rpc-maint-val   { font-size: var(--rpc-fs-m); color: var(--secondary-text-color, #9ca3af); }
  .rpc-maint-service {
    font-family: monospace; font-size: var(--rpc-fs-m); background: var(--secondary-background-color, rgba(0,0,0,.05));
    padding: 4px 6px; border-radius: 4px; margin-top: 2px; word-break: break-all;
  }

  /* v2.0 — ⚙ tab maintenance service links */
  .rpc-maint-link-row {
    display: flex; align-items: center; justify-content: space-between;
    padding: 4px 2px 0; font-size: var(--rpc-fs-m);
  }
  .rpc-maint-link-label   { color: var(--primary-text-color); }
  .rpc-maint-link-service {
    font-family: monospace; font-size: var(--rpc-fs-s); color: var(--secondary-text-color, #9ca3af);
  }
  /* v2.0.1: per-row "last reset" line, mirroring the Health tab's
     maintenance calendar rows so all four rows (wheel/contact/bin/battery)
     show consistent recency information instead of only three of them. */
  .rpc-maint-link-lastreset {
    font-size: var(--rpc-fs-s); color: var(--secondary-text-color, #9ca3af);
    padding: 0 2px 8px;
  }
  .rpc-maint-link-hint {
    font-size: var(--rpc-fs-s); color: var(--secondary-text-color, #9ca3af);
    margin-top: 4px; font-style: italic;
  }

  /* v1.3 — coverage "Building history…" skeleton text */
  .rpc-coverage-building {
    flex: 1; font-size: var(--rpc-fs-m); color: var(--secondary-text-color);
    font-style: italic;
  }

  /* v1.3 — battery health group separator */
  .rpc-health-battery-sep { height: 1px; background: var(--divider-color, rgba(0,0,0,.06)); margin: 4px 0; }

  /* v1.3 — retention popover body + sub-line */
  .rpc-popover-body { padding: 4px 0; font-size: var(--rpc-fs-m); display: flex; flex-direction: column; gap: 6px; }
  .rpc-popover-sub  { font-size: var(--rpc-fs-m); color: var(--secondary-text-color); }

  /* v1.3 — battery EOL lines inside retention popover */
  .rpc-retention-eol      { font-size: var(--rpc-fs-m); color: var(--secondary-text-color); }
  .rpc-retention-eol--warn { color: var(--rpc-red-text); font-weight: 500; }

  /* ─── Popovers ─── */
  .rpc-popover {
    background: var(--rpc-panel-bg, rgba(0,0,0,.03));
    border: 1px solid var(--divider-color, rgba(0,0,0,.1));
    border-radius: 8px; padding: 12px; margin: 4px 0 6px;
    animation: rpc-expand 0.15s ease-out;
  }
  @keyframes rpc-expand { from{opacity:0;transform:translateY(-4px)} to{opacity:1;transform:translateY(0)} }
  .rpc-popover-header {
    display: flex; justify-content: space-between; align-items: center;
    font-weight: 600; font-size: var(--rpc-fs-m); margin-bottom: 8px;
  }
  .rpc-popover-close {
    background: none; border: none; font-size: var(--rpc-fs-xl); cursor: pointer;
    color: var(--secondary-text-color); line-height: 1; padding: 0; font-family: inherit;
    min-width: var(--rpc-target); min-height: var(--rpc-target); margin: -10px -12px -10px 0;
  }
  .rpc-popover-divider { height: 1px; background: var(--divider-color, rgba(0,0,0,.1)); margin: 8px -12px; }
  .rpc-popover-row {
    display: flex; justify-content: space-between;
    font-size: var(--rpc-fs-m); color: var(--secondary-text-color); margin-bottom: 6px;
  }
  .rpc-popover-row span:last-child { color: var(--primary-text-color); font-weight: 500; }
  .rpc-popover-bar-track { height: 8px; background: var(--rpc-grey-light); border-radius: 4px; overflow: hidden; margin: 8px 0; }
  .rpc-popover-bar-fill  { height: 100%; border-radius: 4px; }

  /* Day popover */
  .rpc-day-count   { font-size: var(--rpc-fs-m); color: var(--secondary-text-color); margin-bottom: 8px; }
  .rpc-day-empty   { font-size: var(--rpc-fs-m); color: var(--secondary-text-color); }
  /* v3.5 (V1, V5): a mission — the last run and a day's rows alike */
  .rpc-day-mission + .rpc-day-mission { border-top: 1px solid var(--divider-color, rgba(0,0,0,.1)); margin-top: 10px; padding-top: 10px; }
  .rpc-mission-head { display: flex; align-items: baseline; gap: 2px 8px; font-size: var(--rpc-fs-m); flex-wrap: wrap; }
  .rpc-mission-facts { font-size: var(--rpc-fs-m); color: var(--secondary-text-color); margin-top: 2px; }
  .rpc-mission-rooms { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 6px; font-size: var(--rpc-fs-m); margin-top: 4px; }
  .rpc-mission-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
  .rpc-mission-details { margin-top: 6px; font-size: var(--rpc-fs-m); color: var(--secondary-text-color); }
  .rpc-mission-details summary { cursor: pointer; padding: 6px 0; width: max-content; }
  .rpc-room-bars { list-style: none; margin: 6px 0 0; padding: 0; display: grid; grid-template-columns: minmax(0, max-content) minmax(40px, 1fr) max-content; gap: 5px 10px; align-items: center; font-size: var(--rpc-fs-m); }
  .rpc-room-bars li { display: contents; }
  .rpc-room-bar-name { grid-column: 1; min-width: 0; overflow-wrap: anywhere; }
  .rpc-room-bar-name > [aria-hidden], .rpc-mission-rooms .rpc-trav-room > [aria-hidden] { margin-right: 6px; }
  .rpc-room-bar { height: 6px; border-radius: 3px; background: var(--rpc-grey-light, #e5e7eb); overflow: hidden; }
  .rpc-room-bar-fill { display: block; height: 100%; border-radius: 3px; background: currentColor; }
  .rpc-room-bar-pct { text-align: right; font-variant-numeric: tabular-nums; }
  .rpc-last-run { border: 1px solid var(--divider-color); border-radius: var(--rpc-panel-radius); padding: 10px 12px; margin-bottom: 10px; }
  .rpc-last-run-when { font-size: var(--rpc-fs-s); color: var(--secondary-text-color); }
  .rpc-last-run-sentence { display: flex; align-items: baseline; gap: 6px; font-size: var(--rpc-fs-l); font-weight: 600; margin-top: 2px; }
  .rpc-today-line { font-size: var(--rpc-fs-m); margin: 0 0 10px; }
  .rpc-day-icon  { font-weight: 700; flex-shrink: 0; }
  .rpc-day-ok      { color: var(--rpc-green-text); }
  .rpc-day-caution { color: var(--rpc-amber-text); }
  .rpc-day-err     { color: var(--rpc-red-text); }
  .rpc-day-time  { font-weight: 500; }
  .rpc-day-dur, .rpc-day-area { color: var(--secondary-text-color); }
  /* v2.2.0 F1 — Why? explanation */
  .rpc-explain-btn { background: none; border: 1px solid var(--divider-color, #e5e7eb); border-radius: 18px;
    color: var(--primary-text-color); font-family: inherit; font-size: var(--rpc-fs-m); min-height: var(--rpc-target); padding: 4px 14px; cursor: pointer; }
  .rpc-explain-btn:hover { border-color: var(--primary-color); color: var(--primary-color); }
  .rpc-explain-panel { margin: 8px 0 4px; padding: 6px 10px; font-size: var(--rpc-fs-m);
    background: var(--rpc-panel-bg, rgba(0,0,0,.03)); border-radius: 8px; }
  .rpc-explain-panel--muted { color: var(--secondary-text-color); }
  .rpc-explain-reason { font-weight: 600; }
  .rpc-explain-lifted { color: var(--secondary-text-color); margin-top: 2px; }
  .rpc-explain-rec { color: var(--secondary-text-color); margin-top: 2px; }
  /* v2.2.0 F4 — path replay */
  .rpc-replay-panel { margin: 8px 0 4px; padding: 6px 10px; font-size: var(--rpc-fs-m);
    background: var(--rpc-panel-bg, rgba(0,0,0,.03)); border-radius: 8px; line-height: 1.7; }
  .rpc-replay-step { white-space: nowrap; }
  .rpc-replay-time { color: var(--secondary-text-color); font-variant-numeric: tabular-nums; margin-right: 3px; }
  /* v2.3.0 MISSION-MAP — coverage replay. Button reuses .rpc-explain-btn styling
     (same visual family as Why?/Route) via a shared class on the element. */
  .rpc-map-panel { margin: 8px 0 4px; padding: 6px 10px; font-size: var(--rpc-fs-m);
    background: var(--rpc-panel-bg, rgba(0,0,0,.03)); border-radius: 8px; }
  .rpc-map-svg { display: block; background: var(--rpc-map-bg); border-radius: 6px; }
  .rpc-map-room { fill: none; stroke: var(--divider-color, #d1d5db); stroke-width: 1.5; }
  .rpc-map-dots { fill: none; stroke: var(--rpc-map-dot-colour, #2d9c4f); stroke-opacity: 0.75; stroke-linecap: round; }
  /* v2.2.0 A2/A3 */
  .rpc-lifetime-dirt { margin-top: 2px; }
  .rpc-dock-health { font-size: var(--rpc-fs-m); }
  /* v3.0 — Prime station and parts */
  .rpc-dock-line { font-size: var(--rpc-fs-m); margin-top: 2px; }
  .rpc-dock-line--warn { color: var(--rpc-amber-text); }
  .rpc-dock-actions { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 6px; }
  .rpc-dock-actions .rpc-btn { width: auto; flex: 0 0 auto; margin: 0; padding: 5px 12px; font-size: var(--rpc-fs-m); }
  .rpc-part-value { font-size: var(--rpc-fs-m); color: var(--secondary-text-color); min-width: 72px; text-align: right; white-space: nowrap; }
  .rpc-dock-label { font-size: var(--rpc-fs-s); font-weight: 700; color: var(--secondary-text-color); margin-bottom: 2px; }
  .rpc-dock-tank { margin-bottom: 2px; }
  .rpc-dock-counters { color: var(--secondary-text-color); font-size: var(--rpc-fs-m); }
  .rpc-dock-lifetime-note { opacity: .7; }
  /* v2.3.0 — Rooms-Overdue widget */
  .rpc-rooms-overdue { font-size: var(--rpc-fs-m); }
  .rpc-rooms-overdue-row { margin-bottom: 2px; }
  .rpc-rooms-overdue-row--muted { color: var(--secondary-text-color); }
  .rpc-rooms-overdue-daily { color: var(--secondary-text-color); font-size: var(--rpc-fs-m); margin-top: 2px; }
  /* v2.3.0 — Dirt correlation widget */
  .rpc-dirt-corr { font-size: var(--rpc-fs-m); }
  .rpc-dirt-corr-row { margin-bottom: 2px; }
  .rpc-dirt-corr-row--muted { color: var(--secondary-text-color); font-size: var(--rpc-fs-m); }
  .rpc-day-aggregate { font-size: var(--rpc-fs-m); }
  .rpc-day-no-detail { font-size: var(--rpc-fs-s); color: var(--secondary-text-color); margin-top: 4px; }
  /* F1: demand initiator badge — robot cleaned because floor was dirty */
  .rpc-initiator-badge {
    font-size: var(--rpc-fs-s); font-weight: 600;
    color: var(--rpc-blue); background: color-mix(in srgb, var(--rpc-blue) 12%, transparent);
    border: 1px solid color-mix(in srgb, var(--rpc-blue) 25%, transparent);
    border-radius: 4px; padding: 1px 5px; vertical-align: middle; white-space: nowrap;
    flex-shrink: 0;
  }
  /* v1.3 — WiFi sparkline row in day popover */
  .rpc-day-wifi {
    display: flex; align-items: center; gap: 6px;
    font-size: var(--rpc-fs-m); color: var(--secondary-text-color); margin-top: 2px;
  }

  /* ─── Zone 4 — Schedule ─── */
  .rpc-schedule-label { font-size: var(--rpc-fs-s); color: var(--secondary-text-color); }
  .rpc-presence-row { display: flex; gap: 16px; flex-wrap: wrap; }
  .rpc-presence-dot { display: flex; align-items: center; gap: 5px; font-size: var(--rpc-fs-m); }
  .rpc-dot { display: inline-block; width: var(--rpc-dot-size); height: var(--rpc-dot-size); border-radius: 50%; flex-shrink: 0; }
  .rpc-dot-green { background: var(--rpc-green); }
  .rpc-dot-amber { background: var(--rpc-amber); }
  .rpc-presence-label { color: var(--secondary-text-color); }

  /* ─── Zone 5 — Alerts ─── */
  .rpc-zone5 { animation: rpc-expand 0.2s ease-out; }
  .rpc-alert-box {
    display: flex; gap: 10px; align-items: flex-start;
    background: rgba(220,38,38,.07); border: 1px solid rgba(220,38,38,.2);
    border-radius: 8px; padding: 10px 12px;
  }
  .rpc-alert-box + .rpc-alert-box { margin-top: 8px; }
  .rpc-alert-icon    { font-size: var(--rpc-fs-l); flex-shrink: 0; line-height: 1.4; }
  .rpc-alert-text    { font-size: var(--rpc-fs-m); font-weight: 500; }
  .rpc-alert-sub     { font-size: var(--rpc-fs-m); color: var(--secondary-text-color); margin-top: 2px; }
  .rpc-alert-link    { display: inline-block; font-size: var(--rpc-fs-m); color: var(--rpc-blue-text); padding: 10px 0; }
  /* v2.2.0 B1 — resolved-error info line: informational, deliberately unalarming */
  .rpc-last-error-info { font-size: var(--rpc-fs-m); color: var(--secondary-text-color); margin: 4px 0 8px; }

  /* ─── Wave B/C additions ─── */

  /* B1 — Presence analytics */
  /* v3.4: Plan tab — like a phone's alarm list */
  .rpc-plan-summary { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 4px 12px; padding: 4px 0 10px;
    border-bottom: 1px solid var(--divider-color, rgba(0,0,0,.08)); }
  .rpc-plan-next-when { font-size: var(--rpc-fs-l); font-weight: 600; }
  .rpc-plan-next-when.rpc-plan-held { font-weight: 400; color: var(--secondary-text-color); font-size: var(--rpc-fs-m); }
  .rpc-plan-master { display: flex; align-items: center; gap: 6px 12px; }
  .rpc-plan-master:first-child { flex: 1 1 100%; justify-content: space-between; }
  .rpc-plan-why { grid-column: 1 / -1; font-size: var(--rpc-fs-s); color: var(--secondary-text-color); }
  .rpc-plan .rpc-zone-header { margin-top: 12px; }
  .rpc-plan-list { display: flex; flex-direction: column; }
  .rpc-plan-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 0;
    border-bottom: 1px solid var(--divider-color, rgba(0,0,0,.08)); }
  .rpc-plan-row:last-child { border-bottom: none; }
  .rpc-plan-what { min-width: 0; display: flex; flex-direction: column; gap: 4px; }
  .rpc-plan-time { font-size: calc(var(--rpc-fs-l) * 1.4); font-weight: 500; line-height: 1.1; font-variant-numeric: tabular-nums; }
  .rpc-plan-days { display: flex; gap: 4px; }
  .rpc-plan-dot { width: 20px; height: 20px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center;
    font-size: var(--rpc-fs-s); color: var(--secondary-text-color); }
  .rpc-plan-dot--on { background: var(--rpc-accent-bg, var(--primary-color)); color: var(--rpc-accent-fg, var(--text-primary-color, #fff)); font-weight: 600; }
  .rpc-plan-sub { font-size: var(--rpc-fs-s); color: var(--secondary-text-color); overflow-wrap: anywhere; }
  .rpc-plan-off .rpc-plan-time { color: var(--secondary-text-color); }
  .rpc-plan-off .rpc-plan-dot--on { background: none; color: var(--secondary-text-color); box-shadow: inset 0 0 0 1.5px currentColor; }
  /* v3.4 b3 — a row opens its editor; the editor under it. */
  button.rpc-plan-open { background: none; border: none; padding: 4px; margin: -4px; text-align: start; font: inherit;
    color: inherit; cursor: pointer; flex: 1 1 auto; border-radius: 8px; }
  button.rpc-plan-open:hover:not(:disabled) { background: var(--rpc-ctl-bg); }
  button.rpc-plan-open:disabled { cursor: default; }
  .rpc-plan-result:focus { outline: none; }
  .rpc-plan-row--open { border-bottom: none; }
  .rpc-plan-editor { display: flex; flex-direction: column; gap: 10px; padding: 10px 12px 12px; margin-bottom: 8px;
    border: 1px solid var(--rpc-ctl-border); border-radius: var(--rpc-btn-radius); background: var(--rpc-ctl-bg); }
  .rpc-plan-field { display: flex; flex-direction: column; gap: 4px; }
  .rpc-plan-field--row { flex-direction: row; align-items: center; justify-content: space-between; }
  .rpc-plan-time-input { font: inherit; font-size: var(--rpc-fs-l); font-variant-numeric: tabular-nums; padding: 6px 8px; min-height: 40px;
    border-radius: 8px; border: 1px solid var(--rpc-ctl-border); background: var(--card-background-color, #fff);
    color: var(--primary-text-color); align-self: flex-start; }
  .rpc-plan-day-picks { display: flex; gap: 4px; }
  .rpc-plan-day { flex: 1 1 0; min-width: 0; aspect-ratio: 1; max-width: 44px; border-radius: 50%; font: inherit; font-size: var(--rpc-fs-m);
    border: 1px solid var(--rpc-ctl-border); background: var(--card-background-color, #fff); color: var(--primary-text-color); cursor: pointer; padding: 0; }
  .rpc-plan-day--on { background: var(--rpc-accent-bg, var(--primary-color)); color: var(--rpc-accent-fg, var(--text-primary-color, #fff));
    border-color: transparent; font-weight: 600; }
  .rpc-plan-day:disabled { opacity: 0.45; cursor: default; }
  .rpc-plan-hint { font-size: var(--rpc-fs-s); color: var(--secondary-text-color); }
  /* v3.4 b4 (Z5) — a Prime plan's rooms, how often, name. */
  .rpc-plan-room-picks, .rpc-plan-chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .rpc-plan-room { display: inline-flex; align-items: center; gap: 6px; min-height: 40px; padding: 4px 12px; border-radius: 18px;
    font: inherit; font-size: var(--rpc-fs-m); border: 1px solid var(--rpc-ctl-border); background: var(--card-background-color, #fff);
    color: var(--primary-text-color); cursor: pointer; }
  .rpc-plan-room--on { background: var(--rpc-accent-bg, var(--primary-color)); color: var(--rpc-accent-fg, var(--text-primary-color, #fff)); border-color: transparent; }
  .rpc-plan-room:disabled { opacity: 0.45; cursor: default; }
  .rpc-plan-room-n { display: inline-grid; place-items: center; min-width: 18px; height: 18px; border-radius: 9px; font-size: var(--rpc-fs-s);
    font-weight: 600; background: var(--card-background-color, #fff); color: var(--primary-text-color); }
  .rpc-plan-name-input { font: inherit; padding: 6px 8px; min-height: 40px; border-radius: 8px; border: 1px solid var(--rpc-ctl-border);
    background: var(--card-background-color, #fff); color: var(--primary-text-color); max-width: 100%; box-sizing: border-box; }
  .rpc-plan-warn { font-size: var(--rpc-fs-m); color: var(--rpc-orange-text); }
  .rpc-plan-editor-actions { display: flex; flex-wrap: wrap; gap: 8px; }
  .rpc-plan-editor-actions .rpc-plan-delete { margin-inline-start: auto; }
  .rpc-plan-add { margin-top: 8px; align-self: flex-start; }
  .rpc-plan-result { font-size: var(--rpc-fs-m); color: var(--secondary-text-color); margin-bottom: 4px; }
  .rpc-plan-result--warn { color: var(--rpc-orange-text); }
  .rpc-plan-quiet { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; margin-top: 8px; font-size: var(--rpc-fs-m); }
  .rpc-plan-quiet-block { display: flex; flex-direction: column; gap: 8px; margin-top: 12px; }
  .rpc-plan-quiet-block .rpc-plan-quiet { align-items: center; margin-top: 0; }
  .rpc-plan-quiet-edit { margin-left: auto; }
  .rpc-plan-quiet-times { display: flex; flex-wrap: wrap; gap: 10px 20px; }
  .rpc-plan-same-day { font-size: var(--rpc-fs-m); }
  .rpc-left-out { font-size: var(--rpc-fs-m); margin-top: 8px; display: flex; flex-direction: column; align-items: flex-start; gap: 6px; }
  .rpc-plan-quiet-window.rpc-plan-off { text-decoration: line-through; color: var(--secondary-text-color); }
  .rpc-plan-note { font-size: var(--rpc-fs-m); color: var(--secondary-text-color); display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  .rpc-plan-good { margin-top: 4px; font-size: var(--rpc-fs-m); }
  .rpc-plan-good-row { display: flex; justify-content: space-between; gap: 8px; margin-bottom: 4px; }
  .rpc-schedule-time--approx { font-style: italic; }
  .rpc-presence-analytics {
    font-size: var(--rpc-fs-m); color: var(--secondary-text-color);
    margin-top: 6px; padding: 4px 2px;
  }

  /* B3 — Settings panel */
  .rpc-settings-divider { height: 1px; background: var(--divider-color, rgba(0,0,0,.08)); margin: 10px 0 0; }
  /* v3.4: the schedule moved to the Plan tab; at the top of ⚙ the tab bar's line is enough. */
  .rpc-tab-panel > .rpc-settings-divider:first-child { display: none; }
  .rpc-settings-row {
    display: flex; align-items: center; gap: 6px; width: 100%;
    background: none; border: none; cursor: pointer; font-family: inherit;
    font-size: var(--rpc-fs-m); color: var(--secondary-text-color);
    padding: 8px 2px; text-align: left;
  }
  .rpc-settings-row:hover { color: var(--primary-text-color); }
  .rpc-settings-icon { font-size: var(--rpc-fs-m); }
  .rpc-settings-label { flex: 1; }
  .rpc-settings-arrow { font-size: var(--rpc-fs-s); }

  .rpc-settings-panel {
    display: flex; flex-wrap: wrap; gap: 6px 16px;
    padding: 8px 2px 4px; animation: rpc-expand 0.15s ease-out;
  }
  .rpc-setting-item { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px 12px; flex: 1 1 100%; min-width: 0; }
  .rpc-setting-label { font-size: var(--rpc-fs-m); color: var(--secondary-text-color); }
  .rpc-setting-toggle {
    background: none; border: none; cursor: pointer; font-size: var(--rpc-fs-m);
    color: var(--primary-text-color); font-family: inherit; padding: 2px 4px;
    border-radius: 4px; display: inline-flex; align-items: center; gap: 8px; flex: none;
  }
  .rpc-setting-toggle:disabled { opacity: .6; cursor: default; }
  /* v3.7: a drawn switch; the word beside it says it too. */
  .rpc-switch { position: relative; flex: none; width: 36px; height: 20px; border-radius: 10px; box-sizing: border-box;
    border: 2px solid var(--secondary-text-color); background: none; transition: background 0.12s; }
  .rpc-switch::after { content: ''; position: absolute; top: 50%; left: 3px; width: 10px; height: 10px; border-radius: 50%;
    transform: translateY(-50%); background: var(--secondary-text-color); transition: left 0.12s; }
  .rpc-switch--on { background: var(--rpc-accent-bg, var(--primary-color)); border-color: var(--rpc-accent-bg, var(--primary-color)); }
  .rpc-switch--on::after { left: 19px; background: var(--rpc-accent-fg, #fff); }
  /* v3.2 (U16): select entities as real menus */
  .rpc-select {
    background: var(--rpc-select-bg);
    border: 1px solid var(--rpc-ctl-border);
    border-radius: var(--rpc-btn-radius); padding: 4px 8px; font-size: var(--rpc-fs-m); min-height: var(--rpc-target); min-width: 0;
    cursor: pointer; font-family: inherit; color: var(--primary-text-color); max-width: 100%;
  }
  .rpc-select:disabled { opacity: .6; cursor: default; }
  .rpc-map-floor-row { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; font-size: var(--rpc-fs-m); color: var(--secondary-text-color); }

  /* C1 — Lifetime stats */
  .rpc-lifetime-divider { height: 1px; background: var(--divider-color, rgba(0,0,0,.08)); margin: 10px 0 0; }
  .rpc-lifetime-toggle {
    background: none; border: none; cursor: pointer; font-family: inherit;
    font-size: var(--rpc-fs-m); color: var(--secondary-text-color);
    padding: 8px 2px; width: 100%; text-align: left;
  }
  .rpc-lifetime-toggle:hover { color: var(--primary-text-color); }
  .rpc-lifetime-stats {
    display: flex; gap: 12px; flex-wrap: wrap;
    font-size: var(--rpc-fs-m); color: var(--secondary-text-color);
    padding: 2px 2px 6px; animation: rpc-expand 0.15s ease-out;
  }
  .rpc-lifetime-arrow { color: var(--secondary-text-color); }
  .rpc-lifetime-stats span { white-space: nowrap; }
  .rpc-history-summary {
    display: flex; flex-wrap: wrap; align-items: center; gap: 4px 0;
    font-size: var(--rpc-fs-m); color: var(--secondary-text-color); margin-bottom: 8px;
  }
  .rpc-summary-sep { margin: 0 5px; opacity: 0.5; }
  /* v1.3 — speed trend colour tokens in history summary bar */
  .rpc-trend-declining { color: var(--rpc-amber-text); font-weight: 500; }
  .rpc-trend-improving { color: var(--rpc-green-text); font-weight: 500; }
  /* v2.0: heatmap promoted to full-width Map/History tabs — SVG now scales
   * responsively instead of rendering at fixed natural size. The svg's own
   * width/height attributes (200×NNN at the current 24px CELL constant in
   * heatmap.ts) become the intrinsic aspect-ratio source for the viewBox;
   * CSS width/height here override layout sizing without touching the
   * coordinate system inside the SVG, so heatmap.ts and its fixed-geometry
   * tests are unaffected by this purely presentational change.
   * clamp(min, container-driven, max): min ≈ 7 cols × 8px cells (smallest
   * touch-safe size per the v2.0 plan); max = current 200px / 24px cells
   * (the pre-v2.0 fixed size) so wide desktop columns don't render an
   * oversized calendar. */
  .rpc-heatmap-wrap { overflow: hidden; padding: 3px; margin: -3px; }
  .rpc-heatmap-wrap svg {
    display: block;
    width: clamp(88px, 100%, 344px);
    overflow: visible;
    height: auto;
  }
  .rpc-cal-label { fill: var(--secondary-text-color, #9ca3af); font-family: inherit; }
  .rpc-cal-month { font-weight: 600; }
  .rpc-cal-today { stroke: var(--primary-text-color); stroke-width: 2; }
  .rpc-skel { animation: rpc-skel-pulse 1.5s ease-in-out infinite; }
  .rpc-cal-legend { list-style: none; display: flex; flex-wrap: wrap; gap: 4px 14px; margin: 8px 0 10px; padding: 0; font-size: var(--rpc-fs-s); color: var(--secondary-text-color); }
  .rpc-cal-legend li { display: inline-flex; align-items: center; gap: 5px; }
  .rpc-cal-swatch { width: 14px; height: 14px; border-radius: 3px; color: #fff; font-weight: 700; font-size: 10px; line-height: 14px; text-align: center; }
  .rpc-history-empty { font-size: var(--rpc-fs-m); color: var(--secondary-text-color); padding: 8px 0; }
  .rpc-history-error   { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; font-size: var(--rpc-fs-m); color: var(--secondary-text-color); padding: 8px 0; }
  .rpc-history-partial { font-size: var(--rpc-fs-s); color: var(--secondary-text-color); margin-top: 6px; }
  .rpc-problem-zone    { font-size: var(--rpc-fs-m); color: var(--rpc-amber-text); margin-top: 8px; }

  /* ── v1.5 — History tab toggle (Calendar / Coverage) ─────────────────────── */
  .rpc-history-tabs { display: flex; gap: 6px; margin-bottom: 8px; }
  .rpc-tab {
    padding: 3px 12px; border-radius: var(--rpc-chip-radius);
    border: var(--rpc-chip-border-width) solid var(--rpc-chip-border);
    background: var(--rpc-chip-rest-bg); color: var(--secondary-text-color);
    font-size: var(--rpc-chip-font); font-weight: var(--rpc-chip-weight); cursor: pointer; font-family: inherit;
    transition: background 0.12s, color 0.12s;
  }
  .rpc-tab.active { background: var(--rpc-primary-bg, var(--primary-color, #2563eb)); color: var(--rpc-primary-fg, var(--text-primary-color, #fff)); border-color: transparent; }

  /* ── v1.5 — Coverage heatmap panel ──────────────────────────────────────── */
  .rpc-coverage-panel { margin-top: 8px; }
  /* v2.5.0 F11 (#20): the wrapper is the grid's content box — aspect ratio
     and a 70vh height cap come inline from coverageFrameStyles() — so a wide
     desktop column no longer scales the map past the screen, and the
     transparent part of the square picture is cropped. Every overlay (pins,
     rooms, zones) is positioned in % of this same box. */
  .rpc-coverage-image-wrap {
    position: relative; margin: 0 auto; overflow: hidden; border-radius: 8px; background: var(--rpc-map-bg);
  }
  .rpc-coverage-img { display: block; max-width: none; }
  .rpc-hazard-pin {
    position: absolute; transform: translate(-50%, -100%); font-size: var(--rpc-fs-l);
  }
  /* v3.7: what stands for something on a map is a button; its text shows
     in the line under the map. */
  .rpc-map-mark { cursor: pointer; line-height: 1; touch-action: manipulation; }
  .rpc-map-mark:not(.rpc-room-label) { display: inline-grid; place-items: center; min-width: 28px; min-height: 28px; padding: 0;
    border: none; border-radius: 8px; background: none; color: inherit; font-family: inherit; }
  .rpc-map-mark--open { box-shadow: 0 0 0 2px var(--primary-color, #2563eb); opacity: 1; }
  .rpc-map-mark.rpc-room-label--static { cursor: pointer; }
  .rpc-map-tip { font-size: var(--rpc-fs-m); color: var(--primary-text-color); }
  .rpc-map-tip:not(:empty) { margin-top: 8px; }
  /* Source-specific opacity: stuck hotspots fullweight, others slightly muted */
  .rpc-pin-robot_learned { opacity: 0.85; }
  .rpc-pin-keepout        { opacity: 0.80; }
  .rpc-coverage-legend {
    display: flex; flex-wrap: wrap; gap: 10px;
    font-size: var(--rpc-fs-s); color: var(--secondary-text-color); margin-top: 6px;
  }
  .rpc-coverage-updated { font-size: var(--rpc-fs-s); color: var(--secondary-text-color); margin-top: 4px; }
  .rpc-coverage-note    { font-size: var(--rpc-fs-s); color: var(--secondary-text-color); margin-top: 4px; font-style: italic; }

  /* ── v2.0 C7-ROOM-BOUNDS — room polygon overlay + tap-to-select ────────── */
  .rpc-room-overlay {
    position: absolute; top: 0; left: 0; width: 100%; height: 100%;
    pointer-events: none; /* polygons opt back in individually below */
  }
  .rpc-room-poly {
    fill: var(--primary-color, #2563eb); fill-opacity: 0.08;
    stroke: var(--primary-color, #2563eb); stroke-opacity: 0.35; stroke-width: calc(0.4px / var(--rpc-zoom, 1));
    cursor: pointer; pointer-events: auto;
  }
  .rpc-room-poly:hover       { fill-opacity: 0.16; stroke-opacity: 0.6; }
  .rpc-room-poly--selected   { fill-opacity: 0.28; stroke-opacity: 0.9; stroke-width: calc(0.6px / var(--rpc-zoom, 1)); }
  .rpc-room-label {
    position: absolute; transform: translate(-50%, -50%);
    font-size: var(--rpc-fs-s); padding: 1px 5px; border-radius: 8px;
    background: var(--card-background-color, #fff); color: var(--primary-text-color);
    box-shadow: 0 1px 2px rgba(0,0,0,.15);
    cursor: pointer; white-space: nowrap; pointer-events: auto;
    border: none; font-family: inherit; line-height: 1.4;
  }
  /* v3.1 (U35): a label button gets a 32 px hit area without growing. */
  button.rpc-room-label::after { content: ''; position: absolute; inset: -8px -2px; }
  /* v3.0 C — Map tab on the rooms map */
  .rpc-map-wrap { position: relative; overflow: hidden; margin: 0 auto; border-radius: var(--rpc-panel-radius); background: var(--rpc-map-bg); }
  .rpc-map-base { display: block; }
  /* v3.2: drawn normally — "screen" lightened it on the old dark map and
     washes it out to nothing on a light surface. */
  .rpc-map-coverage { position: absolute; opacity: 0.75; pointer-events: none; }
  .rpc-room-poly--static { cursor: default; fill-opacity: 0.04; }
  .rpc-room-label--static { cursor: default; opacity: 0.85; }
  /* v3.2 (U17): the robot stands out from any heatmap and any theme — a
     white-ringed dark disc with a halo, in no colour the heatmap uses. */
  .rpc-map-robot {
    position: absolute; width: 16px; height: 16px; transform: translate(-50%, -50%);
    border-radius: 50%; background: #111; border: 3px solid #fff;
    box-shadow: 0 0 0 2px #111, 0 0 10px 3px rgba(0,0,0,.45); pointer-events: none;
    z-index: 2;   /* above the labels: where the robot is matters more than a name it covers for a moment */
  }
  /* v3.2 (U11): while rooms are picked the heatmap steps back. */
  .rpc-map-wrap--picking .rpc-map-coverage { opacity: 0.3; }
  /* v3.2 (U15): a label that only fits as a mark */
  .rpc-room-label--mark { padding: 1px 3px; }
  .rpc-room-dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: currentColor; vertical-align: middle; opacity: .7; }
  /* v3.0 A5 — wide card: map column | header + tabs */
  .rpc-two-col { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); gap: 20px; align-items: start; }
  .rpc-col-map { position: sticky; top: 0; }
  /* narrow card: full-width action buttons */
  @container rpc (max-width: 340px) {
    .rpc-actions .rpc-btn { flex: 1 1 100%; }

  }
  /* v3.0 A4 — card diagnostics */
  .rpc-diag { font-size: var(--rpc-fs-m); margin: 6px 0 4px; }
  .rpc-diag-head { color: var(--secondary-text-color); margin-bottom: 6px; line-height: 1.5; }
  .rpc-diag-table { width: 100%; border-collapse: collapse; margin-bottom: 6px; }
  .rpc-diag-table td { padding: 2px 4px; border-bottom: 1px solid var(--divider-color); vertical-align: top; }
  .rpc-diag-table td:first-child, .rpc-diag-table td:last-child { white-space: nowrap; }
  .rpc-diag-table code { font-size: var(--rpc-fs-s); overflow-wrap: anywhere; }
  .rpc-diag-missing td { color: var(--secondary-text-color); }
  .rpc-diag-need { font-style: italic; font-size: var(--rpc-fs-s); }
  .rpc-diag-warn { color: var(--rpc-orange-text, var(--warning-color, #b45309)); margin: 4px 0 6px; line-height: 1.4; }
  .rpc-diag-derived { color: var(--secondary-text-color); margin-bottom: 8px; }
  .rpc-map-layers > .rpc-pass-chip { margin: 0 6px 6px 0; }
  /* v3.6 (L12) — zoom. The content is made larger than its frame and moved;
     "clip", because a hidden box can still be scrolled by a focused label. */
  [data-map-frame] { overflow: hidden; overflow: clip; touch-action: pan-x pan-y; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
  .rpc-map-content { position: absolute; }
  .rpc-map-zoomed { cursor: grab; }
  .rpc-map-dragging, .rpc-map-dragging * { cursor: grabbing !important; }
  /* The buttons float, so on a phone the chips use the room below them. */
  .rpc-map-controls { display: flow-root; margin-top: 8px; }
  .rpc-map-zoom { float: right; display: flex; gap: 6px; margin: 0 0 6px 6px; }
  .rpc-map-zoom-btn {
    display: inline-flex; align-items: center; justify-content: center; width: var(--rpc-target); height: var(--rpc-target); padding: 0;
    border: var(--rpc-chip-border-width) solid var(--rpc-chip-border); border-radius: var(--rpc-chip-radius);
    background: var(--rpc-chip-rest-bg); color: var(--primary-text-color); font: inherit; font-size: var(--rpc-fs-l); cursor: pointer;
    touch-action: manipulation;
  }
  .rpc-map-zoom-btn[aria-disabled] { opacity: .4; cursor: default; }
  .rpc-map-zoom-hint { display: none; }
  @media (any-pointer: coarse) { .rpc-map-zoom-hint { display: block; } }
  .rpc-map-floor { margin-bottom: 8px; }
  /* v3.2 (X2, U11): a picked room is a pill — name on the card colour, its
     number on a badge, a strong ring; colours from room-pill-palette. */
  .rpc-room-label--selected {
    background: var(--rpc-pill-bg, var(--card-background-color, #fff)); color: var(--rpc-pill-text, var(--primary-text-color));
    box-shadow: 0 0 0 2px var(--rpc-pill-badge, var(--primary-color, #2563eb)), 0 1px 4px rgba(0,0,0,.35);
    font-weight: 600; padding-left: 2px; z-index: 1;
  }
  .rpc-room-poly--selected { fill: var(--rpc-pill-badge, var(--primary-color, #2563eb)); }
  /* v3.2 (R4): the run's order in the header */
  .rpc-run-line { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 6px; margin-top: 4px; font-size: var(--rpc-fs-m); }
  .rpc-run-label { color: var(--secondary-text-color); }
  .rpc-run { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 0; list-style: none; margin: 0; padding: 0; }
  .rpc-run-step { display: inline-flex; align-items: center; white-space: nowrap; }
  .rpc-run-step + .rpc-run-step::before { content: '→'; margin: 0 6px; color: var(--secondary-text-color); }
  .rpc-run-glyph { margin-right: 3px; }
  .rpc-run-step--completed { color: var(--secondary-text-color); }
  .rpc-run-step--operating { font-weight: 600; }
  .rpc-skip-row { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; margin: 8px 0; }
  .rpc-skip-row .rpc-explain-btn { display: inline-flex; align-items: center; gap: 6px; }
  .rpc-skip-row .rpc-explain-btn:disabled { opacity: .5; cursor: default; }
  .rpc-skip-armed, .rpc-skip-armed:hover { border-color: var(--rpc-amber-text); color: var(--rpc-amber-text); }
  .rpc-skip-note { font-size: var(--rpc-fs-m); color: var(--rpc-amber-text); }
  .rpc-run-step--skipped { color: var(--secondary-text-color); text-decoration: line-through; }
  /* v3.2 (X2): the place of a picked room in the run */
  .rpc-room-num {
    display: inline-flex; align-items: center; justify-content: center;
    min-width: 1.4em; height: 1.4em; padding: 0 3px; margin-right: 4px; border-radius: 0.7em;
    font-size: 0.85em; font-weight: 700; line-height: 1;
    background: var(--rpc-pill-badge, var(--primary-color, #2563eb)); color: var(--rpc-pill-badge-text, #fff);
    box-shadow: var(--rpc-pill-badge-ring, none);
  }
  .rpc-map-selbar {
    display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; margin-top: 8px;
    padding: 6px 8px; border-radius: var(--rpc-panel-radius); background: var(--rpc-chip-bg);
    font-size: var(--rpc-fs-m);
  }
  .rpc-map-selbar-label { color: var(--secondary-text-color); }
  .rpc-map-selbar-list { display: flex; flex-wrap: wrap; gap: 4px 10px; flex: 1 1 auto; min-width: 0; }
  .rpc-map-selbar-item { display: inline-flex; align-items: center; white-space: nowrap; }

  /* ─── v3.2 clean dialog (native <dialog>, modal) ─── */
  .rpc-clean-dialog {
    width: min(440px, calc(100vw - 24px)); max-height: min(90vh, 720px); padding: 0;
    border: none; border-radius: var(--ha-card-border-radius, 12px);
    background: var(--card-background-color, #fff); color: var(--primary-text-color);
    box-shadow: 0 10px 40px rgba(0,0,0,.35); overflow: hidden;
    font-family: var(--paper-font-body1_-_font-family, inherit);
  }
  .rpc-clean-dialog[open]:not(:modal) { position: fixed; inset: 0; margin: auto; z-index: 10; }
  .rpc-clean-dialog::backdrop { background: rgba(0,0,0,.45); }
  .rpc-clean-form { display: flex; flex-direction: column; max-height: inherit; }
  .rpc-clean-head { display: flex; align-items: center; gap: 8px; padding: 14px 16px 6px; }
  .rpc-clean-title { flex: 1; margin: 0; font-size: 1.1em; font-weight: 600; }
  .rpc-clean-close {
    width: var(--rpc-target); height: var(--rpc-target); border: none; border-radius: 50%; background: none;
    color: var(--secondary-text-color); cursor: pointer; font-size: 1.1em;
  }
  .rpc-clean-close:hover { background: var(--secondary-background-color, #f3f4f6); }
  .rpc-clean-tabs { display: flex; flex-wrap: wrap; gap: 4px; padding: 0 12px 8px; border-bottom: 1px solid var(--divider-color, rgba(0,0,0,.12)); }
  .rpc-clean-tab {
    flex: 1 0 auto; padding: 6px 8px; border: none; border-radius: 8px; background: none; cursor: pointer;
    font: inherit; font-size: var(--rpc-fs-m); color: var(--secondary-text-color);
  }
  .rpc-clean-tab--on { background: var(--secondary-background-color, #f3f4f6); color: var(--primary-text-color); font-weight: 600; }
  .rpc-clean-body { overflow-y: auto; padding: 8px 12px; flex: 1 1 auto; }
  .rpc-clean-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
  .rpc-clean-row--sub { padding-left: 24px; }
  .rpc-clean-seg {
    display: flex; align-items: center; gap: 8px; width: 100%; padding: 6px 8px; text-align: left;
    border: 1px solid transparent; border-radius: 8px; background: none; cursor: pointer;
    font: inherit; font-size: var(--rpc-fs-m); color: var(--primary-text-color);
  }
  .rpc-clean-seg:hover { background: var(--secondary-background-color, #f3f4f6); }
  .rpc-clean-seg--on { border-color: var(--primary-color, #2563eb); }
  .rpc-clean-seg[aria-busy="true"] { opacity: .6; }
  .rpc-clean-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .rpc-clean-area { color: var(--secondary-text-color); font-size: var(--rpc-fs-s); }
  .rpc-clean-badge {
    display: inline-flex; align-items: center; justify-content: center; flex: none;
    width: 22px; height: 22px; border-radius: 50%; font-size: var(--rpc-fs-s); font-weight: 700;
    background: var(--rpc-pill-badge, var(--primary-color, #2563eb)); color: var(--rpc-pill-badge-text, #fff);
  }
  .rpc-clean-badge--empty { background: none; border: 1.5px solid var(--secondary-text-color, #727272); opacity: .55; }
  /* v3.2: the dialog's secondary actions (keep, ↑/↓, clear, take over) */
  .rpc-btn.rpc-btn-quiet { background: var(--rpc-ctl-bg); color: var(--primary-text-color); border: 1px solid var(--rpc-ctl-border); }
  .rpc-clean-group { margin: 10px 0 4px; font-size: var(--rpc-fs-s); font-weight: 600; color: var(--secondary-text-color); }
  .rpc-clean-stale, .rpc-clean-empty { color: var(--secondary-text-color); font-size: var(--rpc-fs-m); }
  .rpc-clean-switch {
    display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 8px 0; padding: 8px;
    border-radius: 8px; background: var(--secondary-background-color, #f3f4f6); font-size: var(--rpc-fs-m);
  }
  .rpc-clean-order { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 10px 0 4px; }
  .rpc-clean-order-label { width: 100%; font-size: var(--rpc-fs-s); font-weight: 600; color: var(--secondary-text-color); }
  .rpc-clean-order-list { display: flex; flex-wrap: wrap; gap: 4px; list-style: none; margin: 0; padding: 0; flex: 1 1 auto; }
  .rpc-clean-chip {
    display: inline-flex; align-items: center; gap: 4px; padding: 2px 10px 2px 3px;
    border: var(--rpc-chip-border-width) solid var(--rpc-chip-border); border-radius: var(--rpc-chip-radius); background: var(--rpc-chip-rest-bg);
    font: inherit; font-size: var(--rpc-chip-font); font-weight: var(--rpc-chip-weight); color: var(--primary-text-color); cursor: pointer;
  }
  .rpc-clean-chip--focus { border-color: var(--primary-color, #2563eb); box-shadow: 0 0 0 1px var(--primary-color, #2563eb); }
  .rpc-clean-chip--stale { text-decoration: line-through; color: var(--secondary-text-color); }
  .rpc-clean-move { min-width: 40px; padding: 4px 8px; }
  .rpc-clean-moves { display: inline-flex; gap: 6px; margin-left: auto; }
  /* a legend entry stays on one line with its symbol */
  .rpc-legend-item { white-space: nowrap; margin-right: 12px; display: inline-block; }
  .rpc-clean-option { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 8px 0; }
  .rpc-clean-option-label { width: 100%; font-size: var(--rpc-fs-s); font-weight: 600; color: var(--secondary-text-color); }
  .rpc-clean-suggestion { padding: 8px 0; border-bottom: 1px solid var(--divider-color, rgba(0,0,0,.08)); display: flex; flex-wrap: wrap; gap: 6px; }
  .rpc-clean-suggestion-title { width: 100%; font-weight: 600; }
  .rpc-clean-suggestion-text { width: 100%; color: var(--secondary-text-color); font-size: var(--rpc-fs-m); }
  .rpc-clean-foot { padding: 8px 16px 14px; border-top: 1px solid var(--divider-color, rgba(0,0,0,.12)); display: flex; flex-direction: column; gap: 6px; }
  .rpc-clean-block { color: var(--rpc-red-text, var(--error-color, #b91c1c)); font-size: var(--rpc-fs-m); }
  .rpc-clean-warn { display: flex; align-items: center; gap: 6px; color: var(--rpc-amber-text, #92400e); font-size: var(--rpc-fs-m); }
  .rpc-clean-plan { font-size: var(--rpc-fs-m); color: var(--secondary-text-color); }
  .rpc-clean-plan-note { display: block; font-size: var(--rpc-fs-s); }
  .rpc-clean-actions { display: flex; justify-content: flex-end; gap: 8px; }
  .rpc-clean-actions .rpc-btn-primary { flex: 1 1 auto; }
  .rpc-clean-dialog .rpc-send-error { margin: 0 16px 8px; }
  /* v2.3.0 ZONE-OVERLAY / F24 */
  .rpc-legend-swatch { display: inline-block; width: 10px; height: 10px; vertical-align: middle; }
  .rpc-legend-observed { border-radius: 50%; background: var(--rpc-amber, #d97706); opacity: 0.6; }
  .rpc-legend-keepout {
    background: rgba(220, 38, 38, 0.12); border: 1px dashed var(--rpc-red, #dc2626);
  }
  .rpc-zone-observed {
    fill: var(--rpc-amber, #d97706); fill-opacity: 0.5; stroke: none;
  }
  .rpc-zone-keepout {
    fill: var(--rpc-red, #dc2626); fill-opacity: 0.12;
    stroke: var(--rpc-red, #dc2626); stroke-opacity: 0.6; stroke-width: calc(0.4px / var(--rpc-zoom, 1));
    stroke-dasharray: 2 1;
  }
  .rpc-door-marker {
    position: absolute; transform: translate(-50%, -50%);
    font-size: var(--rpc-fs-m);
  }
  .rpc-furniture-mark { position: absolute; transform: translate(-50%, -50%); }
  .rpc-furniture-shadow { width: 10px; height: 10px; border-radius: 2px; background: var(--secondary-text-color); opacity: 0.6; }

  /* ── v1.5 — F8 room coverage chips in day popover ───────────────────────── */
  .rpc-cov-green { color: var(--rpc-green-text); }
  .rpc-cov-amber { color: var(--rpc-amber-text); }
  .rpc-cov-red   { color: var(--rpc-red-text);   }
  .rpc-alignment-note { font-size: var(--rpc-fs-s); color: var(--secondary-text-color); margin-top: 2px; }

  /* ── v1.6 — Status zone: destination + cleaned rooms + demand ─────────────── */
  .rpc-mission-dest   { font-size: var(--rpc-fs-m); color: var(--secondary-text-color); margin-top: 4px; padding-left: 2px; }




  /* ── v2.0 — header: unified spatial line (F11 + C3-PROGRESS merge), recharge line ── */

  /* v2.1.0 A4 — current-room line */
  /* v2.1.0 A1 — connectivity indicator (only rendered when degraded) */
  /* v2.1.0 A2 — firmware badge (24h after a firmware change) */

  /* ── v2.0 — tab bar ─────────────────────────────────────────────────────── */
  .rpc-tab-bar {
    display: flex; gap: 2px; margin: 6px 0 4px;
    border-bottom: 1px solid var(--divider-color, rgba(0,0,0,.08));
  }
  .rpc-tab-btn {
    flex: 1; display: flex; align-items: center; justify-content: center; gap: 5px;
    background: none; border: none; cursor: pointer; font-family: inherit;
    padding: 8px 4px; font-size: var(--rpc-fs-m); color: var(--secondary-text-color, #9ca3af);
    position: relative; border-bottom: 2px solid transparent;
  }
  .rpc-tab-btn--active {
    color: var(--primary-text-color); border-bottom-color: var(--primary-color, #2563eb);
    font-weight: 600;
  }
  .rpc-tab-icon  { font-size: var(--rpc-fs-l); }
  .rpc-tab-label { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .rpc-tab-btn { min-width: 0; }
  /* ⚙ has no word: it takes its icon's width, the tabs with words the rest. */
  .rpc-tab-btn--icon { flex: 0 0 48px; }
  /* v3.4: five tabs. Above 360 px a word too long is cut with "…"; below,
     only the open tab keeps its word and the others show their icon and keep their name for screen readers
     (aria-label). Long words ("Historique", "Entretien") would overflow. */
  @container rpc (max-width: 360px) {
    .rpc-tab-btn:not(.rpc-tab-btn--active) .rpc-tab-label { display: none; }
    /* Icons take their own width; the open tab keeps its whole word. */
    .rpc-tab-btn:not(.rpc-tab-btn--active) { flex: 0 0 44px; }
  }
  .rpc-tab-badge {
    position: absolute; top: 4px; right: 18%;
    width: 7px; height: 7px; border-radius: 50%; background: var(--rpc-amber);
  }
  .rpc-tab-panel { padding-top: 4px; }

  /* ── v1.6 — History zone: traversal row ─────────────────────────────────── */
  .rpc-trav-room      { white-space: nowrap; }
  .rpc-trav-sep       { color: var(--secondary-text-color); font-size: var(--rpc-fs-s); }
  .rpc-mission-dest-popover { width: 100%; padding-left: 20px; font-size: var(--rpc-fs-s); color: var(--secondary-text-color); margin-top: 2px; }

  /* ── v1.6 — Health zone: energy row ─────────────────────────────────────── */
  .rpc-energy-val     { font-size: var(--rpc-fs-m); color: var(--secondary-text-color); margin-left: auto; }

  /* ── v1.6 — Schedule zone: optimal window ───────────────────────────────── */
  .rpc-optimal-star   { font-size: var(--rpc-fs-s); color: var(--rpc-blue); margin-left: 4px; vertical-align: super; }

  /* ── v1.6 — Household zone ──────────────────────────────────────────────── */
  .rpc-zone7            { }
  .rpc-household-robot  { display: block; width: 100%; box-sizing: border-box; text-align: left; font-family: inherit; font-size: var(--rpc-fs-m);
    background: none; color: var(--primary-text-color); border: 1px solid var(--divider-color); border-radius: var(--rpc-panel-radius); padding: 10px 12px; margin-bottom: 8px; }
  button.rpc-household-robot { cursor: pointer; }
  button.rpc-household-robot:hover { border-color: var(--primary-color); }
  .rpc-household-line { display: block; margin-top: 2px; }
  .rpc-household-line:first-child { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 0; }
  .rpc-household-line.rpc-household-meta { margin-left: 0; }
  .rpc-household-skel-row { display: flex; padding: 8px 0; }
  .rpc-household-name   { font-weight: 500; min-width: 80px; }
  .rpc-household-meta   { font-size: var(--rpc-fs-s); color: var(--secondary-text-color); margin-left: auto; }
  .rpc-household-combined { display: flex; align-items: baseline; gap: 8px; font-size: var(--rpc-fs-m); padding: 6px 0 0; }
  .rpc-household-floors   { margin-bottom: 4px; }
  .rpc-household-floor    { display: flex; align-items: baseline; gap: 8px; font-size: var(--rpc-fs-s); color: var(--secondary-text-color); padding: 2px 0; }
  .rpc-household-floor-label { font-weight: 500; }
  /* v2.5.0 FLEET-1 — fleet-health rollup line + per-robot attention badge */
  .rpc-household-fleet-health { font-size: var(--rpc-fs-m); padding: 2px 0 6px; font-weight: 500; }
  .rpc-household-fleet-ok     { color: var(--rpc-green-text); }
  .rpc-household-fleet-warn   { color: var(--rpc-amber-text); }
  .rpc-household-attention    { color: var(--rpc-amber-text); display: flex; justify-content: flex-start; align-items: center; gap: 6px; font-size: var(--rpc-fs-m); }
  /* v2.5.0 — household view loading skeleton, same pulse timing as
     renderSkeletonHeatmap()'s .rpc-skel (heatmap.ts), reimplemented here
     for plain HTML bars rather than SVG rects. */
  @keyframes rpc-skel-pulse { 0%,100% { opacity: .35 } 50% { opacity: .7 } }
  .rpc-household-skel-row { animation: rpc-skel-pulse 1.5s ease-in-out infinite; }
  .rpc-skel-bar { display: inline-block; height: 10px; border-radius: 3px; background: var(--rpc-grey-light, #e5e7eb); }
  .rpc-skel-bar--name { width: 70px; }
  .rpc-skel-bar--pct  { width: 28px; margin-left: 8px; }
  .rpc-skel-bar--meta { width: 90px; margin-left: auto; }
  /* v2.0 — household view "← Back" chip */
  .rpc-household-back {
    background: none; border: none; cursor: pointer; font-family: inherit;
    color: var(--rpc-blue-text); font-size: var(--rpc-fs-m); padding: 4px 2px 10px;
  }

  /* ─── v3.1 shell, honest header, access ─── */
  ha-card.rpc-card { display: block; }
  .rpc-visually-hidden {
    position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0;
    overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0;
  }
  .rpc-loading, .rpc-config-error { color: var(--secondary-text-color); font-size: var(--rpc-fs-m); }
  .rpc-config-error { color: var(--rpc-red-text); }
  ha-icon.rpc-icon, ha-icon.rpc-tab-icon, ha-icon.rpc-state-icon, ha-icon.rpc-battery-icon { --mdc-icon-size: 20px; }
  ha-icon.rpc-robot-icon { --mdc-icon-size: 22px; color: var(--secondary-text-color); }
  /* v3.3: Bubble Card and Mushroom put an entity's icon in a circle. */
  :host([data-look="bubble"]) .rpc-robot-icon, :host([data-look="mushroom"]) .rpc-robot-icon {
    display: inline-flex; align-items: center; justify-content: center; flex: none;
    width: var(--rpc-icon-box); height: var(--rpc-icon-box);
    background: var(--rpc-icon-bg); border-radius: var(--rpc-icon-radius);
  }
  .rpc-icon { display: inline-flex; line-height: 1; }
  ha-icon.rpc-room-icon { --mdc-icon-size: 14px; vertical-align: -2px; }

  .rpc-robot-identity { flex-wrap: wrap; row-gap: 4px; }
  .rpc-robot-name { color: var(--primary-text-color); font-size: var(--rpc-fs-l); }
  .rpc-battery {
    display: inline-flex; align-items: center; gap: 2px; margin-left: auto;
    font-size: var(--rpc-fs-m); color: var(--secondary-text-color); white-space: nowrap;
  }
  .rpc-battery-low { color: var(--rpc-red-text); font-weight: 600; }
  .rpc-connectivity {
    display: inline-flex; align-items: center; gap: 4px; font-size: var(--rpc-fs-s);
    color: var(--secondary-text-color); white-space: nowrap;
  }
  .rpc-attention {
    display: inline-flex; align-items: center; gap: 4px; min-height: var(--rpc-target); min-width: var(--rpc-target);
    padding: 0 10px; border-radius: 22px; border: 1px solid var(--rpc-attn-border); cursor: pointer;
    background: color-mix(in srgb, var(--rpc-amber) 12%, transparent); color: var(--rpc-amber-text);
    font: inherit; font-size: var(--rpc-fs-m); font-weight: 600;
  }

  .rpc-state-row { display: flex; align-items: center; gap: 8px; margin-bottom: 2px; }
  .rpc-state-label { font-size: var(--rpc-fs-l); font-weight: 600; }
  .rpc-state-dot { display: inline-flex; font-size: var(--rpc-fs-l); }
  .rpc-tone-ok     .rpc-state-dot { color: var(--rpc-green-text); }
  .rpc-tone-active .rpc-state-dot { color: var(--rpc-blue-text); }
  .rpc-tone-warn   .rpc-state-dot, .rpc-tone-warn .rpc-state-label { color: var(--rpc-amber-text); }
  .rpc-tone-error  .rpc-state-dot, .rpc-tone-error .rpc-state-label { color: var(--rpc-red-text); }
  .rpc-tone-muted  .rpc-state-dot { color: var(--secondary-text-color); }
  .rpc-tone-error  { border-left: 3px solid var(--rpc-red); padding-left: 10px; }
  .rpc-tone-warn   { border-left: 3px solid var(--rpc-amber); padding-left: 10px; }
  .rpc-state-detail { font-size: var(--rpc-fs-m); margin-top: 2px; }
  .rpc-context-line { font-size: var(--rpc-fs-m); color: var(--secondary-text-color); margin-top: 4px; }
  .rpc-firmware-note { font-size: var(--rpc-fs-s); color: var(--secondary-text-color); margin-top: 4px; }
  .rpc-send-waiting { font-size: var(--rpc-fs-m); color: var(--secondary-text-color); margin-top: 6px; }
  .rpc-send-error { font-size: var(--rpc-fs-m); }

  .rpc-actions .rpc-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; }
  .rpc-actions .rpc-btn:not(.rpc-btn-primary) {
    background: var(--rpc-act2-bg); color: var(--rpc-act2-fg);
    border: 1px solid var(--rpc-act2-border);
  }
  .rpc-actions .rpc-btn-primary { width: auto; }

  /* U35: targets */
  .rpc-btn, .rpc-tab-btn, .rpc-household-back { min-height: var(--rpc-target); }
  .rpc-pass-chip, .rpc-layer-chip, .rpc-setting-toggle, .rpc-clean-seg, .rpc-clean-chip, .rpc-clean-tab { min-height: var(--rpc-target); }
  .rpc-btn[aria-disabled="true"] { opacity: .45; cursor: default; }
  .rpc-map-selbar .rpc-btn-text { min-width: var(--rpc-target); min-height: var(--rpc-target); margin: 0; }
  .rpc-household-back { display: inline-flex; align-items: center; gap: 4px; }

  /* U30: a visible focus ring everywhere */
  button:focus-visible, select:focus-visible, input:focus-visible, [tabindex]:focus-visible, [role="button"]:focus-visible {
    outline: 2px solid var(--primary-color, #2563eb); outline-offset: 2px;
  }
  g[tabindex]:focus-visible { outline: none; }
  g[tabindex]:focus-visible rect { stroke: var(--primary-text-color); stroke-width: 2px; }

  /* ─── v3.3 Care on the integration's maintenance model ─── */
  .rpc-care section { margin-top: 14px; }
  .rpc-care section:first-child { margin-top: 0; }
  .rpc-care-todo { border: 1px solid var(--divider-color); border-radius: var(--rpc-panel-radius); padding: 10px 12px; }
  .rpc-care-item + .rpc-care-item { border-top: 1px solid var(--divider-color); margin-top: 10px; padding-top: 10px; }
  .rpc-care-item-head, .rpc-care-row-head { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
  .rpc-care-title { font-weight: 600; font-size: var(--rpc-fs-l); flex: 1 1 auto; }
  .rpc-care-name { flex: 1 1 auto; font-size: var(--rpc-fs-m); color: var(--primary-text-color); }
  .rpc-care-level { display: inline-flex; align-items: center; gap: 5px; font-size: var(--rpc-fs-s); font-weight: 600; white-space: nowrap; }
  .rpc-care-dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; }
  .rpc-care-pct { font-size: var(--rpc-fs-m); font-weight: 600; min-width: 3.2em; text-align: right; }
  .rpc-care-sub { font-size: var(--rpc-fs-s); color: var(--secondary-text-color); margin-top: 3px; }
  .rpc-care-row { padding: 8px 0; }
  .rpc-care-row + .rpc-care-row { border-top: 1px solid var(--divider-color); }
  .rpc-care-row--snoozed .rpc-care-name { color: var(--secondary-text-color); }
  .rpc-care-track { flex: none; margin-top: 6px; }
  .rpc-care-row-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .rpc-care-row-foot .rpc-care-sub { margin-top: 0; }
  .rpc-care-mini { background: none; border: 1px solid transparent; border-radius: var(--rpc-btn-radius); color: var(--rpc-blue-text);
    font: inherit; font-size: var(--rpc-fs-s); font-weight: 500; min-height: var(--rpc-target); padding: 0 8px; cursor: pointer; white-space: nowrap; }
  .rpc-care-mini:hover:not(:disabled) { border-color: var(--divider-color); }
  .rpc-care-mini.rpc-care-done--armed { border-color: var(--rpc-orange); color: var(--rpc-orange-text); font-weight: 600; }
  .rpc-care-cloud { flex: 1 1 100%; margin-top: 0; color: var(--primary-text-color); }
  [data-maint-item]:focus:not(:focus-visible) { outline: none; }
  .rpc-care-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 8px; }
  .rpc-care-actions .rpc-btn { width: auto; flex: 0 0 auto; margin: 0; padding: 6px 14px; min-height: var(--rpc-target); font-size: var(--rpc-fs-m); }
  .rpc-care-done--armed, .rpc-btn.rpc-btn-quiet.rpc-care-done--armed { border-color: var(--rpc-orange); color: var(--rpc-orange-text); font-weight: 600; }
  .rpc-care-later { min-height: var(--rpc-target); }
  .rpc-care-link { font-size: var(--rpc-fs-m); color: var(--rpc-blue-text); padding: 10px 4px; }
  .rpc-care-missing, .rpc-care-note { font-size: var(--rpc-fs-m); color: var(--primary-text-color); background: var(--secondary-background-color); border-radius: 8px; padding: 10px 12px; margin-bottom: 12px; }
  .rpc-care-details { margin-top: 6px; }

  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { animation: none !important; transition: none !important; }
  }
`;
