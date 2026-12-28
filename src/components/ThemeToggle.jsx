import React, {useState} from "react";

// index.html applies the saved choice before the first paint.
const ThemeToggle = ({className = ""}) => {
    const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));
    const label = dark ? "Włącz tryb jasny" : "Włącz tryb ciemny";

    const toggle = () => {
        document.documentElement.classList.toggle("dark", !dark);
        localStorage.setItem("theme", dark ? "light" : "dark");
        setDark(!dark);
    };

    return (
        <button
            type="button"
            onClick={toggle}
            title={label}
            aria-label={label}
            className={`relative z-10 rounded-full p-1.5 text-gray-700 hover:bg-gray-300 transition-colors ${className}`}
        >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round"
                 strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden="true">
                {dark ? (
                    <>
                        <circle cx="12" cy="12" r="4"/>
                        <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>
                    </>
                ) : (
                    <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>
                )}
            </svg>
        </button>
    );
};

export default ThemeToggle;
