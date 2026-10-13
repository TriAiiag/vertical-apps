import { BackendModule, ReadCallback, MultiReadCallback } from 'i18next';
import { fetchWithRetry } from '../lib/fetchWithRetry';

export class SupabaseBackend implements BackendModule {
    type = 'backend' as const;

    init(_services: any, _backendOptions: any, _i18nextOptions: any): void {
        // initialization if needed
    }

    read(language: string, _namespace: string, callback: ReadCallback): void {
        this.fetchTranslations(language)
            .then((data) => callback(null, data))
            .catch(() => callback(null, {}));
    }

    readMulti?(languages: string[], namespaces: string[], callback: MultiReadCallback): void {
        Promise.all(languages.map((l) => this.fetchTranslations(l)))
            .then((results) => {
                const data: Record<string, Record<string, any>> = {};
                languages.forEach((lang, idx) => {
                    data[lang] = { [namespaces[0]]: results[idx] };
                });
                callback(null, data);
            })
            .catch(() => callback(null, {}));
    }

    create?(_languages: string[], _namespace: string, _key: string, _fallbackValue: string): void {
        // Not implemented: Native app is read-only
    }

    private async fetchTranslations(lang: string): Promise<Record<string, string>> {
        try {
            // r133 (#103): this was VITE_API_URL — a variable nothing defines —
            // so every remote-translation fetch hit the app's own origin
            // (capacitor://localhost) and 404'd. The gateway URL env is
            // VITE_GATEWAY_URL (same as every other hook in this app).
            const apiBase = import.meta.env.VITE_GATEWAY_URL || '';
            const res = await fetchWithRetry(`${apiBase}/api/ui-strings?lang=${encodeURIComponent(lang)}`, {
                headers: { 'Accept': 'application/json' }
            });
            if (!res.ok) {
                return {};
            }
            const data = await res.json();
            if (Array.isArray(data)) {
                const translations: Record<string, string> = {};
                for (const row of data) {
                    if (row && row.key && row.value) {
                        translations[row.key] = row.value;
                    }
                }
                return translations;
            } else if (data && typeof data === 'object') {
                return data.translations || data;
            }
            return {};
        } catch (_err) {
            // Graceful fallback to bundled shell strings
            return {};
        }
    }
}
