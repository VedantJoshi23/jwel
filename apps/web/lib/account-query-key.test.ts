import { describe, expect, it } from 'vitest';
import { accountQueryKey } from './account-query-key';

describe('accountQueryKey', () => {
  it('gives two people different keys for the same thing', () => {
    expect(accountQueryKey('a', 'orders')).not.toEqual(accountQueryKey('b', 'orders'));
  });

  it('gives a signed-out visitor a key no account shares', () => {
    expect(accountQueryKey(undefined, 'orders')).toEqual(['account', null, 'orders']);
  });
});
