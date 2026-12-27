import type { Page } from '@playwright/test';
import { expect, test } from '../src/proof.ts';

const BACKPACK = 'Sauce Labs Backpack';
const BIKE_LIGHT = 'Sauce Labs Bike Light';
const FLEECE = 'Sauce Labs Fleece Jacket';

/** Preconditions: plain `expect` here, because these prove the setup and not the case. */
async function openCheckout(page: Page, ...products: string[]) {
  await page
    .context()
    .addCookies([
      { name: 'session-username', value: 'standard_user', url: 'https://www.saucedemo.com' },
    ]);
  await page.goto('/inventory.html');
  for (const name of products)
    await page
      .getByTestId('inventory-item')
      .filter({ has: page.getByText(name, { exact: true }) })
      .getByRole('button', { name: 'Add to cart' })
      .click();
  await page.getByTestId('shopping-cart-link').click();
  await expect(page.getByTestId('inventory-item-name')).toHaveText(products);
  await page.getByTestId('checkout').click();
  await expect(page.getByTestId('title')).toHaveText('Checkout: Your Information');
}

async function submitBuyer(page: Page, lastName = 'Lee') {
  await page.getByTestId('firstName').fill('Ann');
  await page.getByTestId('lastName').fill(lastName);
  await page.getByTestId('postalCode').fill('10110');
  await page.getByTestId('continue').click();
}

test('CHK-01 complete an order with two products', async ({ page, proof }) => {
  await openCheckout(page, BACKPACK, BIKE_LIGHT);

  await proof.step(1, () => submitBuyer(page), {
    '1.1': () => expect(page.getByTestId('inventory-item-name')).toHaveText([BACKPACK, BIKE_LIGHT]),
  });
  await proof.step(2, () => page.getByTestId('finish').click(), {
    '2.1': () =>
      expect(page.getByTestId('complete-header')).toHaveText('Thank you for your order!'),
    '2.2': () => expect(page.getByTestId('shopping-cart-badge')).toBeHidden(),
  });
});

test('CHK-02 leave out one required field at a time', async ({ page, proof }) => {
  await openCheckout(page, BACKPACK);

  await proof.step(1, () => submitBuyer(page, ''), {
    '1.1': () => expect(page.getByTestId('error')).toHaveText('Error: Last Name is required'),
    '1.2': () => expect(page).toHaveURL(/checkout-step-one/),
  });

  const resubmit = async (fill: string, value: string, clear: string) => {
    await page.getByTestId(fill).fill(value);
    await page.getByTestId(clear).clear();
    await page.getByTestId('continue').click();
  };
  await proof.step(2, () => resubmit('lastName', 'Lee', 'firstName'), {
    '2.1': () => expect(page.getByTestId('error')).toHaveText('Error: First Name is required'),
  });
  await proof.step(3, () => resubmit('firstName', 'Ann', 'postalCode'), {
    '3.1': () => expect(page.getByTestId('error')).toHaveText('Error: Postal Code is required'),
  });
});

test('CHK-03 item total of Backpack and Bike Light', async ({ page, proof }) => {
  await openCheckout(page, BACKPACK, BIKE_LIGHT);

  await proof.step(1, () => submitBuyer(page), {
    '1.1': () => expect(page.getByTestId('subtotal-label')).toHaveText('Item total: $39.98'),
  });
});

test('CHK-04 item total of Bike Light and Fleece Jacket', async ({ page, proof }) => {
  await openCheckout(page, BIKE_LIGHT, FLEECE);

  await proof.step(1, () => submitBuyer(page), {
    '1.1': () => expect(page.getByTestId('inventory-item-name')).toHaveText([BIKE_LIGHT, FLEECE]),
    '1.2': () => expect(page.getByTestId('subtotal-label')).toHaveText('Item total: $59.98'),
  });
});

test('CHK-05 tax on the order', async ({ page, proof }) => {
  await openCheckout(page, BACKPACK, BIKE_LIGHT);

  await proof.step(1, () => submitBuyer(page), {
    // Too weak on purpose: it accepts any tax. design/ai-notes.json shows how that is caught.
    '1.1': () => expect(page.getByTestId('tax-label')).toHaveText(/\$\d+\.\d{2}$/),
    '1.2': () => expect(page.getByTestId('total-label')).toHaveText('Total: $43.18'),
  });
});

test('CHK-06 cancel at the overview', async ({ page, proof }) => {
  await openCheckout(page, BACKPACK);
  await submitBuyer(page);
  await expect(page.getByTestId('title')).toHaveText('Checkout: Overview');

  await proof.step(1, () => page.getByTestId('cancel').click(), {
    '1.1': () => expect(page.getByTestId('title')).toHaveText('Products'),
    '1.2': () => expect(page.getByTestId('shopping-cart-badge')).toHaveText('1'),
  });
});
