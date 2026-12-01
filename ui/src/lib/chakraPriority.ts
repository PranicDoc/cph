/**
 * The rules of the close-case priority order. `order` is the last valid order, highest priority first.
 * `overrides` holds typed numbers that cannot be applied yet (a number used twice or out of range):
 * the rows stay where they are, and nothing is saved from them, until every number is unique.
 */
export interface PriorityState {
  order: string[];
  overrides: Record<string, string>;
}

export const numberOf = (order: string[], overrides: Record<string, string>, name: string) =>
  overrides[name] ?? String(order.indexOf(name) + 1);

/** The chakras that currently show the same number as `name`. */
export const sameNumberAs = (order: string[], overrides: Record<string, string>, name: string) =>
  order.filter((other) => other !== name && numberOf(order, overrides, other) === numberOf(order, overrides, name));

export const inRange = (order: string[], value: string) => Number(value) >= 1 && Number(value) <= order.length;

export function numberErrors(order: string[], overrides: Record<string, string>) {
  const errors: Record<string, string> = {};
  for (const name of order) {
    const value = numberOf(order, overrides, name);
    const others = sameNumberAs(order, overrides, name);
    if (!inRange(order, value)) errors[name] = `Enter a number from 1 to ${order.length}.`;
    else if (others.length) errors[name] = `Number ${value} is also on ${others.join(", ")}.`;
  }
  return errors;
}

/** What the healer typed in one chakra's box. A blank box changes nothing. */
export function setNumber({ order, overrides }: PriorityState, name: string, typed: string): PriorityState {
  if (typed === "") return { order, overrides };
  const value = String(Number(typed));
  const next = { ...overrides };
  if (value === String(order.indexOf(name) + 1)) delete next[name];
  else next[name] = value;
  if (Object.keys(numberErrors(order, next)).length) return { order, overrides: next };
  const at = (chakra: string) => Number(numberOf(order, next, chakra));
  return { order: [...order].sort((a, b) => at(a) - at(b)), overrides: {} };
}

export function moveTo(order: string[], name: string, index: number) {
  const rest = order.filter((other) => other !== name);
  rest.splice(Math.max(0, Math.min(index, rest.length)), 0, name);
  return rest;
}

export const swap = (order: string[], a: string, b: string) =>
  order.map((name) => (name === a ? b : name === b ? a : name));
