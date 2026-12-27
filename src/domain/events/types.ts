import type { EventType, PartyPlan } from '../planning/types';

export type EventKind = 'party' | 'wedding';

export type EventStatus = 'active' | 'archived';

export type CountSource = 'estimated' | 'confirmed';

export interface AuthUser {
  readonly id: string;
  readonly email: string;
  readonly displayName: string;
  readonly emailVerified: boolean;
}

export interface FestiEvent {
  readonly id: string;
  readonly kind: EventKind;
  readonly title: string;
  readonly eventType: EventType;
  readonly eventDate: string | null;
  readonly rsvpDeadline: string | null;
  readonly timezone: string;
  readonly location: string;
  readonly estimatedAdults: number;
  readonly estimatedKids: number;
  readonly accessControlEnabled: boolean;
  readonly status: EventStatus;
  readonly version: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly hasPlan: boolean;
  readonly planVersion: number | null;
}

export interface EventWithPlan {
  readonly event: FestiEvent;
  readonly plan: PartyPlan | null;
  readonly planVersion: number | null;
  readonly countSource: CountSource | null;
}

export interface CreateEventInput {
  readonly kind?: EventKind;
  readonly title: string;
  readonly eventType: EventType;
  readonly eventDate: string | null;
  readonly rsvpDeadline: string | null;
  readonly timezone?: string;
  readonly location: string;
  readonly estimatedAdults: number;
  readonly estimatedKids: number;
  readonly idempotencyKey?: string | null;
  readonly initialPlan?: PartyPlan | null;
}

export interface UpdateEventInput {
  readonly expectedVersion: number;
  readonly title?: string;
  readonly eventType?: EventType;
  readonly eventDate?: string | null;
  readonly rsvpDeadline?: string | null;
  readonly location?: string;
  readonly estimatedAdults?: number;
  readonly estimatedKids?: number;
  readonly status?: EventStatus;
}

export interface EventTimelineStep {
  readonly key: 'event' | 'invite' | 'guests' | 'menu' | 'shopping';
  readonly title: string;
  readonly description: string;
  readonly status: 'done' | 'current' | 'upcoming' | 'planned_slice';
  readonly actionLabel: string | null;
  readonly actionHref: string | null;
  readonly badge: string | null;
}
