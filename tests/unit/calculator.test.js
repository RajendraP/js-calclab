import { describe, expect, it } from 'vitest';
import { calculate, CalculationError } from '../../src/api/calculator.js';

describe('calculate', () => {
  it.each([
    ['add', 2, -5, -3],
    ['subtract', 2, 5, -3],
    ['multiply', -3, 2, -6],
    ['divide', 9, -3, -3],
    ['add', 0.1, 0.2, 0.30000000000000004],
  ])(
    '%s calculates %s and %s without rounding',
    (operation, left, right, expected) => {
      expect(calculate({ operation, left, right })).toBe(expected);
    },
  );

  it.each([
    null,
    [],
    {},
    { operation: 'power', left: 2, right: 3 },
    { operation: 'toString', left: 2, right: 3 },
    { operation: 'add', left: '2', right: 3 },
    { operation: 'add', left: 2, right: Infinity },
    { operation: 'add', left: NaN, right: 3 },
  ])('rejects invalid input %#', (input) => {
    expect(() => calculate(input)).toThrow(CalculationError);
  });

  it.each([0, -0])('rejects division by zero (%s)', (right) => {
    expect(() => calculate({ operation: 'divide', left: 1, right })).toThrow(
      'Cannot divide by zero',
    );
  });

  it('rejects a non-finite result', () => {
    expect(() =>
      calculate({ operation: 'multiply', left: 1e308, right: 2 }),
    ).toThrow('Result must be finite');
  });
});
