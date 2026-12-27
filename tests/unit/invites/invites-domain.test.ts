import { describe, expect, it } from 'vitest';
import {
  evaluateRsvpSync,
  isDeadlineExpired,
  summarizeGuests,
  validatePublicRsvpMembers,
  validateUpsertInviteInput,
  type FestiGuest,
} from '../../../src/domain/invites';

function makeGuest(overrides: Partial<FestiGuest>): FestiGuest {
  return {
    id: overrides.id ?? crypto.randomUUID(),
    eventId: 'evt-1',
    groupId: overrides.groupId ?? null,
    name: overrides.name ?? 'Convidado',
    ageGroup: overrides.ageGroup ?? 'adult',
    status: overrides.status ?? 'confirmed',
    source: overrides.source ?? 'rsvp',
    createdAt: '2026-12-27T12:00:00Z',
    updatedAt: '2026-12-27T12:00:00Z',
  };
}

describe('Domínio de Convites e RSVP (Fatia 3)', () => {
  it('avalia prazo de confirmação de forma inclusiva no fuso do evento', () => {
    // 2026-12-28T02:30:00Z ainda é 2026-12-27 às 23:30 em America/Sao_Paulo (-03:00)
    const lateLocalNight = new Date('2026-12-28T02:30:00Z');
    expect(isDeadlineExpired('2026-12-27', 'America/Sao_Paulo', lateLocalNight)).toBe(false);

    // 2026-12-28T03:01:00Z já é 2026-12-28 às 00:01 em America/Sao_Paulo (-03:00)
    const nextLocalDay = new Date('2026-12-28T03:01:00Z');
    expect(isDeadlineExpired('2026-12-27', 'America/Sao_Paulo', nextLocalDay)).toBe(true);

    // Sem prazo nunca expira
    expect(isDeadlineExpired(null, 'America/Sao_Paulo', nextLocalDay)).toBe(false);
  });

  it('valida tema, prazo <= data do evento e bloqueia reabertura com prazo vencido', () => {
    const ok = validateUpsertInviteInput(
      {
        title: 'Aniversário da Lia',
        message: 'Venha celebrar!',
        location: 'Salão Lilás',
        eventDate: '2027-02-20',
        rsvpDeadline: '2027-02-15',
        theme: 'photo',
        maxGuestsPerGroup: 6,
      },
      { timezone: 'America/Sao_Paulo', now: new Date('2026-12-27T15:00:00Z') },
    );
    expect(ok.ok).toBe(true);

    const badDeadline = validateUpsertInviteInput({
      title: 'Festa',
      eventDate: '2027-02-10',
      rsvpDeadline: '2027-02-15',
      theme: 'party',
      maxGuestsPerGroup: 6,
    });
    expect(badDeadline.ok).toBe(false);

    const reopenExpired = validateUpsertInviteInput(
      {
        title: 'Festa',
        rsvpDeadline: '2026-12-01',
        rsvpClosed: false,
        theme: 'party',
        maxGuestsPerGroup: 6,
      },
      { timezone: 'America/Sao_Paulo', now: new Date('2026-12-27T15:00:00Z') },
    );
    expect(reopenExpired.ok).toBe(false);

    const badTheme = validateUpsertInviteInput({
      title: 'Festa',
      theme: 'unknown',
      maxGuestsPerGroup: 6,
    });
    expect(badTheme.ok).toBe(false);
  });

  it('impede duplicidade apenas dentro do mesmo grupo e exige adulto/criança no RSVP', () => {
    const dup = validatePublicRsvpMembers(
      [
        { name: 'Ana Silva', ageGroup: 'adult', status: 'confirmed' },
        { name: 'ana silva', ageGroup: 'adult', status: 'confirmed' },
      ],
      6,
    );
    expect(dup.ok).toBe(false);

    const overLimit = validatePublicRsvpMembers(
      [
        { name: 'A', ageGroup: 'adult', status: 'confirmed' },
        { name: 'B', ageGroup: 'adult', status: 'confirmed' },
        { name: 'C', ageGroup: 'kid', status: 'confirmed' },
      ],
      2,
    );
    expect(overLimit.ok).toBe(false);

    const missingAge = validatePublicRsvpMembers(
      [{ name: 'João', ageGroup: 'unknown', status: 'confirmed' }],
      6,
    );
    expect(missingAge.ok).toBe(false);

    const valid = validatePublicRsvpMembers(
      [
        { name: '  Ana Silva  ', ageGroup: 'adult', status: 'confirmed' },
        { name: 'Léo Silva', ageGroup: 'kid', status: 'confirmed' },
      ],
      6,
    );
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.value[0]?.name).toBe('Ana Silva');
    }
  });

  it('resume convidados e bloqueia sincronização automática quando há confirmado sem classificação', () => {
    const guests: FestiGuest[] = [
      makeGuest({ name: 'Ana', ageGroup: 'adult', status: 'confirmed' }),
      makeGuest({ name: 'Bia', ageGroup: 'kid', status: 'confirmed' }),
      makeGuest({ name: 'Carlos', ageGroup: 'adult', status: 'pending' }),
      makeGuest({ name: 'Dani', ageGroup: 'adult', status: 'declined' }),
      makeGuest({ name: 'Edu', ageGroup: 'unknown', status: 'confirmed' }),
    ];

    const summary = summarizeGuests(guests);
    expect(summary).toEqual({
      total: 5,
      confirmed: 3,
      confirmedAdults: 1,
      confirmedKids: 1,
      confirmedUnknown: 1,
      pending: 1,
      declined: 1,
    });

    const blocked = evaluateRsvpSync(guests, 10, 2);
    expect(blocked.status).toBe('blocked_unknown');

    const classified = guests.map((g) =>
      g.name === 'Edu' ? { ...g, ageGroup: 'adult' as const } : g,
    );
    const needsRev = evaluateRsvpSync(classified, 1, 1);
    expect(needsRev.status).toBe('needs_revision');
    expect(needsRev.proposedAdults).toBe(2);
    expect(needsRev.proposedKids).toBe(1);
    expect(needsRev.deltaAdults).toBe(1);
    expect(needsRev.deltaKids).toBe(0);

    const synced = evaluateRsvpSync(classified, 2, 1);
    expect(synced.status).toBe('in_sync');
  });
});
