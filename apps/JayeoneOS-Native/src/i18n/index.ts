import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { SupabaseBackend } from './supabase-backend';

// Hardcoded fallback for critical shell UI while fetching from Supabase
const teluguShellStrings = {
    'common.ok': 'సరే',
    'common.cancel': 'రద్దు చేయి',
    'common.loading': 'లోడ్ అవుతోంది...',
    'home.title': 'జయన్ ఓఎస్',
    'settings.language': 'భాష'
};

i18n
    .use(new SupabaseBackend())
    .use(initReactI18next)
    .init({
        fallbackLng: 'te',
        lng: 'te', // Default to Telugu as per requirements
        debug: process.env.NODE_ENV === 'development',
        ns: ['translation'],
        defaultNS: 'translation',
        interpolation: {
            escapeValue: false, // React already escapes values
        },
        partialBundledLanguages: true,
        resources: {
            te: {
                translation: teluguShellStrings
            }
        }
    });

export default i18n;
