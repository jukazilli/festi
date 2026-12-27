import { describe, expect, it } from 'vitest';
import {
  buildEventTimeline,
  formatEventDatePtBr,
  validateCreateEventInput,
  validatePlanPayload,
  validateUpdateEventInput,
  type FestiEvent,
} from '../../../src/domain/events';
import { createEmptyPlan, createPlanItem } from '../../../src/domain/planning';

describe('Domínio de eventos (Fatia 2)', () => {
  it('valida criação de evento e bloqueia prazo após a data da festa', () => {
    const invalid = validateCreateEventInput({
      title: 'Aniversário',
      eventType: 'Aniversário',
      eventDate: '2027-02-10',
      rsvpDeadline: '2027-02-15',
      location: 'Salão',
      estimatedAdults: 20,
      estimatedKids: 5,
    });
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) expect(invalid.code).toBe('DEADLINE_AFTER_EVENT');

    const valid = validateCreateEventInput({
      title: 'Aniversário da Ana',
      eventType: 'Aniversário',
      eventDate: '2027-02-10',
      rsvpDeadline: '2027-02-05',
      location: 'Salão Azul',
      estimatedAdults: 30,
      estimatedKids: 10,
      idempotencyKey: 'idem-1',
    });
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.value.title).toBe('Aniversário da Ana');
      expect(valid.value.timezone).toBe('America/Sao_Paulo');
    }
  });

  it('exige expectedVersion na atualização de evento', () => {
    expect(validateUpdateEventInput({ title: 'Novo' }).ok).toBe(false);
    const ok = validateUpdateEventInput({ expectedVersion: 2, title: 'Novo título' });
    expect(ok.ok).toBe(true);
  });

  it('valida payload de plano e rejeita pago > total', () => {
    const validPlan = {
      ...createEmptyPlan({ id: 'p1', title: 'Teste', adults: 10 }),
      items: [createPlanItem({ id: 'i1', name: 'Coxinha', category: 'Salgados', unit: 'un' })],
    };
    expect(validatePlanPayload(validPlan).ok).toBe(true);

    const brokenPlan = {
      ...validPlan,
      extras: [{ id: 'e1', name: 'Taxa', totalCents: 1000, paidCents: 2000 }],
    };
    const res = validatePlanPayload(brokenPlan);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.code).toBe('PAID_EXCEEDS_TOTAL');
  });

  it('gera timeline R08 com convite/convidados ativos na Fatia 3', () => {
    const baseEvent: FestiEvent = {
      id: '11111111-1111-4111-8111-111111111111',
      kind: 'party',
      title: 'Festa',
      eventType: 'Aniversário',
      eventDate: '2027-01-10',
      rsvpDeadline: '2027-01-05',
      timezone: 'America/Sao_Paulo',
      location: '',
      estimatedAdults: 20,
      estimatedKids: 5,
      accessControlEnabled: false,
      status: 'active',
      version: 1,
      createdAt: '2026-12-27T12:00:00Z',
      updatedAt: '2026-12-27T12:00:00Z',
      hasPlan: false,
      planVersion: null,
    };

    const steps = buildEventTimeline(baseEvent);
    expect(steps.length).toBe(5);
    expect(steps.find((s) => s.key === 'invite')?.status).toBe('current');
    expect(steps.find((s) => s.key === 'invite')?.actionLabel).toBe('Criar convite');
    expect(steps.find((s) => s.key === 'guests')?.status).toBe('upcoming');
    expect(steps.find((s) => s.key === 'menu')?.status).toBe('current');
    expect(formatEventDatePtBr('2027-01-10')).toBe('10/01/2027');

    const withRsvp = buildEventTimeline(baseEvent, { hasInvite: true, confirmedCount: 12 });
    expect(withRsvp.find((s) => s.key === 'invite')?.status).toBe('done');
    expect(withRsvp.find((s) => s.key === 'guests')?.status).toBe('done');
    expect(withRsvp.find((s) => s.key === 'guests')?.description).toContain('12');
  });
});
