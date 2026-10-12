"use client";

import { useAutoLanguage } from "@/components/shared/smart-farmer-systems";

const DICTIONARY: Record<string, Record<string, string>> = {
    "te-IN": {
        "cart.min_order_voice": "కనీస ఆర్డర్ ₹{{amount}}. (Minimum order is ₹{{amount}}.)",
        "cart.min_order_warning": "🛒 కనీస ఆర్డర్ ₹{{amount}} — ఇంకా ₹{{diff}} జోడించి చెక్ చేయండి.",
    },
    "hi-IN": {
        "cart.min_order_voice": "न्यूनतम ऑर्डर ₹{{amount}} है। (Minimum order is ₹{{amount}}.)",
        "cart.min_order_warning": "🛒 न्यूनतम ऑर्डर ₹{{amount}} — चेकआउट के लिए ₹{{diff}} और जोड़ें।",
    },
    "en-US": {
        "cart.min_order_voice": "Minimum order is ₹{{amount}}.",
        "cart.min_order_warning": "🛒 Minimum order ₹{{amount}} — add ₹{{diff}} more to check out.",
    },
    "en-IN": {
        "cart.min_order_voice": "Minimum order is ₹{{amount}}.",
        "cart.min_order_warning": "🛒 Minimum order ₹{{amount}} — add ₹{{diff}} more to check out.",
    }
};

export function useTranslation() {
    const { langConfig } = useAutoLanguage();
    const code = langConfig?.code || "en-US";

    const t = (key: string, params?: Record<string, string | number>) => {
        let str = DICTIONARY[code]?.[key] || DICTIONARY["en-US"]?.[key] || DICTIONARY["en-IN"]?.[key] || key;
        if (params) {
            Object.keys(params).forEach(k => {
                str = str.replace(new RegExp(`\\{\\{${k}\\}\\}`, 'g'), String(params[k]));
            });
        }
        return str;
    };

    return { t };
}
