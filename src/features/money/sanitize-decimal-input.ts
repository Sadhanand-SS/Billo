/**
 * Strips non-numeric characters while keeping at most one decimal point,
 * `maxIntDigits` integer digits, and 2 fractional digits.
 */
export function sanitizeDecimalInput(raw: string, maxIntDigits: number): string {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  const dotIdx = cleaned.indexOf('.');
  if (dotIdx === -1) {
    return cleaned.slice(0, maxIntDigits);
  }
  const intPart = cleaned.slice(0, dotIdx).slice(0, maxIntDigits);
  const fracPart = cleaned
    .slice(dotIdx + 1)
    .replace(/\./g, '')
    .slice(0, 2);
  return `${intPart || '0'}.${fracPart}`;
}

/** Converts integer paise to plain decimal string suitable for rupee input fields. */
export function paiseToDecimalInput(paise: number): string {
  const whole = Math.floor(paise / 100);
  const rem = paise % 100;
  return rem === 0 ? String(whole) : `${whole}.${String(rem).padStart(2, '0')}`;
}
