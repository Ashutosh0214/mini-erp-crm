import { test, expect } from '@playwright/test';

test('retrying a failed stock movement reuses its idempotency key', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('erp_token', 'movement-test');
    localStorage.setItem('erp_user', JSON.stringify({ id: 'admin', email: 'admin@erp.com', role: 'Admin' }));
  });
  const product = { id: 'p', productName: 'Wireless Mouse', sku: 'WM-001', category: 'Electronics', unitPrice: 599, currentStock: 10, minimumStock: 0, warehouseLocation: 'Ranchi Warehouse' };
  const keys: string[] = [];
  let failFirst = true;
  await page.route('**/api/**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/products') return route.fulfill({ json: { data: [product], total: 1, page: 1, limit: 100, totalPages: 1 } });
    if (url.pathname === '/api/stock-movements' && route.request().method() === 'POST') {
      keys.push(route.request().headers()['idempotency-key']);
      if (failFirst) {
        failFirst = false;
        return route.fulfill({ status: 503, json: { message: 'Temporary failure' } });
      }
      return route.fulfill({ status: 201, json: { id: 'm1' } });
    }
    if (url.pathname === '/api/stock-movements') return route.fulfill({ json: { data: [], total: 0, page: 1, limit: 10, totalPages: 0 } });
    return route.fulfill({ json: { data: [], total: 0, page: 1, limit: 100, totalPages: 0 } });
  });

  await page.goto('/stock-movements');
  await page.getByRole('button', { name: 'Record movement' }).click();
  await page.getByLabel('Product *').selectOption('p');
  await page.getByLabel('Quantity *').fill('3');
  await page.getByLabel('Reason *').fill('Supplier receipt');

  await page.locator('form').getByRole('button', { name: 'Record movement' }).click();
  await expect(page.getByRole('alert')).toContainText('Temporary failure');
  await page.locator('form').getByRole('button', { name: 'Record movement' }).click();
  await expect(page.getByRole('status')).toContainText('Stock movement recorded successfully');
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBeTruthy();
  expect(keys[1]).toBe(keys[0]);
});
