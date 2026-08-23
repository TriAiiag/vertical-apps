import { BackendModule, ReadCallback, MultiReadCallback } from 'i18next';
import { fetchWithRetry } from '../lib/fetchWithRetry';

export class SupabaseBackend implements BackendModule {
    type: 'backend' = 'backend';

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
            const apiBase = import.meta.env.VITE_API_URL || '';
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
