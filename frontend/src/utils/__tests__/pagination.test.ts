import { describe, expect, it } from 'vitest';
import { buildPageNumbers } from '../pagination';

describe('buildPageNumbers', () => {
  it('lists every page when there are only a few', () => {
    expect(buildPageNumbers(1, 4)).toEqual([1, 2, 3, 4]);
    expect(buildPageNumbers(3, 5)).toEqual([1, 2, 3, 4, 5]);
  });

  it('keeps the first and last page and the pages around the current one', () => {
    expect(buildPageNumbers(10, 20)).toEqual([1, 'ellipsis', 8, 9, 10, 11, 12, 'ellipsis', 20]);
  });

  it('does not show an ellipsis for the second page', () => {
    expect(buildPageNumbers(1, 20)).toEqual([1, 2, 3, 4, 5, 6, 'ellipsis', 20]);
  });

  it('shows the last page once when the window reaches it', () => {
    expect(buildPageNumbers(20, 20)).toEqual([1, 'ellipsis', 16, 17, 18, 19, 20]);
  });

  it('does not show an ellipsis for a single missing page', () => {
    expect(buildPageNumbers(17, 20)).toEqual([1, 'ellipsis', 15, 16, 17, 18, 19, 20]);
  });

  it('shows nothing for an empty list', () => {
    expect(buildPageNumbers(1, 0)).toEqual([]);
  });
});
