// backend/db/utilizationQueries.js
import {getDb} from './index.js';
import {formatDateToEuropean, todayEuropean, sortableDate, inTransaction} from './utils.js';
import {updateStatusTrigger} from './schema.js';

const LEK = {items: 'Utylizacje_Leki', stock: 'Leki', fk: 'id_leku', qty: 'ilosc_wstepna',
    inStock: 'ROUND(COALESCE(ilosc_wstepna, 0) - COALESCE(rozchod_ilosc, 0), 3)'};
const SPRZET = {items: 'Utylizacje_Sprzet', stock: 'Sprzet', fk: 'id_sprzetu', qty: 'ilosc_aktualna',
    inStock: 'COALESCE(ilosc_aktualna, 0)'};

/** Take the item off the stock, never below zero. What was really taken is stored, so it can be given back exactly. */
async function deductItem(db, t, item) {
    const current = await db.get(`SELECT ${t.inStock} AS inStock FROM ${t.stock} WHERE id = ?`, [item[t.fk]]);
    if (!current) return; // typed in by hand or deleted from the list since
    const taken = Math.min(item.ilosc || 0, Math.max(current.inStock, 0));
    await db.run(`UPDATE ${t.stock} SET ${t.qty} = ROUND(COALESCE(${t.qty}, 0) - ?, 3) WHERE id = ?`, [taken, item[t.fk]]);
    await db.run(`UPDATE ${t.items} SET odjeta_ilosc = ? WHERE id = ?`, [taken, item.id]);
}

/** Undo deductItem. */
async function giveBackItem(db, t, item) {
    await db.run(`UPDATE ${t.stock} SET ${t.qty} = ROUND(COALESCE(${t.qty}, 0) + ?, 3) WHERE id = ?`, [item.odjeta_ilosc, item[t.fk]]);
    await db.run(`UPDATE ${t.items} SET odjeta_ilosc = NULL WHERE id = ?`, [item.id]);
}

async function giveBackAll(db, utilizationId) {
    for (const t of [LEK, SPRZET]) {
        for (const item of await db.all(`SELECT * FROM ${t.items} WHERE id_utylizacji = ? AND odjeta_ilosc IS NOT NULL`, [utilizationId])) {
            await giveBackItem(db, t, item);
        }
    }
}

/** "Zakończona" takes the items off the stock when asked to; any other status gives back what was taken. */
async function applyStatusToStock(db, utilizationId, status, deductStock) {
    if (status !== 'Zakończona') return giveBackAll(db, utilizationId);
    if (!deductStock) return;
    for (const t of [LEK, SPRZET]) {
        for (const item of await db.all(`SELECT * FROM ${t.items} WHERE id_utylizacji = ? AND odjeta_ilosc IS NULL ORDER BY id`, [utilizationId])) {
            await deductItem(db, t, item);
        }
    }
}

/** Run a change of one item; when the item was taken off the stock, the stock follows the change. */
async function changeItem(t, itemId, change) {
    const db = await getDb();
    const item = await db.get(`SELECT * FROM ${t.items} WHERE id = ?`, [itemId]);
    if (!item) return 0;
    if (item.odjeta_ilosc === null) return (await change(db)).changes;

    const changes = await inTransaction(db, async () => {
        await giveBackItem(db, t, item);
        const result = await change(db);
        const changed = await db.get(`SELECT * FROM ${t.items} WHERE id = ?`, [itemId]);
        if (changed) await deductItem(db, t, changed);
        return result.changes;
    });
    await updateStatusTrigger();
    return changes;
}

export async function createUtilization({nazwa, status, data_utworzenia, uwagi, kto_utworzyl}) {
    const db = await getDb();
    const result = await db.run(
        'INSERT INTO Utylizacje (nazwa, status, data_utworzenia, uwagi, kto_utworzyl) VALUES (?, ?, ?, ?, ?)',
        [nazwa, status || 'Nowa', formatDateToEuropean(data_utworzenia) || todayEuropean(), uwagi ?? null, kto_utworzyl ?? null]
    );
    return result.lastID;
}

export async function getAllUtilizations() {
    const db = await getDb();
    return db.all(`
        SELECT u.*,
               (SELECT COUNT(*) FROM Utylizacje_Leki ul WHERE ul.id_utylizacji = u.id)   AS leki_count,
               (SELECT COUNT(*) FROM Utylizacje_Sprzet us WHERE us.id_utylizacji = u.id) AS sprzet_count
        FROM Utylizacje u
        ORDER BY ${sortableDate('u.data_utworzenia')} DESC, u.id DESC
    `);
}

export async function getUtilizationById(id) {
    const db = await getDb();

    const utilization = await db.get('SELECT * FROM Utylizacje WHERE id = ?', [id]);
    if (!utilization) return null;

    // LEFT JOIN: items keep their copied name even if the medicine/equipment was deleted later.
    const leki = await db.all(`
        SELECT ul.*, COALESCE(l.nazwa_leku, ul.nazwa_leku) AS nazwa_leku, COALESCE(l.opakowanie, ul.opakowanie) AS opakowanie,
               l.id_kategorii, l.id_pod_kategorii, l.id_pod_pod_kategorii,
               CASE WHEN l.id IS NOT NULL THEN ${LEK.inStock} END AS na_stanie
        FROM Utylizacje_Leki ul
                 LEFT JOIN Leki l ON ul.id_leku = l.id
        WHERE ul.id_utylizacji = ?
        ORDER BY ul.id
    `, [id]);

    const sprzet = await db.all(`
        SELECT us.*, COALESCE(s.nazwa, us.nazwa_sprzetu) AS nazwa_sprzetu, s.id_kategorii, s.id_pod_kategorii,
               CASE WHEN s.id IS NOT NULL THEN ${SPRZET.inStock} END AS na_stanie
        FROM Utylizacje_Sprzet us
                 LEFT JOIN Sprzet s ON us.id_sprzetu = s.id
        WHERE us.id_utylizacji = ?
        ORDER BY us.id
    `, [id]);

    return {...utilization, leki, sprzet};
}

export async function updateUtilizationStatus(id, status, deductStock = false) {
    const db = await getDb();
    const changes = await inTransaction(db, async () => {
        const result = await db.run('UPDATE Utylizacje SET status = ? WHERE id = ?', [status, id]);
        await applyStatusToStock(db, id, status, deductStock);
        return result.changes;
    });
    await updateStatusTrigger();
    return changes;
}

/** Fields not sent keep their value. */
export async function updateUtilizationDetails(id, {nazwa, status, data_utworzenia, uwagi, odejmijStan}) {
    const db = await getDb();
    const changes = await inTransaction(db, async () => {
        const result = await db.run(
            `UPDATE Utylizacje
             SET nazwa = ?, status = COALESCE(?, status), data_utworzenia = COALESCE(?, data_utworzenia), uwagi = COALESCE(?, uwagi)
             WHERE id = ?`,
            [nazwa, status ?? null, formatDateToEuropean(data_utworzenia) ?? null, uwagi ?? null, id]
        );
        if (status) await applyStatusToStock(db, id, status, odejmijStan === true);
        return result.changes;
    });
    if (status) await updateStatusTrigger();
    return changes;
}

export async function addMedicineToUtilization(data) {
    const db = await getDb();
    const {id_utylizacji, id_leku, ilosc, uwagi, data_waznosci, powod_utylizacji, ilosc_nominalna, opakowanie, nazwa_leku} = data;
    const result = await db.run(
        `INSERT INTO Utylizacje_Leki (id_utylizacji, id_leku, ilosc, uwagi, data_waznosci, powod_utylizacji, ilosc_nominalna, opakowanie, nazwa_leku)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, (SELECT nazwa_leku FROM Leki WHERE id = ?)))`,
        [id_utylizacji, id_leku ?? null, ilosc, uwagi || '', formatDateToEuropean(data_waznosci) ?? null, powod_utylizacji || '',
            ilosc_nominalna ?? null, opakowanie ?? null, nazwa_leku || null, id_leku ?? null]
    );
    return result.lastID;
}

export async function addEquipmentToUtilization(data) {
    const db = await getDb();
    const {id_utylizacji, id_sprzetu, ilosc, uwagi, data_waznosci, powod_utylizacji, nazwa_sprzetu} = data;
    const result = await db.run(
        `INSERT INTO Utylizacje_Sprzet (id_utylizacji, id_sprzetu, ilosc, uwagi, data_waznosci, powod_utylizacji, nazwa_sprzetu)
         VALUES (?, ?, ?, ?, ?, ?, COALESCE(?, (SELECT nazwa FROM Sprzet WHERE id = ?)))`,
        [id_utylizacji, id_sprzetu ?? null, ilosc, uwagi || '', formatDateToEuropean(data_waznosci) ?? null, powod_utylizacji || '',
            nazwa_sprzetu || null, id_sprzetu ?? null]
    );
    return result.lastID;
}

export async function updateMedicineInUtilization(itemId, {ilosc, uwagi, data_waznosci, powod_utylizacji, ilosc_nominalna, opakowanie}) {
    return changeItem(LEK, itemId, db => db.run(
        `UPDATE Utylizacje_Leki
         SET ilosc = ?, uwagi = ?, data_waznosci = COALESCE(?, data_waznosci), powod_utylizacji = COALESCE(?, powod_utylizacji),
             ilosc_nominalna = COALESCE(?, ilosc_nominalna), opakowanie = COALESCE(?, opakowanie)
         WHERE id = ?`,
        [ilosc, uwagi || null, formatDateToEuropean(data_waznosci) ?? null, powod_utylizacji ?? null, ilosc_nominalna ?? null, opakowanie ?? null, itemId]
    ));
}

export async function updateEquipmentInUtilization(itemId, {ilosc, uwagi, data_waznosci, powod_utylizacji}) {
    return changeItem(SPRZET, itemId, db => db.run(
        `UPDATE Utylizacje_Sprzet
         SET ilosc = ?, uwagi = ?, data_waznosci = COALESCE(?, data_waznosci), powod_utylizacji = COALESCE(?, powod_utylizacji)
         WHERE id = ?`,
        [ilosc, uwagi || null, formatDateToEuropean(data_waznosci) ?? null, powod_utylizacji ?? null, itemId]
    ));
}

export async function removeMedicineFromUtilization(itemId) {
    return changeItem(LEK, itemId, db => db.run('DELETE FROM Utylizacje_Leki WHERE id = ?', [itemId]));
}

export async function removeEquipmentFromUtilization(itemId) {
    return changeItem(SPRZET, itemId, db => db.run('DELETE FROM Utylizacje_Sprzet WHERE id = ?', [itemId]));
}

/** Deletes the utilization with its items; what it took off the stock is given back first. */
export async function deleteUtilizationComplete(utilizationId) {
    const db = await getDb();
    const changes = await inTransaction(db, async () => {
        await giveBackAll(db, utilizationId);
        await db.run('DELETE FROM Utylizacje_Leki WHERE id_utylizacji = ?', [utilizationId]);
        await db.run('DELETE FROM Utylizacje_Sprzet WHERE id_utylizacji = ?', [utilizationId]);
        return (await db.run('DELETE FROM Utylizacje WHERE id = ?', [utilizationId])).changes;
    });
    await updateStatusTrigger();
    return changes;
}
