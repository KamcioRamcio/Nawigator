import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {setup, teardown, addMedicine, addEquipment} from './helpers.js';
import {todayEuropean} from '../db/utils.js';

let api, db;
before(async () => ({api, db} = await setup()));
after(teardown);

const create = async (body = {nazwa: 'Utylizacja'}) => (await api.post('/api/utylizacja').send(body).expect(201)).body.id;

test('create with defaults and validation', async () => {
    const id = await create({nazwa: 'U1', kto_utworzyl: 'kamil'});
    const row = await db.get('SELECT * FROM Utylizacje WHERE id = ?', [id]);
    assert.equal(row.status, 'Nowa');
    assert.equal(row.data_utworzenia, todayEuropean());
    assert.equal(row.kto_utworzyl, 'kamil');
    await api.post('/api/utylizacja').send({}).expect(400);
});

test('items: add medicine + equipment, list counts, details', async () => {
    const id = await create();
    const lek = await addMedicine(api, {lek_nazwa: 'Stary lek'});
    const sprzet = await addEquipment(api, {eq_nazwa: 'Stary sprzęt'});
    await api.post('/api/utylizacja/lek').send({id_utylizacji: id, id_leku: lek, ilosc: 2, powod_utylizacji: 'Przeterminowany', nazwa_leku: 'Stary lek'}).expect(201);
    await api.post('/api/utylizacja/sprzet').send({id_utylizacji: id, id_sprzetu: sprzet, ilosc: 1, powod_utylizacji: 'Uszkodzony', nazwa_sprzetu: 'Stary sprzęt'}).expect(201);
    await api.post('/api/utylizacja/lek').send({id_utylizacji: id, ilosc: 2}).expect(400);

    const list = (await api.get('/api/utylizacja').expect(200)).body;
    const mine = list.find(u => u.id === id);
    assert.equal(mine.leki_count, 1);
    assert.equal(mine.sprzet_count, 1);

    const {body} = await api.get(`/api/utylizacja/${id}`).expect(200);
    assert.equal(body.leki[0].nazwa_leku, 'Stary lek');
    assert.equal(body.sprzet[0].nazwa_sprzetu, 'Stary sprzęt');
});

test('history survives deleting the medicine (name kept)', async () => {
    const id = await create();
    const lek = await addMedicine(api, {lek_nazwa: 'Znikający'});
    await api.post('/api/utylizacja/lek').send({id_utylizacji: id, id_leku: lek, ilosc: 1, powod_utylizacji: 'x', nazwa_leku: 'Znikający'}).expect(201);
    await api.delete(`/api/leki/delete/${lek}`).expect(200);
    const {body} = await api.get(`/api/utylizacja/${id}`).expect(200);
    assert.equal(body.leki[0].nazwa_leku, 'Znikający');
});

test('name is copied from the item when the client does not send it', async () => {
    const id = await create();
    const lek = await addMedicine(api, {lek_nazwa: 'Bez nazwy w żądaniu'});
    await api.post('/api/utylizacja/lek').send({id_utylizacji: id, id_leku: lek, ilosc: 1, powod_utylizacji: 'x', data_waznosci: '2027-05-31'}).expect(201);
    await api.delete(`/api/leki/delete/${lek}`).expect(200);
    const {body} = await api.get(`/api/utylizacja/${id}`).expect(200);
    assert.equal(body.leki[0].nazwa_leku, 'Bez nazwy w żądaniu');
    assert.equal(body.leki[0].data_waznosci, '31-05-2027');
});

test('update status/details (fields not sent are kept) and 404s', async () => {
    const id = await create({nazwa: 'U', uwagi: 'notatka'});
    await api.put(`/api/utylizacja/${id}/status`).send({status: 'Zakończona'}).expect(200);
    await api.put(`/api/utylizacja/${id}/details`).send({nazwa: 'U2'}).expect(200);
    const row = await db.get('SELECT * FROM Utylizacje WHERE id = ?', [id]);
    assert.equal(row.nazwa, 'U2');
    assert.equal(row.status, 'Zakończona');
    assert.equal(row.uwagi, 'notatka');
    await api.put(`/api/utylizacja/${id}/details`).send({}).expect(400);
    await api.put('/api/utylizacja/999999/status').send({status: 'x'}).expect(404);
    await api.get('/api/utylizacja/999999').expect(404);
});

test('edit, remove items and delete whole utilization', async () => {
    const id = await create();
    const {body: l} = await api.post('/api/utylizacja/lek').send({id_utylizacji: id, ilosc: 1, powod_utylizacji: 'x', nazwa_leku: 'L'}).expect(201);
    const {body: s} = await api.post('/api/utylizacja/sprzet').send({id_utylizacji: id, ilosc: 1, powod_utylizacji: 'x', nazwa_sprzetu: 'S'}).expect(201);

    await api.put(`/api/utylizacja/lek/${l.id}`).send({ilosc: 3, powod_utylizacji: 'Zniszczony'}).expect(200);
    await api.put(`/api/utylizacja/sprzet/${s.id}`).send({ilosc: 'abc'}).expect(400);
    await api.put(`/api/utylizacja/sprzet/${s.id}`).send({ilosc: 2}).expect(200);
    const lek = await db.get('SELECT * FROM Utylizacje_Leki WHERE id = ?', [l.id]);
    assert.equal(lek.ilosc, 3);
    assert.equal(lek.powod_utylizacji, 'Zniszczony');

    await api.delete(`/api/utylizacja/lek/${l.id}`).expect(200);
    await api.delete(`/api/utylizacja/lek/${l.id}`).expect(404);

    await api.delete(`/api/utylizacja/${id}`).expect(200);
    assert.equal((await db.get('SELECT COUNT(*) AS c FROM Utylizacje_Sprzet WHERE id_utylizacji = ?', [id])).c, 0);
    await api.delete(`/api/utylizacja/${id}`).expect(404);
});

const stock = async (lek) => (await db.get('SELECT ilosc_wstepna AS n FROM Leki WHERE id = ?', [lek])).n;

test('finishing takes items off the stock only when asked, and another status gives them back', async () => {
    const id = await create();
    const lek = await addMedicine(api, {lek_ilosc: 10});
    await db.run('UPDATE Leki SET rozchod_ilosc = 4 WHERE id = ?', [lek]);
    const sprzet = await addEquipment(api); // 2 in stock
    await api.post('/api/utylizacja/lek').send({id_utylizacji: id, id_leku: lek, ilosc: 2.5, powod_utylizacji: 'x'}).expect(201);
    await api.post('/api/utylizacja/sprzet').send({id_utylizacji: id, id_sprzetu: sprzet, ilosc: 1, powod_utylizacji: 'x'}).expect(201);
    const equipment = async () => (await db.get('SELECT ilosc_aktualna AS n FROM Sprzet WHERE id = ?', [sprzet])).n;

    const {body} = await api.get(`/api/utylizacja/${id}`).expect(200);
    assert.deepEqual([body.leki[0].na_stanie, body.sprzet[0].na_stanie], [6, 2]);

    await api.put(`/api/utylizacja/${id}/status`).send({status: 'Zakończona'}).expect(200);
    assert.deepEqual([await stock(lek), await equipment()], [10, 2]);

    await api.put(`/api/utylizacja/${id}/details`).send({nazwa: 'U', status: 'Zakończona', odejmijStan: true}).expect(200);
    assert.deepEqual([await stock(lek), await equipment()], [7.5, 1]);
    // saving again, or saving only the name, does not take it twice
    await api.put(`/api/utylizacja/${id}/details`).send({nazwa: 'U2', status: 'Zakończona', odejmijStan: true}).expect(200);
    await api.put(`/api/utylizacja/${id}/details`).send({nazwa: 'U3'}).expect(200);
    assert.deepEqual([await stock(lek), await equipment()], [7.5, 1]);

    await api.put(`/api/utylizacja/${id}/status`).send({status: 'Anulowana'}).expect(200);
    assert.deepEqual([await stock(lek), await equipment()], [10, 2]);
});

test('more than in stock: stops at zero, sets the stock status, deleting gives back exactly what was taken', async () => {
    const id = await create();
    const lek = await addMedicine(api, {lek_ilosc: 3});
    for (const ilosc of [2, 5]) {
        await api.post('/api/utylizacja/lek').send({id_utylizacji: id, id_leku: lek, ilosc, powod_utylizacji: 'x'}).expect(201);
    }
    await api.put(`/api/utylizacja/${id}/status`).send({status: 'Zakończona', odejmijStan: true}).expect(200);
    assert.equal(await stock(lek), 0);
    assert.equal((await db.get('SELECT status FROM Leki WHERE id = ?', [lek])).status, 'Do zamówienia');

    await api.delete(`/api/utylizacja/${id}`).expect(200);
    assert.equal(await stock(lek), 3);
    assert.notEqual((await db.get('SELECT status FROM Leki WHERE id = ?', [lek])).status, 'Do zamówienia');
});

test('editing or removing an item of a finished utilization corrects the stock', async () => {
    const id = await create();
    const lek = await addMedicine(api, {lek_ilosc: 10});
    const {body: item} = await api.post('/api/utylizacja/lek').send({id_utylizacji: id, id_leku: lek, ilosc: 2, powod_utylizacji: 'x'}).expect(201);
    await api.put(`/api/utylizacja/${id}/status`).send({status: 'Zakończona', odejmijStan: true}).expect(200);
    await api.put(`/api/utylizacja/lek/${item.id}`).send({ilosc: 5}).expect(200);
    assert.equal(await stock(lek), 5);
    await api.delete(`/api/utylizacja/lek/${item.id}`).expect(200);
    assert.equal(await stock(lek), 10);
});

test('items without a stock row (typed by hand or deleted since) do not break finishing or giving back', async () => {
    const id = await create();
    const lek = await addMedicine(api, {lek_ilosc: 4});
    await api.post('/api/utylizacja/lek').send({id_utylizacji: id, nazwa_leku: 'Ręcznie', ilosc: 1, powod_utylizacji: 'x'}).expect(201);
    await api.post('/api/utylizacja/lek').send({id_utylizacji: id, id_leku: lek, ilosc: 1, powod_utylizacji: 'x'}).expect(201);
    await api.put(`/api/utylizacja/${id}/status`).send({status: 'Zakończona', odejmijStan: true}).expect(200);
    await api.delete(`/api/leki/delete/${lek}`).expect(200);
    await api.put(`/api/utylizacja/${id}/status`).send({status: 'Nowa'}).expect(200);
    const {body} = await api.get(`/api/utylizacja/${id}`).expect(200);
    assert.deepEqual(body.leki.map(l => [l.na_stanie, l.odjeta_ilosc]), [[null, null], [null, null]]);
});
