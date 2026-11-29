export const ANALYTICS_CONSENT_KEY = 'cookie-consent';
export const ANALYTICS_CONSENT_CHANGED = 'analytics-consent-changed';

export function hasAnalyticsConsent(): boolean {
  try {
    return window.localStorage.getItem(ANALYTICS_CONSENT_KEY) === 'accepted';
  } catch {
    return false;
  }
}
