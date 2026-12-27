import type { FestiGuest, GuestSummaryCounts, RsvpSyncEvaluation } from './types';

export function summarizeGuests(guests: readonly FestiGuest[]): GuestSummaryCounts {
  let confirmed = 0;
  let confirmedAdults = 0;
  let confirmedKids = 0;
  let confirmedUnknown = 0;
  let pending = 0;
  let declined = 0;

  for (const guest of guests) {
    if (guest.status === 'confirmed') {
      confirmed += 1;
      if (guest.ageGroup === 'adult') confirmedAdults += 1;
      else if (guest.ageGroup === 'kid') confirmedKids += 1;
      else confirmedUnknown += 1;
    } else if (guest.status === 'declined') {
      declined += 1;
    } else {
      pending += 1;
    }
  }

  return {
    total: guests.length,
    confirmed,
    confirmedAdults,
    confirmedKids,
    confirmedUnknown,
    pending,
    declined,
  };
}

export function getLocalCalendarDate(timezone: string, now: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  } catch {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  }
}

export function isDeadlineExpired(
  rsvpDeadline: string | null,
  timezone = 'America/Sao_Paulo',
  now: Date = new Date(),
): boolean {
  if (!rsvpDeadline) return false;
  const localToday = getLocalCalendarDate(timezone, now);
  return localToday > rsvpDeadline;
}

export function evaluateRsvpSync(
  guests: readonly FestiGuest[],
  currentPlanAdults: number,
  currentPlanKids: number,
): RsvpSyncEvaluation {
  const summary = summarizeGuests(guests);

  if (summary.confirmed === 0) {
    return {
      status: 'no_confirmed',
      summary,
      proposedAdults: currentPlanAdults,
      proposedKids: currentPlanKids,
      deltaAdults: 0,
      deltaKids: 0,
    };
  }

  if (summary.confirmedUnknown > 0) {
    return {
      status: 'blocked_unknown',
      summary,
      proposedAdults: summary.confirmedAdults,
      proposedKids: summary.confirmedKids,
      deltaAdults: summary.confirmedAdults - currentPlanAdults,
      deltaKids: summary.confirmedKids - currentPlanKids,
    };
  }

  const deltaAdults = summary.confirmedAdults - currentPlanAdults;
  const deltaKids = summary.confirmedKids - currentPlanKids;

  if (deltaAdults === 0 && deltaKids === 0) {
    return {
      status: 'in_sync',
      summary,
      proposedAdults: summary.confirmedAdults,
      proposedKids: summary.confirmedKids,
      deltaAdults: 0,
      deltaKids: 0,
    };
  }

  return {
    status: 'needs_revision',
    summary,
    proposedAdults: summary.confirmedAdults,
    proposedKids: summary.confirmedKids,
    deltaAdults,
    deltaKids,
  };
}
