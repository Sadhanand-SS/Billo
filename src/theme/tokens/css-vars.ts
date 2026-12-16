import type { ThemeTokens } from './types';

function toKebab(segment: string): string {
  return segment.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

function flattenEntries(obj: unknown, prefix: string[], out: Array<[string, string]>): void {
  if (typeof obj === 'string') {
    out.push([`--billo-${prefix.map(toKebab).join('-')}`, obj]);
    return;
  }
  if (Array.isArray(obj)) {
    obj.forEach((item, index) => {
      flattenEntries(item, [...prefix, String(index + 1)], out);
    });
    return;
  }
  if (obj && typeof obj === 'object') {
    for (const [key, value] of Object.entries(obj)) {
      flattenEntries(value, [...prefix, key], out);
    }
  }
}

export function tokensToCssVarRecord(tokens: ThemeTokens): Record<string, string> {
  const entries: Array<[string, string]> = [];
  flattenEntries(tokens, [], entries);
  return Object.fromEntries(entries);
}

export function tokensToCssText(light: ThemeTokens, dark: ThemeTokens): string {
  const lightVars = Object.entries(tokensToCssVarRecord(light))
    .map(([k, v]) => `  ${k}: ${v};`)
    .join('\n');
  const darkVars = Object.entries(tokensToCssVarRecord(dark))
    .map(([k, v]) => `  ${k}: ${v};`)
    .join('\n');

  return [
    `:root, :root[data-billo-scheme="light"] {\n  color-scheme: light;\n${lightVars}\n}`,
    `:root[data-billo-scheme="dark"] {\n  color-scheme: dark;\n${darkVars}\n}`,
    `@media (prefers-color-scheme: dark) {\n  :root:not([data-billo-scheme="light"]) {\n    color-scheme: dark;\n${darkVars}\n  }\n}`,
  ].join('\n\n');
}

function makeVarRefs<T>(sample: T, prefix: string[] = []): T {
  if (typeof sample === 'string') {
    return `var(--billo-${prefix.map(toKebab).join('-')})` as T;
  }
  if (Array.isArray(sample)) {
    return sample.map((item, index) => makeVarRefs(item, [...prefix, String(index + 1)])) as T;
  }
  if (sample && typeof sample === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(sample)) {
      result[key] = makeVarRefs(value, [...prefix, key]);
    }
    return result as T;
  }
  return sample;
}

export function createBilloVarRefs(sample: ThemeTokens): ThemeTokens {
  return makeVarRefs(sample);
}
