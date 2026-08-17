import React from 'react';
import { ShieldAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface DiagnosticHUDProps {
    currentCrop: string;
    setCurrentCrop: (crop: string) => void;
    currentLanguage: string;
    setCurrentLanguage: (lang: string) => void;
    selectedPpe: string;
    setSelectedPpe: (ppe: string) => void;
    appMode: 'DIAGNOSTIC' | 'LISTING';
    setAppMode: (mode: 'DIAGNOSTIC' | 'LISTING') => void;
    hasPermission: boolean | null;
    isVaultActive: boolean;
    isOffline: boolean;
}

export const DiagnosticHUD: React.FC<DiagnosticHUDProps> = ({
    currentCrop,
    setCurrentCrop,
    currentLanguage,
    setCurrentLanguage,
    selectedPpe,
    setSelectedPpe,
    appMode,
    setAppMode,
    hasPermission,
    isVaultActive,
    isOffline
}) => {
    const { t, i18n } = useTranslation();

    const handleLanguageChange = (lang: string) => {
        setCurrentLanguage(lang);
        const prefix = lang.split('-')[0];
        i18n.changeLanguage(prefix);
    };

    return (
        <div className="absolute top-0 left-0 w-full p-4 z-20 flex justify-between items-start pointer-events-none">
            <div className="bg-black/80 backdrop-blur-md rounded-lg p-3 border-2 border-green-500/50 flex flex-col gap-1 w-48 shadow-[0_0_15px_rgba(46,204,113,0.3)] pointer-events-auto">
                <p className="text-green-500 text-[10px] uppercase font-bold tracking-widest">{t('hud.target_sector', 'Target Sector')}</p>
                <input
                    type="text"
                    list="cropOptions"
                    className="bg-transparent text-white font-bold text-sm outline-none w-full border-b border-white/20 pb-1 focus:border-green-500 transition-colors"
                    value={currentCrop}
                    onChange={(e) => setCurrentCrop(e.target.value)}
                    placeholder={t('hud.crop_placeholder', 'Type crop name...')}
                />
                <datalist id="cropOptions">
                    <option value="Tomato" />
                    <option value="Chili" />
                    <option value="Brinjal" />
                    <option value="Okra" />
                    {/* ... other options can be moved here too ... */}
                </datalist>
            </div>

            <div className="flex flex-col gap-2 items-end pointer-events-auto">
                <div className="bg-black/80 backdrop-blur-md rounded-lg p-2 border-2 border-green-500/30 flex flex-col gap-1 w-32 items-end">
                    <p className="text-white text-[10px] uppercase font-bold tracking-widest">{t('settings.language', 'Language')}</p>
                    <select
                        className="bg-transparent text-green-400 font-bold text-sm outline-none text-right appearance-none w-full"
                        value={currentLanguage}
                        onChange={(e) => handleLanguageChange(e.target.value)}
                        aria-label="Select Language"
                    >
                        <option value="te-IN">Telugu (తెలుగు)</option>
                        <option value="hi-IN">Hindi (हिंदी)</option>
                        <option value="kn-IN">Kannada (ಕನ್ನಡ)</option>
                        <option value="ta-IN">Tamil (தமிழ்)</option>
                        <option value="en-IN">English (US)</option>
                    </select>
                </div>

                <div className="bg-black/80 backdrop-blur-md rounded-lg p-2 border-2 border-indigo-500/30 flex flex-col gap-1 w-32 items-end">
                    <p className="text-white text-[10px] uppercase font-bold tracking-widest">{t('hud.ppe_status', 'PPE Status')}</p>
                    <select
                        className="bg-transparent text-indigo-400 font-bold text-[10px] outline-none text-right appearance-none w-full"
                        value={selectedPpe}
                        onChange={(e) => setSelectedPpe(e.target.value)}
                        aria-label="Select PPE status"
                    >
                        <option value="none">{t('hud.no_ppe', 'No PPE')}</option>
                        <option value="basic_gloves">{t('hud.basic_gloves', 'Basic Gloves')}</option>
                        <option value="mask_gloves">{t('hud.mask_gloves', 'Mask + Gloves')}</option>
                        <option value="full_suit">{t('hud.full_suit', 'Full Safety Suit')}</option>
                    </select>
                </div>

                <div className={`p-2 rounded-full backdrop-blur-md ${hasPermission ? 'bg-green-500/20' : 'bg-red-500/20'}`}>
                    <ShieldAlert className={hasPermission ? 'text-green-500' : 'text-red-500'} size={20} />
                </div>
                <div className="bg-black/50 text-white/50 text-[10px] px-2 py-1 rounded-sm font-mono">
                    VAULT: {isVaultActive ? 'ACTIVE' : 'EMPTY'}
                </div>

                <div className="bg-emerald-500/10 rounded-lg p-1 border border-emerald-500/30 flex gap-1">
                    <button 
                        onClick={() => setAppMode('DIAGNOSTIC')}
                        className={`px-3 py-1.5 rounded-md text-[9px] font-black uppercase tracking-tighter transition-all ${appMode === 'DIAGNOSTIC' ? 'bg-emerald-500 text-black' : 'text-emerald-500/50'}`}
                    >
                        🔬 {t('hud.mode_diagnostic', 'Diagnostic')}
                    </button>
                    <button 
                        onClick={() => setAppMode('LISTING')}
                        className={`px-3 py-1.5 rounded-md text-[9px] font-black uppercase tracking-tighter transition-all ${appMode === 'LISTING' ? 'bg-amber-500 text-black' : 'text-amber-500/50'}`}
                    >
                        📸 {t('hud.mode_sell', 'Sell')}
                    </button>
                </div>

                {isOffline && (
                    <div className="bg-amber-500/20 text-amber-500 text-[10px] px-2 py-1 rounded-sm font-black uppercase tracking-widest border border-amber-500/30 animate-pulse">
                        {t('common.offline', 'Offline Soul Active')}
                    </div>
                )}
            </div>
        </div>
    );
};
