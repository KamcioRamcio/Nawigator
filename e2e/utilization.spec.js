import {test, expect} from '@playwright/test';
import {login, api, allMedicines} from './helpers.js';

test('utilization lifecycle: dispose a medicine, review it, remove item and the whole record', async ({page}) => {
    await login(page);

    // "Utylizuj" on the expired Paracetamol -> new utilization
    const row = page.getByRole('row', {name: /Paracetamol/});
    await row.getByRole('button', {name: /⚙/}).click();
    await row.getByRole('button', {name: 'Utylizuj'}).click();
    await page.locator('input[name="utilizationType"]').nth(1).check();
    await page.getByPlaceholder('Wprowadź nazwę utylizacji').fill('Utylizacja E2E');
    await page.getByRole('button', {name: 'Utwórz utylizację'}).click();
    // the form is reset once the new utilization is selected
    await expect(page.locator('select').filter({hasText: 'Utylizacja E2E (Nowa)'})).toBeVisible();
    await page.locator('input[name="ilosc_nominalna"]').fill('2');
    await page.locator('textarea[name="powod_utylizacji"]').fill('Przeterminowany');
    await page.getByRole('button', {name: /🗑️ Utylizuj/}).click();
    await expect(page.getByText('Utylizacja została przeprowadzona pomyślnie!')).toBeVisible();

    const [created] = (await api(page, 'utylizacja')).filter(u => u.nazwa === 'Utylizacja E2E');
    expect(created).toMatchObject({leki_count: 1, status: 'Nowa', kto_utworzyl: 'kamil'});

    // list -> details
    await page.goto('/utylizacja');
    await page.getByRole('button', {name: 'Zobacz szczegóły'}).first().click();
    await expect(page.getByText('Szczegóły utylizacji')).toBeVisible();
    await expect(page.getByRole('cell', {name: 'Paracetamol'})).toBeVisible();

    // remove the item (used a wrong URL before)
    await page.getByRole('row', {name: /Paracetamol/}).getByRole('button', {name: 'Usuń'}).click();
    await page.getByRole('dialog').getByRole('button', {name: 'Potwierdź'}).click();
    await expect(page.getByRole('cell', {name: 'Paracetamol'})).toHaveCount(0);
    expect((await api(page, `utylizacja/${created.id}`)).leki).toHaveLength(0);

    // delete the whole utilization
    await page.getByRole('button', {name: /Opcje/}).click();
    await page.getByRole('button', {name: 'Usuń'}).first().click();
    await page.getByRole('dialog').getByRole('button', {name: 'Potwierdź'}).click();
    await expect.poll(async () => (await api(page, 'utylizacja')).some(u => u.id === created.id)).toBe(false);
});

test('create an empty utilization from the list page', async ({page}) => {
    await login(page);
    await page.goto('/utylizacja');
    await page.getByRole('button', {name: /Nowa utylizacja/}).click();
    await page.getByPlaceholder('Wprowadź nazwę utylizacji').fill('Pusta E2E');
    await page.getByRole('button', {name: 'Utwórz utylizację'}).click();
    await expect(page.getByText('Pusta E2E').first()).toBeVisible();
});

test('more than in stock asks first; finishing shows the stock before and after, reopening gives it back', async ({page}) => {
    await login(page);
    const medicine = async () => allMedicines(await api(page, 'leki-kategorie')).find(m => m.lek_nazwa === 'Paracetamol');
    const {stan_magazynowy_ilosc: before} = await medicine();
    const {id} = await api(page, 'utylizacja', {method: 'POST', data: {nazwa: 'Stan E2E'}});

    const row = page.getByRole('row', {name: /Paracetamol/});
    await row.getByRole('button', {name: /⚙/}).click();
    await row.getByRole('button', {name: 'Utylizuj'}).click();
    await page.locator('select').filter({hasText: 'Stan E2E'}).selectOption(String(id));
    await page.locator('input[name="ilosc_nominalna"]').fill(String(before + 5));
    await page.getByRole('button', {name: /🗑️ Utylizuj/}).click();
    await page.getByRole('button', {name: 'Popraw ilość'}).click();
    expect((await api(page, `utylizacja/${id}`)).leki).toHaveLength(0);
    await page.getByRole('button', {name: /🗑️ Utylizuj/}).click();
    await page.getByRole('button', {name: 'Zapisz mimo to'}).click();
    await expect(page.getByText('Utylizacja została przeprowadzona pomyślnie!')).toBeVisible();

    await page.goto('/utylizacja');
    await page.getByRole('row', {name: /Stan E2E/}).getByRole('button', {name: /szczegóły/}).click();
    await page.getByRole('button', {name: /Opcje/}).click();
    const setStatus = async (status) => {
        await page.getByRole('button', {name: 'Edytuj'}).click();
        await page.locator('select').filter({hasText: 'Anulowana'}).last().selectOption(status);
        await page.getByRole('button', {name: 'Zapisz'}).click();
    };
    await setStatus('Zakończona');
    await expect(page.getByRole('dialog')).toContainText(`Stan przed: ${before}, stan po: 0`);
    await page.getByRole('button', {name: 'Zakończ i odejmij ze stanu'}).click();
    await expect.poll(async () => (await medicine()).stan_magazynowy_ilosc).toBe(0);

    await setStatus('Nowa');
    await expect(page.getByRole('dialog')).toContainText(`Paracetamol: +${before}`);
    await page.getByRole('button', {name: 'Potwierdź'}).click();
    await expect.poll(async () => (await medicine()).stan_magazynowy_ilosc).toBe(before);
});
