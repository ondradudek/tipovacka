const SESSION_TOKEN_KEY = 'tipovacka_session_token_v1';
const API_CONFIG_KEY = 'tipovacka_api_config_v1';

export const DEFAULT_LIVE_API_URL =
  import.meta.env.VITE_API_URL ||
  'https://script.google.com/macros/s/AKfycbwD3BHEH1OvqioBOnLnjeHOWD_XgyqVOMePuX0G-YqutnVmqroyPOsvb4zikRh2zt7G/exec';

export interface StoredApiConfig {
  mode: 'mock' | 'live';
  liveApiUrl: string;
}

export function loadStoredSessionToken(): string | null {
  try {
    return localStorage.getItem(SESSION_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function saveStoredSessionToken(token: string): void {
  try {
    localStorage.setItem(SESSION_TOKEN_KEY, token);
  } catch {
    // Ignorujeme chybu kvóty
  }
}

export function clearStoredSessionToken(): void {
  try {
    localStorage.removeItem(SESSION_TOKEN_KEY);
  } catch {
    // Ignorujeme
  }
}

export function loadApiConfig(): StoredApiConfig {
  const defaultMode: 'mock' | 'live' = DEFAULT_LIVE_API_URL ? 'live' : 'mock';
  try {
    const raw = localStorage.getItem(API_CONFIG_KEY);
    if (!raw) {
      return { mode: defaultMode, liveApiUrl: DEFAULT_LIVE_API_URL };
    }
    const parsed = JSON.parse(raw) as Partial<StoredApiConfig>;
    const resolvedUrl =
      typeof parsed.liveApiUrl === 'string' && parsed.liveApiUrl.trim()
        ? parsed.liveApiUrl.trim()
        : DEFAULT_LIVE_API_URL;
    return {
      mode: parsed.mode === 'mock' ? 'mock' : resolvedUrl ? 'live' : 'mock',
      liveApiUrl: resolvedUrl,
    };
  } catch {
    return { mode: defaultMode, liveApiUrl: DEFAULT_LIVE_API_URL };
  }
}

export function saveApiConfig(config: StoredApiConfig): void {
  try {
    localStorage.setItem(API_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // Ignorujeme
  }
}
