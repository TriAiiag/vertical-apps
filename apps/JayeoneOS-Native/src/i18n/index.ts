import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { SupabaseBackend } from './supabase-backend';

// Hardcoded fallback for critical shell UI while fetching from Supabase
const teluguShellStrings = {
    'common.ok': 'సరే',
    'common.cancel': 'రద్దు చేయి',
    'common.loading': 'లోడ్ అవుతోంది...',
    'common.retry': 'మళ్ళీ ప్రయత్నించండి',
    'common.offline': 'ఆఫ్‌లైన్ మోడ్',
    'home.title': 'జయన్ ఓఎస్',
    'settings.language': 'భాష',
    'auth.login': 'లాగిన్',
    'auth.logout': 'లాగౌట్',
    'nav.home': 'హోమ్',
    'nav.tools': 'పనిముట్లు',
    'nav.profile': 'ప్రొఫైల్'
};

const englishShellStrings = {
    'common.ok': 'OK',
    'common.cancel': 'Cancel',
    'common.loading': 'Loading...',
    'common.retry': 'Retry',
    'common.offline': 'Offline Mode',
    'home.title': 'Jayeon OS',
    'settings.language': 'Language',
    'auth.login': 'Login',
    'auth.logout': 'Logout',
    'nav.home': 'Home',
    'nav.tools': 'Tools',
    'nav.profile': 'Profile'
};

i18n
    .use(new SupabaseBackend())
    .use(initReactI18next)
    .init({
        fallbackLng: 'en-IN',
        lng: 'te', // Default to Telugu as primary farmer UI
        debug: process.env.NODE_ENV === 'development',
        ns: ['translation'],
        defaultNS: 'translation',
        interpolation: {
            escapeValue: false, // React already escapes values
        },
        partialBundledLanguages: true,
        resources: {
            'en-IN': {
                translation: englishShellStrings
            },
            te: {
                translation: teluguShellStrings
            }
        }
    });

export default i18n;
