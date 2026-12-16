import { formatINR, toPaise } from '@/domain/money/paise';

function lookupName(
  nameById: ReadonlyMap<string, string> | Record<string, string>,
  uid: string,
): string | undefined {
  if (nameById instanceof Map) {
    return nameById.get(uid);
  }
  return (nameById as Record<string, string>)[uid];
}

export function formatNetDeltaSummary(
  netDelta: Record<string, number>,
  nameById: ReadonlyMap<string, string> | Record<string, string>,
  currentUserId?: string,
): string {
  const entries = Object.entries(netDelta).filter(([, v]) => v !== 0);
  if (entries.length === 0) {
    return 'No balance changes';
  }

  return entries
    .map(([uid, delta]) => {
      const label = uid === currentUserId ? 'You' : (lookupName(nameById, uid) ?? 'Member');
      const absText = formatINR(toPaise(Math.abs(delta)));
      return `${label} ${delta > 0 ? '+' : '−'}${absText}`;
    })
    .join(', ');
}
