// backend/db/utils.js
// Helpers shared by query modules. Dates are stored as DD-MM-YYYY text.

/** YYYY-MM-DD (HTML date input) or D.M.YYYY (toLocaleDateString('pl-PL')) -> DD-MM-YYYY; other values unchanged. */
export function formatDateToEuropean(date) {
    if (typeof date !== 'string') return date;
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
    if (iso) return `${iso[3]}-${iso[2]}-${iso[1]}`;
    const dotted = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(date);
    if (dotted) return `${dotted[1].padStart(2, '0')}-${dotted[2].padStart(2, '0')}-${dotted[3]}`;
    return date;
}

/** Today's date as DD-MM-YYYY (server local time). */
export function todayEuropean(now = new Date()) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(now.getDate())}-${pad(now.getMonth() + 1)}-${now.getFullYear()}`;
}

/** SQL expression for sorting a DD-MM-YYYY column chronologically. */
export const sortableDate = (col) => `substr(${col}, 7, 4) || substr(${col}, 4, 2) || substr(${col}, 1, 2)`;

/** SQL expression turning a DD-MM-YYYY column into an ISO date (NULL if it is not a date). */
export const isoDateOf = (col) => `date(substr(${col}, 7, 4) || '-' || substr(${col}, 4, 2) || '-' || substr(${col}, 1, 2))`;

/** SQL: today in the ship's time zone. Plain 'now' is UTC, i.e. still yesterday during the 00:05 job. */
export const TODAY = "date('now', 'localtime')";

// SQLite turns 31 January + 1 month into 3 March; stop at the last day of the target month instead.
const addMonths = (day, n) =>
    `min(date(${day}, '+${n} month'), date(${day}, 'start of month', '+${n + 1} month', '-1 day'))`;

/** SQL expression: expiry status of a DD-MM-YYYY column on the given day. An item is expired on its expiry date. */
export const expiryStatus = (col, day, otherwise = "ELSE 'Ważny'") => `CASE
                WHEN ${isoDateOf(col)} <= date(${day}) THEN 'Przeterminowane'
                WHEN ${isoDateOf(col)} <= ${addMonths(day, 1)} THEN 'Ważność 1 miesiąc'
                WHEN ${isoDateOf(col)} <= ${addMonths(day, 3)} THEN 'Ważność 3 miesiące'
                ${otherwise}
            END`;

/** Run fn inside a transaction on the shared connection. */
export async function inTransaction(db, fn) {
    await db.exec('BEGIN');
    try {
        const result = await fn();
        await db.exec('COMMIT');
        return result;
    } catch (error) {
        await db.exec('ROLLBACK');
        throw error;
    }
}
