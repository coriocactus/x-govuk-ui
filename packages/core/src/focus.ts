/**
 * Whether focus can move without taking it from users, for a part that moves focus some time after
 * the press that asked for it, such as once a service has answered. It can when focus is nowhere,
 * as after the element with focus went, or is still within the element given.
 * @internal
 */
export function focusIsFree(page: Document, within?: Element | null) {
  const active = page.activeElement;
  return !active || active === page.body || Boolean(within?.contains(active));
}
