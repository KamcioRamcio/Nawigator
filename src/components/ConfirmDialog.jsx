import React from 'react';

/** Optional: children (more details), secondary {label, onClick} (a second way to go on), own button labels. */
function ConfirmDialog({ isOpen, message, onConfirm, onCancel, confirmLabel = 'Potwierdź', cancelLabel = 'Anuluj', secondary, children }) {
    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
            <div role="dialog" aria-modal="true" aria-labelledby="confirm-title"
                 className="bg-white text-left text-gray-900 whitespace-normal rounded-lg p-6 max-w-md w-full mx-4 max-h-[90vh] overflow-y-auto">
                <h3 id="confirm-title" className="text-xl font-bold mb-4">Potwierdzenie</h3>
                <p className="mb-6">{message}</p>
                {children}
                <div className="flex flex-wrap justify-end gap-3">
                    <button
                        onClick={onCancel}
                        className="bg-gray-500 hover:bg-gray-600 text-white px-4 py-2 rounded-sm"
                    >
                        {cancelLabel}
                    </button>
                    {secondary && (
                        <button
                            onClick={secondary.onClick}
                            className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-sm"
                        >
                            {secondary.label}
                        </button>
                    )}
                    <button
                        onClick={onConfirm}
                        className="bg-red-500 hover:bg-red-600 text-white px-4 py-2 rounded-sm"
                    >
                        {confirmLabel}
                    </button>
                </div>
            </div>
        </div>
    );
}

export default ConfirmDialog;
