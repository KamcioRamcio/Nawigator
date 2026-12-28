import React, {useEffect, useState} from 'react';
import apiUrl from '../constants/api.js';
import toastService from '../utils/toast.js';
import {apiError} from '../utils/apiError.js';

// A medicine is linked between the lists only by its name, so the user decides how far the deletion goes.
const LISTS = {
    leki: {one: 'leki', remove: 'leki/delete', here: 'w spisie leków'},
    min: {one: 'leki-min', remove: 'leki-min', here: 'na liście minimum'},
};

/** target: {id, name} of the row to delete, or null when closed. list: 'leki' | 'min'. */
function DeleteMedicineDialog({target, list, onClose, onDeleted}) {
    const [found, setFound] = useState(null); // {leki, minimum}: how many rows share the name
    const [deleting, setDeleting] = useState(false);
    const paths = LISTS[list];

    useEffect(() => {
        setFound(null);
        if (!target) return;
        let active = true;
        (async () => {
            try {
                const response = await fetch(`${apiUrl}${paths.one}/${target.id}/wystapienia`);
                if (!response.ok) throw new Error(await apiError(response));
                const data = await response.json();
                if (active) setFound(data);
            } catch (error) {
                toastService.error(`Nie udało się sprawdzić, gdzie jest ten lek: ${error.message}`);
                if (active) onClose();
            }
        })();
        return () => { active = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [target]);

    if (!target || !found) return null;

    const remove = async (scope) => {
        setDeleting(true);
        try {
            const response = await fetch(`${apiUrl}${paths.remove}/${target.id}?zakres=${scope}`, {method: 'DELETE'});
            if (!response.ok) throw new Error(await apiError(response));
            toastService.info(scope === 'wszedzie' ? 'Lek został usunięty ze wszystkich list' : 'Pozycja została usunięta');
        } catch (error) {
            toastService.error(`Błąd podczas usuwania leku: ${error.message}`);
        } finally {
            setDeleting(false);
            onClose();
            onDeleted();
        }
    };

    const others = {leki: found.leki - (list === 'leki' ? 1 : 0), minimum: found.minimum - (list === 'min' ? 1 : 0)};
    const elsewhere = others.leki + others.minimum > 0;
    const button = 'text-white px-4 py-2 rounded-sm disabled:opacity-50';

    return (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
            <div role="dialog" aria-modal="true" aria-labelledby="delete-medicine-title"
                 className="bg-white rounded-lg p-6 max-w-lg w-full mx-4 max-h-[90vh] overflow-y-auto">
                <h3 id="delete-medicine-title" className="text-xl font-bold mb-4">Usunąć „{target.name}”?</h3>
                {elsewhere ? (
                    <div className="mb-6 space-y-2">
                        <p>Usuwasz pozycję {paths.here}. Lek o tej samej nazwie jest jeszcze:</p>
                        <ul className="list-disc pl-6">
                            {others.leki > 0 && <li>w spisie leków, razem ze stanem i datą ważności (pozycje: {others.leki})</li>}
                            {others.minimum > 0 && <li>na liście minimum (pozycje: {others.minimum})</li>}
                        </ul>
                        <p>Usunąć tylko tę pozycję czy wszystkie? Tej operacji nie można cofnąć.</p>
                    </div>
                ) : (
                    <p className="mb-6">Tej operacji nie można cofnąć.</p>
                )}
                <div className="flex flex-wrap justify-end gap-3">
                    <button onClick={onClose} disabled={deleting} className={`bg-gray-500 hover:bg-gray-600 ${button}`}>
                        Anuluj
                    </button>
                    <button onClick={() => remove('pozycja')} disabled={deleting} className={`bg-red-500 hover:bg-red-600 ${button}`}>
                        {elsewhere ? 'Tylko tę pozycję' : 'Usuń'}
                    </button>
                    {elsewhere && (
                        <button onClick={() => remove('wszedzie')} disabled={deleting} className={`bg-red-800 hover:bg-red-900 ${button}`}>
                            Usuń wszędzie
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}

export default DeleteMedicineDialog;
