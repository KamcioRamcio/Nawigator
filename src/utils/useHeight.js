import {useEffect, useState} from 'react';

/** [ref, height] of an element, kept current; used to place sticky rows right below a page header. */
export function useHeight() {
    const [element, setElement] = useState(null); // state, because some pages show a loading screen first
    const [height, setHeight] = useState(0);

    useEffect(() => {
        if (!element) return;
        const observer = new ResizeObserver(() => setHeight(element.getBoundingClientRect().height));
        observer.observe(element);
        return () => observer.disconnect();
    }, [element]);

    return [setElement, height];
}
