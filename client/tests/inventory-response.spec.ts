import { test, expect } from '@playwright/test';

test('inventory paginated JSON renders, retains all pages and shares cached reads', async ({ page }) => {
  const failures: string[] = [];
  page.on('pageerror', error => failures.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem('erp_token', 'inventory-test');
    localStorage.setItem('erp_user', JSON.stringify({ id: 'admin', email: 'admin@erp.com', role: 'Admin' }));
  });
  const product = { id: 'p', productName: 'Wireless Mouse', sku: 'WM-001', category: 'Electronics' };
  const location = { id: 'l', name: 'Ranchi Warehouse' };
  let inventoryRequests = 0;
  let invalid = false;
  await page.route('**/api/**', async route => {
    const url = new URL(route.request().url());
    const current = Number(url.searchParams.get('page') || 1);
    const envelope = (data: unknown[], total = data.length, totalPages = 1) => ({ data, total, page: current, limit: 100, totalPages });
    if (url.pathname === '/api/inventory') {
      inventoryRequests++;
      if (invalid) return route.fulfill({ contentType: 'text/html', body: '<!doctype html><html></html>' });
      const rows = Array.from({ length: current === 1 ? 100 : 1 }, (_, i) => ({
        id: `${current}-${i}`, productId: 'p', locationId: 'l', batch: `WM-BATCH-${current}-${i}`,
        physicalQuantity: 100, reservedQuantity: 20, availableQuantity: 80, product, location,
      }));
      return route.fulfill({ json: envelope(rows, 101, 2) });
    }
    if (url.pathname === '/api/products') return route.fulfill({ json: envelope([product]) });
    if (url.pathname === '/api/locations') return route.fulfill({ json: [location] });
    return route.fulfill({ json: envelope([]) });
  });
  await page.goto('/inventory');
  const row = page.getByRole('row').filter({ hasText: 'WM-BATCH-1-0' });
  await expect(row).toContainText('Wireless Mouse');
  await expect(row).toContainText('WM-001');
  await expect(row).toContainText('Electronics');
  await expect(row).toContainText('Ranchi Warehouse');
  await expect(row.getByRole('cell').nth(4)).toHaveText('100');
  await expect(row.getByRole('cell').nth(5)).toHaveText('20');
  await expect(row.getByRole('cell').nth(6)).toHaveText('80');
  await expect(page.getByText('101 records · Page 1 of 11')).toBeVisible();
  await page.getByLabel('Filter batch').fill('WM-BATCH-2-0');
  await expect(page.getByRole('row').filter({ hasText: 'WM-BATCH-2-0' })).toBeVisible();
  expect(inventoryRequests).toBe(2); // StrictMode shares pending reads.
  const navigation = page.getByRole('navigation', { name: 'Main navigation' });
  await navigation.getByRole('link', { name: 'Work Orders', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Work Orders', exact: true })).toBeVisible();
  await navigation.getByRole('link', { name: 'Inventory', exact: true }).click();
  await expect(row).toBeVisible();
  expect(inventoryRequests).toBe(2); // Resource cache has the same rendered structure.
  await page.getByRole('button', { name: 'Refresh stock' }).click();
  await expect.poll(() => inventoryRequests).toBe(4);
  await expect(row).toBeVisible();
  invalid = true;
  await page.getByRole('button', { name: 'Refresh stock' }).click();
  await expect(page.getByText(/Invalid paginated response from \/inventory/)).toBeVisible();
  expect(failures).toEqual([]);
});
