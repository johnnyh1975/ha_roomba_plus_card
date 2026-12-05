/**
 * service.ts — v3.1 (B4): how the card calls Home Assistant services and
 * what it says when one is refused.
 *
 * - **One message per refusal.** The frontend's `hass.callService` shows its
 *   own toast on failure unless the 5th argument is false. The card shows
 *   the reason where the user tapped (the header's error line), so it turns
 *   the toast off; up to 3.0.3 a refused start produced both.
 * - **In the user's language.** The integration raises translated errors
 *   (`ServiceValidationError` with `translation_domain`, `translation_key`,
 *   `translation_placeholders`, 110 keys in 8 languages). The error's
 *   `message` is the English text; the frontend translates the toast from
 *   the `exceptions` category, which it loads on demand. The card does the
 *   same, so a German user reads "Raum nicht gefunden", not
 *   "Unknown room(s): …".
 */
import type { HomeAssistant } from './types.js';
import { t, resolveLang } from './i18n/index.js';

export function callService(
  hass: HomeAssistant, domain: string, service: string, data: Record<string, unknown>,
): Promise<unknown> {
  return hass.callService(domain, service, data, undefined, false);
}

interface HaServiceError {
  message?: unknown;
  translation_domain?: unknown;
  translation_key?: unknown;
  translation_placeholders?: unknown;
}

/** The text to show for a refused call: the integration's translated
 *  reason, else the error's own message, else "may not have arrived". */
export async function describeServiceError(hass: HomeAssistant, e: unknown): Promise<string> {
  const err = (e ?? {}) as HaServiceError;
  const domain = typeof err.translation_domain === 'string' ? err.translation_domain : null;
  const key = typeof err.translation_key === 'string' ? err.translation_key : null;
  if (domain && key) {
    const placeholders = err.translation_placeholders && typeof err.translation_placeholders === 'object'
      ? err.translation_placeholders as Record<string, unknown> : undefined;
    const id = `component.${domain}.exceptions.${key}.message`;
    try {
      const localize = typeof hass.loadBackendTranslation === 'function'
        ? await hass.loadBackendTranslation('exceptions', domain)
        : hass.localize?.bind(hass);
      const text = localize?.(id, placeholders);
      if (typeof text === 'string' && text.trim() !== '' && text !== id) return text;
    } catch { /* fall back to the message */ }
  }
  if (typeof err.message === 'string' && err.message.trim() !== '') return err.message;
  return t(resolveLang(hass.language), 'card.sendCommandUnclear');
}

/**
 * v3.2 (B4, R3): an action that answers (`plan_clean`). HA's frontend has no
 * `callService` with a response, so it goes over the websocket with
 * `return_response`; an answer without a response is an error.
 */
export async function callServiceWithResponse<T>(
  hass: HomeAssistant, domain: string, service: string, data: Record<string, unknown>,
): Promise<T> {
  const r = await hass.callWS({ type: 'call_service', domain, service, service_data: data, return_response: true }) as { response?: T } | null;
  if (!r || r.response === undefined) throw new Error(`${domain}.${service} gave no response`);
  return r.response;
}
