// NOTE: Do NOT import idb-keyval at the top level.
// idb-keyval uses IndexedDB which doesn't exist on Node.js / Next.js server.
// Dynamic import ensures it's only loaded in browser contexts.

export interface VaultAdapter {
    get(key: string): Promise<any>;
    set(key: string, value: any): Promise<void>;
}

/**
 * Real IndexedDB adapter for browser contexts (Native/Customer).
 * Uses dynamic import to prevent SSR/Node.js crash.
 */
export function createIdbAdapter(): VaultAdapter {
    return {
        get: async (key) => {
            const idb = await import('idb-keyval');
            return await idb.get(key);
        },
        set: async (key, value) => {
            const idb = await import('idb-keyval');
            await idb.set(key, value);
        },
    };
}

/**
 * No-op adapter for server-side / SSR contexts (Gateway).
 * Prevents crashes on Node.js where IndexedDB doesn't exist.
 */
export function createNullAdapter(): VaultAdapter {
    return {
        get: async () => null,
        set: async () => {},
    };
}
