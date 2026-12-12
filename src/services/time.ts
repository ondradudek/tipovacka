/**
 * Pomocné funkce pro práci s UTC ISO 8601 časy a formátováním do lokálního pásma (např. Europe/Prague).
 */

export function formatLocalDateTime(isoUtc: string): string {
  const date = new Date(isoUtc);
  if (Number.isNaN(date.getTime())) return 'Neplatný čas';
  return new Intl.DateTimeFormat('cs-CZ', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatLocalDateFull(isoUtc: string): string {
  const date = new Date(isoUtc);
  if (Number.isNaN(date.getTime())) return 'Neplatné datum';
  return new Intl.DateTimeFormat('cs-CZ', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatLocalTimeOnly(isoUtc: string): string {
  const date = new Date(isoUtc);
  if (Number.isNaN(date.getTime())) return '--:--';
  return new Intl.DateTimeFormat('cs-CZ', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export interface CountdownParts {
  totalMs: number;
  isExpired: boolean;
  isUrgentUnderHour: boolean;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  formatted: string;
}

export function getCountdown(deadlineIsoUtc: string, nowMs = Date.now()): CountdownParts {
  const targetMs = new Date(deadlineIsoUtc).getTime();
  const diff = targetMs - nowMs;

  if (Number.isNaN(targetMs) || diff <= 0) {
    return {
      totalMs: 0,
      isExpired: true,
      isUrgentUnderHour: false,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      formatted: 'Uzavřeno',
    };
  }

  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const pad = (n: number) => String(n).padStart(2, '0');
  let formatted = `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  if (days > 0) {
    formatted = `${days}d ${pad(hours)}h ${pad(minutes)}m`;
  }

  return {
    totalMs: diff,
    isExpired: false,
    isUrgentUnderHour: diff < 60 * 60 * 1000,
    days,
    hours,
    minutes,
    seconds,
    formatted,
  };
}

/** Převede UTC ISO string na hodnotu pro <input type="datetime-local" /> v lokálním čase */
export function isoUtcToLocalInputValue(isoUtc: string): string {
  const d = new Date(isoUtc);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Převede hodnotu z <input type="datetime-local" /> zpět na ISO 8601 UTC string */
export function localInputValueToIsoUtc(localVal: string): string {
  const d = new Date(localVal);
  if (Number.isNaN(d.getTime())) return new Date().toISOString();
  return d.toISOString();
}
