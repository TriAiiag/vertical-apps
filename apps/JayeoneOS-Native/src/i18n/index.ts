import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { SupabaseBackend } from './supabase-backend';

// Hardcoded fallback for critical shell UI while fetching from backend
export const teluguShellStrings = {
    'common.ok': 'సరే',
    'common.cancel': 'రద్దు చేయి',
    'common.loading': 'లోడ్ అవుతోంది...',
    'common.retry': 'మళ్ళీ ప్రయత్నించండి',
    'common.offline': 'ఆఫ్‌లైన్ మోడ్',
    'common.back': 'వెనుకకు',
    'common.soon': 'త్వరలో',
    'common.offline_queue': 'ఆఫ్‌లైన్ వరుస',
    'common.sync_now': 'వెంటనే సింక్ చేయండి',
    'common.dismiss': 'రద్దు చేయి',
    'home.title': 'జయన్ ఓఎస్',
    'settings.language': 'భాష',
    'auth.login': 'లాగిన్',
    'auth.logout': 'లాగౌట్',
    'nav.home': 'హోమ్',
    'nav.tools': 'పనిముట్లు',
    'nav.profile': 'ప్రొఫైల్',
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
    'result.feedback_prompt': 'ఈ విశ్లేషణ మీకు ఉపయోగపడిందా?'
};

export const hindiShellStrings = {
    'common.ok': 'ठीक है',
    'common.cancel': 'रद्द करें',
    'common.loading': 'लोड हो रहा है...',
    'common.retry': 'पुनः प्रयास करें',
    'common.offline': 'ऑफ़लाइन मोड',
    'common.back': 'पीछे',
    'common.soon': 'शीघ्र',
    'common.offline_queue': 'ऑफ़लाइन कतार',
    'common.sync_now': 'अभी सिंक करें',
    'common.dismiss': 'खारिज करें',
    'home.title': 'जायोन ओएस',
    'settings.language': 'भाषा',
    'auth.login': 'लॉग इन',
    'auth.logout': 'लॉग आउट',
    'nav.home': 'होम',
    'nav.tools': 'उपकरण',
    'nav.profile': 'प्रोफ़ाइल',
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
    'result.feedback_prompt': 'क्या यह विश्लेषण मददगार था?'
};

export const englishShellStrings = {
    'common.ok': 'OK',
    'common.cancel': 'Cancel',
    'common.loading': 'Loading...',
    'common.retry': 'Retry',
    'common.offline': 'Offline Mode',
    'common.back': 'Back',
    'common.soon': 'soon',
    'common.offline_queue': 'OFFLINE QUEUE',
    'common.sync_now': 'Sync Now',
    'common.dismiss': 'Dismiss',
    'home.title': 'Jayeon OS',
    'settings.language': 'Language',
    'auth.login': 'Login',
    'auth.logout': 'Logout',
    'nav.home': 'Home',
    'nav.tools': 'Tools',
    'nav.profile': 'Profile',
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
    'result.feedback_prompt': 'Was this analysis helpful?'
};

i18n
    .use(new SupabaseBackend())
    .use(initReactI18next)
    .init({
        fallbackLng: 'en-IN',
        lng: 'te', // Default to Telugu as primary farmer UI
        debug: false,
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

export default i18n;
