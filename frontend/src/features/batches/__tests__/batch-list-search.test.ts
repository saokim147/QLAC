import { describe, expect, it } from 'vitest';
import { parseBatchListSearch, toBatchQuery } from '../batch-list-search';

describe('batch list search', () => {
  it('asks for the first page of the default size when the URL says nothing', () => {
    expect(toBatchQuery(parseBatchListSearch({}))).toEqual({ page: 1, pageSize: 20 });
  });

  it('keeps every valid value of the URL', () => {
    const search = {
      page: 3,
      pageSize: 50,
      templateId: 6,
      printerId: 2,
      printedFrom: '2026-12-01',
      printedTo: '2026-12-31',
    };

    expect(toBatchQuery(parseBatchListSearch(search))).toEqual(search);
  });

  it('drops values the list cannot use and keeps the others', () => {
    const search = parseBatchListSearch({
      page: 0,
      pageSize: 7,
      templateId: 'abc',
      printerId: 2,
      printedFrom: '2026-13-45',
      unknown: true,
    });

    expect(toBatchQuery(search)).toEqual({ page: 1, pageSize: 20, printerId: 2 });
  });
});
