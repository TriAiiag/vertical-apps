import { BackendModule, ReadCallback, MultiReadCallback } from 'i18next';
import { supabase } from '@/lib/supabase/client';

export class SupabaseBackend implements BackendModule {
    type: 'backend' = 'backend';

    init(services: any, backendOptions: any, i18nextOptions: any): void {
        // initialization if needed
    }

    read(language: string, namespace: string, callback: ReadCallback): void {
        this.fetchTranslations(language)
            .then((data) => callback(null, data))
            .catch((err) => callback(err, false));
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
            .catch((err) => callback(err, false));
    }

    create?(languages: string[], namespace: string, key: string, fallbackValue: string): void {
        // Not implemented: Native app is read-only
    }

    private async fetchTranslations(lang: string) {
        try {
            const { data, error } = await supabase
                .from('ui_strings')
                .select('key, value')
                .eq('lang', lang);

            if (error) {
                console.error(`[i18n Backend] Error fetching translations for ${lang}:`, error);
                throw error;
            }

            const translations: Record<string, string> = {};
            if (data) {
                for (const row of data) {
                    translations[row.key] = row.value;
                }
            }
            return translations;
        } catch (err) {
            console.error(`[i18n Backend] Failed to load ${lang}`, err);
            return {};
        }
    }
}
