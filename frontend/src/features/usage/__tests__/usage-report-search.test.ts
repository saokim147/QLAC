import { describe, expect, it } from 'vitest';
import { parseUsageReportSearch, toUsageReportQuery } from '../usage-report-search';

const queryOf = (search: Record<string, unknown>) =>
  toUsageReportQuery(parseUsageReportSearch(search), 2, '2026-12-25');

describe('usage report search', () => {
  it('covers the working unit from the first of the month to today when the URL says nothing', () => {
    expect(queryOf({})).toEqual({ custodianId: 2, from: '2026-12-01', to: '2026-12-25' });
  });

  it('keeps the unit and period of the URL', () => {
    const search = { custodianId: 101, from: '2026-10-01', to: '2026-11-30' };
    expect(queryOf(search)).toEqual(search);
  });

  it('drops values it cannot use and starts in the month of the end date', () => {
    expect(queryOf({ custodianId: 'abc', from: '2026-02-31', to: '2026-02-10' })).toEqual({
      custodianId: 2,
      from: '2026-02-01',
      to: '2026-02-10',
    });
  });
});
