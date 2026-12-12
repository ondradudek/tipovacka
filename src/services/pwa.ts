export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export interface DevicePlatformInfo {
  isIos: boolean;
  isAndroid: boolean;
  isStandalone: boolean;
}

export function detectDevicePlatform(): DevicePlatformInfo {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { isIos: false, isAndroid: false, isStandalone: false };
  }

  const ua = navigator.userAgent || '';
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);

  const navStandalone = Boolean(
    (navigator as Navigator & { standalone?: boolean }).standalone
  );
  const displayStandalone = window.matchMedia?.('(display-mode: standalone)').matches ?? false;

  return {
    isIos,
    isAndroid,
    isStandalone: navStandalone || displayStandalone,
  };
}
