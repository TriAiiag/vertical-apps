import { Preferences } from '@capacitor/preferences';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { SupabaseBackend } from './supabase-backend';

// Hardcoded fallback for critical shell UI while fetching from backend
export const teluguShellStrings = {
    'common.ok': 'సరే',
    'common.cancel': 'రద్దు చేయి',
    'common.loading': 'లోడ్ అవుతోంది...',
    'common.retry': 'మళ్ళీ ప్రయత్నించండి',
    'common.online': 'ఆన్‌లైన్',
    'common.offline': 'ఆఫ్‌లైన్',
    'common.back': 'వెనుకకు',
    'common.soon': 'త్వరలో',
    'common.offline_queue': 'ఆఫ్‌లైన్ వరుస',
    'common.sync_now': 'వెంటనే సింక్ చేయండి',
    'common.dismiss': 'రద్దు చేయి',
    'app.title': 'జయోన్ ఫామ్',
    'home.title': 'జయన్ ఓఎస్',
    'settings.language': 'భాష',
    'auth.login': 'లాగిన్',
    'auth.logout': 'లాగౌట్',
    'nav.home': 'హోమ్',
    'nav.tools': 'పనిముట్లు',
    'nav.profile': 'ప్రొఫైల్',
    'nav.scan': 'స్కాన్',
    'nav.golive': 'లైవ్',
    'hud.target_sector': 'లక్ష్య విభాగం',
    'hud.crop_placeholder': 'పంట పేరు నమోదు చేయండి...',
    'hud.ppe_status': 'రక్షణ స్థితి (PPE)',
    'hud.no_ppe': 'రక్షణ లేదు (No PPE)',
    'hud.basic_gloves': 'చేతి తొడుగులు (Gloves)',
    'hud.mask_gloves': 'మాస్క్ + గ్లవ్స్',
    'hud.full_suit': 'పూర్తి రక్షణ సూట్',
    'hud.mode_diagnostic': 'వ్యాధి నిర్ధారణ',
    'hud.mode_sell': 'మార్కెట్ విక్రయం',
    'harvest.harvest_day': 'కోత దినం',
    'harvest.prep_day': 'తయారీ దినం',
    'payment.setup_title': 'చెల్లింపుల అమరిక',
    'payment.save_and_lock': 'ధృవీకరించిన ఖాతాను భద్రపరచండి',
    'payment.otp_required': 'SMS OTP రక్షణ అవసరం',
    'payment.cooling_off_notice': 'లాక్ చేసిన ఖాతాలను 24 గంటల వ్యవధి లేకుండా మార్చలేరు',
    'result.diagnosis': 'వ్యాధి నిర్ధారణ',
    'result.remedy': 'నివారణ చర్య',
    'result.approved_protocol': 'ఆమోదించబడిన విధానం',
    'result.acoustic_story': 'ధ్వని విశ్వసనీయత నివేదిక',
    'result.market_verification': 'మార్కెట్ ధృవీకరణ',
    'result.verified_for_sale': 'విక్రయానికి ఆమోదించబడింది',
    'result.unverified': 'ధృవీకరించబడలేదు',
    'result.recovery_journey': 'నాణ్యత మెరుగుదల ప్రయాణం',
    'result.feedback_prompt': 'ఈ విశ్లేషణ మీకు ఉపయోగపడిందా?',
    'lang.te': 'తె',
    'lang.hi': 'హి',
    'lang.kn': 'కన',
    'lang.ta': 'తమి',
    'lang.mr': 'మ',
    'lang.gu': 'గు',
    'lang.pa': 'పం',
    'lang.bn': 'బ',
    'greeting.hello': 'నమస్కారం'
};

export const hindiShellStrings = {
    'common.ok': 'ठीक है',
    'common.cancel': 'रद्द करें',
    'common.loading': 'लोड हो रहा है...',
    'common.retry': 'पुनः प्रयास करें',
    'common.online': 'ऑनलाइन',
    'common.offline': 'ऑफ़लाइन',
    'common.back': 'पीछे',
    'common.soon': 'शीघ्र',
    'common.offline_queue': 'ऑफ़लाइन कतार',
    'common.sync_now': 'अभी सिंक करें',
    'common.dismiss': 'खारिज करें',
    'app.title': 'जायोन फार्म',
    'home.title': 'जायोन ओएस',
    'settings.language': 'भाषा',
    'auth.login': 'लॉग इन',
    'auth.logout': 'लॉग आउट',
    'nav.home': 'होम',
    'nav.tools': 'उपकरण',
    'nav.profile': 'प्रोफ़ाइल',
    'nav.scan': 'स्कैन',
    'nav.golive': 'लाइव',
    'hud.target_sector': 'लक्षित क्षेत्र',
    'hud.crop_placeholder': 'फसल का नाम लिखें...',
    'hud.ppe_status': 'सुरक्षा स्थिति (PPE)',
    'hud.no_ppe': 'कोई सुरक्षा नहीं',
    'hud.basic_gloves': 'दस्ताने (Gloves)',
    'hud.mask_gloves': 'मास्क + दस्ताने',
    'hud.full_suit': 'पूर्ण सुरक्षा सूट',
    'hud.mode_diagnostic': 'रोग निदान',
    'hud.mode_sell': 'बाज़ार में बेचें',
    'harvest.harvest_day': 'कटाई का दिन',
    'harvest.prep_day': 'तैयारी का दिन',
    'payment.setup_title': 'भुगतान सेटअप',
    'payment.save_and_lock': 'सत्यापित खाता सुरक्षित करें',
    'payment.otp_required': 'SMS OTP प्रमाणीकरण आवश्यक है',
    'payment.cooling_off_notice': 'लॉक किए गए खाते 24 घंटे के कूलिंग-ऑफ के बिना नहीं बदले जा सकते',
    'result.diagnosis': 'रोग निदान',
    'result.remedy': 'उपचार और उपाय',
    'result.approved_protocol': 'स्वीकृत प्रोटोकॉल',
    'result.acoustic_story': 'ध्वनिक सत्यापन कहानी',
    'result.market_verification': 'बाज़ार सत्यापन',
    'result.verified_for_sale': 'बिक्री के लिए स्वीकृत',
    'result.unverified': 'असत्यापित',
    'result.recovery_journey': 'गुणवत्ता सुधार कदम',
    'result.feedback_prompt': 'क्या यह विश्लेषण मददगार था?',
    'lang.te': 'ते',
    'lang.hi': 'हि',
    'lang.kn': 'कन्नड़',
    'lang.ta': 'तमिल',
    'lang.mr': 'म',
    'lang.gu': 'गु',
    'lang.pa': 'पं',
    'lang.bn': 'ब',
    'greeting.hello': 'नमस्ते'
};

export const englishShellStrings = {
    'common.ok': 'OK',
    'common.cancel': 'Cancel',
    'common.loading': 'Loading...',
    'common.retry': 'Retry',
    'common.online': 'Online',
    'common.offline': 'Offline',
    'common.back': 'Back',
    'common.soon': 'soon',
    'common.offline_queue': 'OFFLINE QUEUE',
    'common.sync_now': 'Sync Now',
    'common.dismiss': 'Dismiss',
    'app.title': 'Jayeon Farm',
    'home.title': 'Jayeon OS',
    'settings.language': 'Language',
    'auth.login': 'Login',
    'auth.logout': 'Logout',
    'nav.home': 'Home',
    'nav.tools': 'Tools',
    'nav.profile': 'Profile',
    'nav.scan': 'Scan',
    'nav.golive': 'Live',
    'hud.target_sector': 'Target Sector',
    'hud.crop_placeholder': 'Type crop name...',
    'hud.ppe_status': 'PPE Status',
    'hud.no_ppe': 'No PPE',
    'hud.basic_gloves': 'Basic Gloves',
    'hud.mask_gloves': 'Mask + Gloves',
    'hud.full_suit': 'Full Safety Suit',
    'hud.mode_diagnostic': 'Diagnostic',
    'hud.mode_sell': 'Sell',
    'harvest.harvest_day': 'Harvest Day',
    'harvest.prep_day': 'Prep Day',
    'payment.setup_title': 'Payment Setup',
    'payment.save_and_lock': 'SAVE & LOCK VERIFIED ACCOUNT',
    'payment.otp_required': 'Requires SMS OTP / Auth Guard',
    'payment.cooling_off_notice': 'Locked accounts cannot be changed without 24-hr cooling-off',
    'result.diagnosis': 'Diagnosis',
    'result.remedy': 'Remedy',
    'result.approved_protocol': 'Approved Protocol',
    'result.acoustic_story': 'Acoustic Trust Story',
    'result.market_verification': 'Market Verification',
    'result.verified_for_sale': 'VERIFIED FOR SALE',
    'result.unverified': 'UNVERIFIED',
    'result.recovery_journey': 'Recovery Journey',
    'result.feedback_prompt': 'Was this analysis helpful?',
    'lang.te': 'Te',
    'lang.hi': 'Hi',
    'lang.kn': 'Kn',
    'lang.ta': 'Ta',
    'lang.mr': 'Mr',
    'lang.gu': 'Gu',
    'lang.pa': 'Pa',
    'lang.bn': 'Bn',
    'greeting.hello': 'Hello'
};

export const nativeLanguageOptions = {
    'te-IN': 'Telugu (తెలుగు)',
    'hi-IN': 'Hindi (हिंदी)',
    'kn-IN': 'Kannada (ಕನ್ನಡ)',
    'ta-IN': 'Tamil (தமிழ்)',
    'en-IN': 'English (US)',
} as const;

type NativeLocale = keyof typeof nativeLanguageOptions;

const DEFAULT_LOCALE: NativeLocale = 'te-IN';
const LANGUAGE_KEY = 'jayeone.native.language';
// Give the local Capacitor bridge a startup window before using bundled Telugu.
const PREFERENCE_READ_TIMEOUT_MS = 2_000;

function isNativeLocale(value: unknown): value is NativeLocale {
    return typeof value === 'string' && Object.hasOwn(nativeLanguageOptions, value);
}

export function nativeLocale(value: unknown): NativeLocale {
    return isNativeLocale(value) ? value : DEFAULT_LOCALE;
}

async function readLanguage(): Promise<NativeLocale> {
    let deadline: ReturnType<typeof setTimeout> | undefined;
    try {
        // Use only the first result. A late read cannot change this session's
        // locale or replace an explicit selection made after the fallback.
        const { value } = await Promise.race([
            Preferences.get({ key: LANGUAGE_KEY }),
            new Promise<{ value: null }>((resolve) => {
                deadline = setTimeout(() => resolve({ value: null }), PREFERENCE_READ_TIMEOUT_MS);
            }),
        ]);
        return nativeLocale(value);
    } catch {
        return DEFAULT_LOCALE;
    } finally {
        if (deadline !== undefined) clearTimeout(deadline);
    }
}

function loadRemoteCopy(locale: NativeLocale) {
    // Only these choices lacked a bundled shell before. Render the existing
    // fallback immediately while their localized text loads in the background.
    if (locale === 'kn-IN' || locale === 'ta-IN') {
        void i18n.reloadResources([locale.split('-')[0]]);
    }
}

void readLanguage().then(async (locale) => {
    await i18n
        .use(new SupabaseBackend())
        .use(initReactI18next)
        .init({
            fallbackLng: 'en-IN',
            lng: locale,
            debug: false,
            ns: ['translation'],
            defaultNS: 'translation',
            interpolation: {
                escapeValue: false, // React already escapes values
            },
            react: { useSuspense: false, bindI18n: 'languageChanged loaded' },
            resources: {
                'en-IN': {
                    translation: englishShellStrings
                },
                en: {
                    translation: englishShellStrings
                },
                te: {
                    translation: teluguShellStrings
                },
                hi: {
                    translation: hindiShellStrings
                }
            }
        });
    loadRemoteCopy(locale);
});

let preferenceWrite = Promise.resolve();

export async function selectNativeLanguage(locale: string) {
    if (!isNativeLocale(locale)) return;

    const change = i18n.changeLanguage(locale);
    // Keep the last selection on disk even when plugin writes overlap.
    const save = preferenceWrite
        .then(() => Preferences.set({ key: LANGUAGE_KEY, value: locale }))
        .catch(() => {
            // The current session can still use the chosen language.
        });
    preferenceWrite = save;

    await change;
    if (i18n.language === locale) loadRemoteCopy(locale);
    await save;
}

export default i18n;
