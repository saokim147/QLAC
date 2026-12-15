import { describe, expect, it } from 'vitest';
import {
  NO_TEMPLATE_FILTERS,
  sameTemplateFilters,
  toTemplateQuery,
  type TemplateListFilters,
} from '../template-list-query';

const QUANTITY: TemplateListFilters = { ...NO_TEMPLATE_FILTERS, trackingMode: 'QUANTITY' };

describe('template list query', () => {
  it('leaves "ALL" and blank filters out so the server applies none', () => {
    expect(toTemplateQuery(NO_TEMPLATE_FILTERS, 'id', true, 1, 20)).toEqual({
      page: 1,
      pageSize: 20,
      sort: 'id',
      desc: true,
    });
  });

  it('sends the filters that are set, trimmed', () => {
    const filters: TemplateListFilters = {
      ...QUANTITY,
      search: '  GCN ',
      lineOfBusiness: 'BH XeCG',
      status: 'RETIRED',
    };

    expect(toTemplateQuery(filters, 'code', false, 3, 50)).toEqual({
      page: 3,
      pageSize: 50,
      sort: 'code',
      desc: false,
      search: 'GCN',
      lineOfBusiness: 'BH XeCG',
      trackingMode: 'QUANTITY',
      status: 'RETIRED',
    });
  });

  it('tells filters apart by value, not by object', () => {
    expect(sameTemplateFilters(NO_TEMPLATE_FILTERS, { ...NO_TEMPLATE_FILTERS })).toBe(true);
    expect(sameTemplateFilters(NO_TEMPLATE_FILTERS, QUANTITY)).toBe(false);
  });
});
