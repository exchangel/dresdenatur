import { DateTime } from 'luxon';
import { BERLIN } from '../lib/config';

// "today" always means today in dresden, also when the PC clock is set to another zone.
export function todayISO(): string {
  const override = new URLSearchParams(location.hash.split('?')[1]).get('today');
  if (override && /^\d{4}-\d{2}-\d{2}$/.test(override)) return override;
  return DateTime.now().setZone(BERLIN).toISODate()!;
}
