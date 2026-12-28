import {test, expect} from '@playwright/test';
import {login, api} from './helpers.js';

test('wrong password is rejected, correct one logs in', async ({page}) => {
    await page.goto('/');
    await page.locator('#user-select').selectOption({label: 'kamil'});
    await page.locator('#password').fill('zle');
    await page.getByRole('button', {name: 'Zaloguj się'}).click();
    await expect(page.getByText('Nieprawidłowa nazwa użytkownika lub hasło')).toBeVisible();
    await expect(page).toHaveURL(/\/$/);

    await login(page, 'kamil', 'admin');
    await expect(page.getByRole('heading', {name: 'Główny Spis Leków'})).toBeVisible();
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('user')));
    expect(stored).toMatchObject({username: 'kamil', position: 'admin'});
    expect(stored.password).toBeUndefined();
});

test('user without password logs in without the password field', async ({page}) => {
    await page.goto('/');
    await page.locator('#user-select').selectOption({label: 'view'});
    await expect(page.locator('#password')).toHaveCount(0);
    await page.getByRole('button', {name: 'Zaloguj się'}).click();
    await page.waitForURL('**/Main/Leki');
});

test('admin panel is only for admins', async ({page}) => {
    await login(page, 'view', null);
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/$/);
});

test('pages redirect to the login screen when nobody is logged in', async ({page}) => {
    for (const path of ['/Main/Leki', '/zestawienie-lekow', '/zamowienia']) {
        await page.goto(path);
        await expect(page).toHaveURL(/\/$/);
        await expect(page.getByRole('button', {name: 'Zaloguj się'})).toBeVisible();
    }
});

test('viewer sees no delete buttons on the summary lists', async ({page}) => {
    await login(page, 'view', null);
    for (const path of ['/zestawienie-lekow', '/minimum-lekow', '/zestawienie-sprzetu']) {
        await page.goto(path);
        await expect(page.locator('tbody tr').first()).toBeVisible();
        await expect(page.getByRole('button', {name: /Usuń/})).toHaveCount(0);
    }
});

test('viewer can only look at utilizations', async ({page}) => {
    await login(page);
    const {id} = await api(page, 'utylizacja', {method: 'POST', data: {nazwa: 'Podgląd E2E'}});
    await api(page, 'utylizacja/lek', {method: 'POST', data: {id_utylizacji: id, nazwa_leku: 'Lek E2E', ilosc: 1, powod_utylizacji: 'x'}});
    await login(page, 'view', null);
    await page.goto('/utylizacja');
    await expect(page.getByRole('button', {name: /Nowa utylizacja/})).toHaveCount(0);
    await page.getByRole('row', {name: /Podgląd E2E/}).getByRole('button', {name: /szczegóły/}).click();
    await page.getByRole('button', {name: /Opcje/}).click();
    await expect(page.getByRole('button', {name: 'PDF'})).toBeVisible();
    await expect(page.getByRole('cell', {name: 'Lek E2E'})).toBeVisible();
    await expect(page.getByRole('button', {name: /Edytuj|Usuń/})).toHaveCount(0);
});
