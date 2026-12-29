/**
 * The cache key for anything that belongs to one signed-in person.
 *
 * Every such query goes through here, so the person's id is always part of the
 * key and one account's data can never answer another account's request.
 * `QueryProvider` also drops the whole cache when the person changes.
 */
export function accountQueryKey(userId: string | undefined, ...rest: readonly string[]) {
  return ['account', userId ?? null, ...rest] as const;
}
