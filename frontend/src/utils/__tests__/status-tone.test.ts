import { describe, expect, it } from 'vitest';
import { getStatusTone } from '@/utils/status-tone';

describe('getStatusTone', () => {
  it.each([
    ['holdings', ['AVAILABLE', 'IN_TRANSIT', 'ISSUED']],
    ['temporary declarations', ['RECORDED', 'CANCELLED']],
    ['allocations', ['PENDING_CONFIRMATION', 'CONFIRMED']],
    ['allocation requests', ['REQUESTED', 'ALLOCATED', 'REJECTED', 'WITHDRAWN']],
    ['recalls', ['REQUESTED', 'RETURNED', 'CONFIRMED', 'CANCELLED', 'REJECTED', 'OVERDUE']],
    ['agency contracts', ['UPCOMING', 'ACTIVE', 'EXPIRED', 'TERMINATED']],
    ['print batches', ['NOT_RECEIVED', 'PARTIALLY_RECEIVED', 'FULLY_RECEIVED']],
    ['templates', ['ACTIVE', 'RETIRED']],
    ['users', ['ENABLED', 'LOCKED', 'ONBOARDED', 'NOT_ONBOARDED', 'EMAIL_VERIFIED', 'EMAIL_UNVERIFIED']],
  ])('gives every status of %s its own colour', (_, statuses) => {
    expect(new Set(statuses.map(getStatusTone)).size).toBe(statuses.length);
  });

  it('shows an unknown server status in grey', () => {
    expect(getStatusTone('toString')).toBe(getStatusTone('CANCELLED'));
  });
});
