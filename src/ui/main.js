/// <reference types="vite/client" />

const form = document.querySelector('#calculator');
const left = document.querySelector('#left');
const right = document.querySelector('#right');
const operation = document.querySelector('#operation');
const message = document.querySelector('#message');

if (
  !(form instanceof HTMLFormElement) ||
  !(left instanceof HTMLInputElement) ||
  !(right instanceof HTMLInputElement) ||
  !(operation instanceof HTMLSelectElement) ||
  !(message instanceof HTMLElement)
) {
  throw new Error('Calculator UI is incomplete');
}

const apiUrl = `${(import.meta.env.VITE_API_URL || '').replace(/\/+$/, '')}/api/calculate`;
/** @type {AbortController | undefined} */
let pending;

form.addEventListener('input', () => {
  pending?.abort();
  pending = undefined;
  message.textContent = '';
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  pending?.abort();
  pending = undefined;
  message.textContent = '';

  if (
    !Number.isFinite(left.valueAsNumber) ||
    !Number.isFinite(right.valueAsNumber)
  ) {
    message.textContent = 'Enter a finite number in both fields.';
    return;
  }

  const controller = new AbortController();
  pending = controller;
  message.textContent = 'Calculating...';

  try {
    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        operation: operation.value,
        left: left.valueAsNumber,
        right: right.valueAsNumber,
      }),
      signal: controller.signal,
    });
    let body;
    try {
      body = await response.json();
    } catch {
      if (!controller.signal.aborted) {
        message.textContent = 'The API returned an invalid response.';
      }
      return;
    }
    if (controller.signal.aborted) return;
    if (!response.ok) {
      message.textContent =
        body && typeof body.error === 'string'
          ? body.error
          : 'The calculation failed.';
    } else if (
      body &&
      typeof body.result === 'number' &&
      Number.isFinite(body.result)
    ) {
      message.textContent = `Result: ${body.result}`;
    } else {
      message.textContent = 'The API returned an invalid response.';
    }
  } catch {
    if (!controller.signal.aborted) {
      message.textContent =
        'Unable to complete the calculation. Check the API connection.';
    }
  } finally {
    if (pending === controller) pending = undefined;
  }
});
