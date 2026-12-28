import {test, expect} from '@playwright/test';
import {login} from './helpers.js';

const background = (page) => page.locator('.bg-white').first().evaluate(el => getComputedStyle(el).backgroundColor);

test('dark mode: one click, stays on other pages and after a reload, can be switched back', async ({page}) => {
    await login(page);
    await expect(page.locator('html')).not.toHaveClass(/dark/);
    const light = await background(page);

    await page.getByRole('button', {name: 'Włącz tryb ciemny'}).click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    expect(await background(page)).not.toBe(light);

    for (const path of ['/Main/Sprzet', '/zestawienie-lekow', '/minimum-lekow', '/zestawienie-sprzetu', '/utylizacja', '/zamowienia', '/admin', '/dokumentacja', '/']) {
        await page.goto(path);
        await expect(page.locator('html')).toHaveClass(/dark/);
        await expect(page.getByRole('button', {name: 'Włącz tryb jasny'})).toBeVisible();
    }

    await page.getByRole('button', {name: 'Włącz tryb jasny'}).click();
    await page.reload();
    await expect(page.locator('html')).not.toHaveClass(/dark/);
});
