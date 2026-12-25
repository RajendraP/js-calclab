export class CalculationError extends Error {}

/** @param {unknown} input */
export function calculate(input) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    throw new CalculationError('Request body must be an object');
  }

  const operation = 'operation' in input ? input.operation : undefined;
  const left = 'left' in input ? input.left : undefined;
  const right = 'right' in input ? input.right : undefined;

  if (
    typeof operation !== 'string' ||
    !['add', 'subtract', 'multiply', 'divide'].includes(operation)
  ) {
    throw new CalculationError('Invalid operation');
  }

  if (
    typeof left !== 'number' ||
    !Number.isFinite(left) ||
    typeof right !== 'number' ||
    !Number.isFinite(right)
  ) {
    throw new CalculationError('Both operands must be finite numbers');
  }

  if (operation === 'divide' && right === 0) {
    throw new CalculationError('Cannot divide by zero');
  }

  let result;
  switch (operation) {
    case 'add':
      result = left + right;
      break;
    case 'subtract':
      result = left - right;
      break;
    case 'multiply':
      result = left * right;
      break;
    case 'divide':
      result = left / right;
      break;
    default:
      throw new CalculationError('Invalid operation');
  }

  if (!Number.isFinite(result)) {
    throw new CalculationError('Result must be finite');
  }

  return result;
}
