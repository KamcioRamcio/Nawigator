import React, { useState, useRef, useEffect } from "react";
import ThemeToggle from "../../components/ThemeToggle.jsx";
import apiUrl from "../../constants/api.js";
import logo from "../../assets/logo_black.png";
import toastService from "../../utils/toast.js";

/**
 * Login Component
 * Handles user authentication and provides options for database import.
 * Allows users to select from a list of available users and log in with a password if required.
 */
function Login() {
    // State variables for managing component data and UI interactions
    const [users, setUsers] = useState([]);
    const [selectedUser, setSelectedUser] = useState(null);
    const [password, setPassword] = useState("");
    const [error, setError] = useState(null);
    const [loading, setLoading] = useState(true);
    const fileInputRef = useRef(null); // Ref for the hidden file input

    /**
     * useEffect Hook
     * Fetches the list of users from the backend API when the component mounts.
     * Handles loading and error states during the fetch operation.
     */
    useEffect(() => {
        setLoading(true);
        fetch(apiUrl + "admin/users")
            .then((res) => {
                if (!res.ok) {
                    throw new Error(`Server responded with ${res.status}`);
                }
                return res.json();
            })
            .then((data) => {
                setUsers(Array.isArray(data) ? data : []);
                setLoading(false);
            })
            .catch((err) => {
                console.error("Error fetching users:", err);
                setError("Failed to load users. Please try again later.");
                toastService.error("Failed to load users");
                setLoading(false);
            });
    }, []);

    /**
     * Handles the login process when the form is submitted.
     * The server checks the password; the response (user without password) is stored in local storage.
     * Displays toast notifications for success or invalid credentials.
     * @param {Event} e - The form submission event.
     */
    const handleLogin = async (e) => {
        if (e) e.preventDefault();
        if (!selectedUser) return;

        try {
            const response = await fetch(apiUrl + "login", {
                method: "POST",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({username: selectedUser.username, password}),
            });
            if (!response.ok) {
                toastService.error("Nieprawidłowa nazwa użytkownika lub hasło");
                return;
            }
            const user = await response.json();
            localStorage.setItem("user", JSON.stringify(user));
            localStorage.setItem("username", user.username);
            toastService.success(`Welcome, ${user.username}!`);
            window.location.href = "/Main/Leki";
        } catch (err) {
            console.error("Login error:", err);
            toastService.error("Nie można połączyć się z serwerem");
        }
    };

    /**
     * Triggers the hidden file input element, allowing the user to select a database file for import.
     */
    const handleImportDatabase = () => {
        fileInputRef.current.click();
    };

    /**
     * Handles the selection of a database file for import.
     * Validates the file type, sends the file to the backend for import, and refreshes the page upon success.
     * Displays toast notifications for the import process and any errors encountered.
     * @param {Event} e - The file input change event.
     */
    const handleFileSelected = async (e) => {
        const file = e.target.files[0];
        if (!file) return;

        // Validate file type
        if (!/\.(db|sqlite|sqlite3)$/i.test(file.name)) {
            toastService.error("Wybierz plik bazy danych (.db, .sqlite lub .sqlite3)");
            e.target.value = null; // Clear the file input
            return;
        }

        const formData = new FormData();
        formData.append('database', file);

        try {
            toastService.info("Importing database...");

            const response = await fetch(apiUrl + 'import-database', {
                method: 'POST',
                body: formData
            });

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                throw new Error(errorData.error || errorData.message || `Błąd serwera (${response.status})`);
            }

            toastService.success("Database imported successfully");
            // Refresh the page to load new data after a short delay
            setTimeout(() => window.location.reload(), 1500);
        } catch (error) {
            console.error('Error importing database:', error);
            toastService.error(`Failed to import database: ${error.message}`);
        }

        // Clear the file input regardless of success or failure
        e.target.value = null;
    };

    return (
        <div className="min-h-screen bg-linear-to-b from-blue-100 to-gray-100 flex items-center justify-center py-6 px-4 sm:px-6 lg:px-8">
            <div className="relative max-w-md w-full space-y-6 bg-white p-6 sm:p-8 rounded-xl shadow-xl border border-gray-200">
                <div className="absolute top-3 right-3">
                    <ThemeToggle/>
                </div>
                {/* Logo and Title Section */}
                <div className="flex flex-col items-center text-center">
                    <img src={logo} alt="Logo" className="h-20 sm:h-24 mb-4"/>
                    <h1 className="text-xl sm:text-2xl font-bold text-gray-800">Politechnika Morska w Szczecinie</h1>
                    <h2 className="text-lg sm:text-xl font-semibold text-blue-600 mt-1">MV NAWIGATOR XXI</h2>
                    <div className="w-16 h-1 bg-blue-500 mt-3 mb-3 rounded-full"></div>
                    <p className="text-sm text-gray-600">System inwentaryzacji medycznej</p>
                </div>

                {/* Error Message Display */}
                {error && (
                    <div className="bg-red-50 border-l-4 border-red-500 p-4 rounded-md">
                        <p className="text-red-700 text-sm">{error}</p>
                    </div>
                )}

                {/* Login Form */}
                <form onSubmit={handleLogin} className="space-y-5">
                    <div>
                        <label htmlFor="user-select" className="block text-sm font-medium text-gray-700 mb-1">
                            Wybierz Użytkownika
                        </label>
                        <div className="relative">
                            <select
                                id="user-select"
                                className="w-full px-4 py-2 sm:py-3 border border-gray-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500 focus:border-blue-500 appearance-none bg-white shadow-xs text-base"
                                onChange={(e) => setSelectedUser(e.target.value ? JSON.parse(e.target.value) : null)}
                                defaultValue=""
                                disabled={loading}
                            >
                                <option value="">Wybierz Użytkownika</option>
                                {users.map((user) => (
                                    <option key={user.id} value={JSON.stringify(user)}>
                                        {user.username}
                                    </option>
                                ))}
                            </select>
                        </div>
                        {loading && (
                            <div className="flex items-center mt-2 text-sm text-gray-500">
                                <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-blue-500" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                                </svg>
                                Ładowanie użytkowników...
                            </div>
                        )}
                    </div>

                    {selectedUser && selectedUser.has_password ? (
                        <div className="transition-all duration-200 ease-in-out">
                            <label htmlFor="password" className="block text-sm font-medium text-gray-700 mb-1">
                                Hasło
                            </label>
                            <input
                                id="password"
                                type="password"
                                className="w-full px-4 py-2 sm:py-3 border border-gray-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500 focus:border-blue-500 shadow-xs text-base"
                                placeholder="Wprowadź hasło"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                            />
                        </div>
                    ) : null}

                    <div className="pt-4">
                        <button
                            type="submit"
                            className="w-full py-2 sm:py-3 px-4 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg focus:outline-hidden focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 transition-colors disabled:opacity-50 shadow-md flex items-center justify-center text-base"
                            disabled={!selectedUser || loading}
                        >
                            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 mr-2" viewBox="0 0 20 20" fill="currentColor">
                                <path fillRule="evenodd" d="M5 9V7a5 5 0 0110 0v2a2 2 0 012 2v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5a2 2 0 012-2zm8-2v2H7V7a3 3 0 016 0z" clipRule="evenodd"/>
                            </svg>
                            Zaloguj się
                        </button>
                    </div>
                </form>

                {/* Database Import Button */}
                <div className="flex justify-center mt-6">
                    <button
                        onClick={handleImportDatabase}
                        className="py-2 px-4 bg-slate-900 text-white font-medium rounded-lg focus:outline-hidden focus:ring-2 focus:ring-offset-2 focus:ring-slate-500 transition-colors flex items-center justify-center text-base"
                    >
                        <span>Importuj bazę danych</span>
                        <svg className="w-4 h-4 ml-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0l-4 4m4-4v12"/>
                        </svg>
                    </button>
                    <input
                        type="file"
                        ref={fileInputRef}
                        style={{ display: 'none' }}
                        onChange={handleFileSelected}
                        accept=".db,.sqlite,.sqlite3"
                    />
                </div>
            </div>
        </div>
    );
}

export default Login;