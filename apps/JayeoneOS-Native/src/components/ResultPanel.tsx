import React from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, AlertCircle, X, ShieldCheck, Zap, Loader2, Info, ThumbsUp, ThumbsDown, Clock } from 'lucide-react';

interface ResultPanelProps {
  isVisible: boolean;
  onClose: () => void;
  type: 'success' | 'error' | 'loading' | 'local' | 'info';
  title: string;
  message: string;
  diagnosis?: string;
  remedy?: string;
  ruleStatus?: string;
  intervention?: string;
  onFeedback?: (helpful: boolean) => void;
  acousticNote?: string;
  trustEnvelope?: {
    safe_for_listing: boolean;
    farmer_friendly_rejection?: string | null;
    confidence: number;
    market_grade?: 'A' | 'B' | 'C' | null;
    recovery_steps?: string | null;
  };
  reviewStatus?: string | null;
}

export const ResultPanel: React.FC<ResultPanelProps> = ({
  isVisible,
  onClose,
  type,
  title,
  message,
  diagnosis,
  remedy,
  ruleStatus,
  intervention,
  onFeedback,
  trustEnvelope,
  acousticNote,
  reviewStatus,
}) => {
  const { t } = useTranslation();

  if (!isVisible) return null;

  const typeConfig = {
    success: {
      icon: <CheckCircle2 className="text-emerald-500" size={32} />,
      bg: 'bg-emerald-500/10',
      border: 'border-emerald-500/20',
      glow: 'shadow-[0_0_30px_rgba(16,185,129,0.2)]',
    },
    error: {
      icon: <AlertCircle className="text-red-500" size={32} />,
      bg: 'bg-red-500/10',
      border: 'border-red-500/20',
      glow: 'shadow-[0_0_30px_rgba(239,68,68,0.2)]',
    },
    loading: {
      icon: <Loader2 className="text-amber-500 animate-spin" size={32} />,
      bg: 'bg-amber-500/10',
      border: 'border-amber-500/20',
      glow: 'shadow-[0_0_30px_rgba(245,158,11,0.2)]',
    },
    local: {
      icon: <Zap className="text-indigo-500" size={32} />,
      bg: 'bg-indigo-500/10',
      border: 'border-indigo-500/20',
      glow: 'shadow-[0_0_30px_rgba(99,102,241,0.2)]',
    },
    info: {
      icon: <Info className="text-blue-500" size={32} />,
      bg: 'bg-blue-500/10',
      border: 'border-blue-500/20',
      glow: 'shadow-[0_0_30px_rgba(59,130,246,0.2)]',
    },
    pending: {
      icon: <Clock className="text-amber-500 animate-pulse" size={32} />,
      bg: 'bg-amber-500/10',
      border: 'border-amber-500/20',
      glow: 'shadow-[0_0_30px_rgba(245,158,11,0.2)]',
    }
  };

  const config = typeConfig[type] || typeConfig.info;

  return (
    <div 
      className="absolute inset-0 z-[200] flex flex-col justify-end p-6 bg-black/40 backdrop-blur-sm animate-in fade-in duration-300"
      aria-live="polite"
      role="region"
      aria-label={title}
    >
      <div 
        className={`w-full max-w-md mx-auto ${config.bg} ${config.border} ${config.glow} border-2 backdrop-blur-xl rounded-[40px] p-8 animate-in slide-in-from-bottom-10 duration-500`}
      >
        <div className="flex justify-between items-start mb-6">
          <div className="flex items-center gap-4">
            <div className={`p-4 rounded-3xl bg-white/5`}>
              {config.icon}
            </div>
            <div>
              <h3 className="text-white text-xl font-black italic tracking-tighter uppercase">{title}</h3>
              {ruleStatus && (
                <div className="flex items-center gap-1.5 mt-1">
                  <ShieldCheck size={12} className="text-emerald-400" />
                  <span className="text-emerald-400 text-[9px] font-black uppercase tracking-widest">{ruleStatus}</span>
                </div>
              )}
              {reviewStatus && (
                <div className="flex items-center gap-1.5 mt-1">
                  <Clock size={12} className="text-amber-400" />
                  <span className="text-amber-400 text-[9px] font-black uppercase tracking-widest">{t('result.review', 'Review')}: {reviewStatus}</span>
                </div>
              )}
            </div>
          </div>
          <button 
            onClick={onClose}
            aria-label={t('common.cancel', 'Close')}
            className="p-2 rounded-full bg-white/5 text-white/30 hover:text-white transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        <div className="space-y-4">
          <p className="text-neutral-300 text-sm font-medium leading-relaxed">
            {message}
          </p>

          {(diagnosis || remedy || intervention) && (
            <div className="bg-black/40 rounded-3xl p-6 border border-white/5 space-y-4">
              {diagnosis && (
                <div>
                  <label className="text-neutral-500 text-[9px] font-black uppercase tracking-widest block mb-1">
                    {t('result.diagnosis', 'Diagnosis')}
                  </label>
                  <p className="text-white font-bold text-base">{diagnosis}</p>
                </div>
              )}
              {remedy && (
                <div>
                  <label className="text-neutral-500 text-[9px] font-black uppercase tracking-widest block mb-1">
                    {t('result.remedy', 'Remedy')}
                  </label>
                  <p className="text-indigo-400 font-bold text-sm italic">{remedy}</p>
                </div>
              )}
               {intervention && (
                <div className="pt-2 border-t border-white/5">
                   <label className="text-emerald-500 text-[9px] font-black uppercase tracking-widest block mb-1">
                     {t('result.approved_protocol', 'Approved Protocol')}
                   </label>
                   <p className="text-white text-xs font-medium">{intervention}</p>
                </div>
              )}
              {acousticNote && (
                <div className="pt-2 border-t border-white/5">
                   <label className="text-amber-400 text-[9px] font-black uppercase tracking-widest block mb-1">
                     {t('result.acoustic_story', 'Acoustic Trust Story')}
                   </label>
                   <p className="text-white text-xs font-bold italic">"{acousticNote}"</p>
                </div>
              )}
              {trustEnvelope && (
                <div className={`pt-2 border-t border-white/5`}>
                   <label className={`${trustEnvelope.safe_for_listing ? 'text-emerald-400' : 'text-amber-400'} text-[9px] font-black uppercase tracking-widest block mb-1`}>
                    {t('result.market_verification', 'Market Verification')}
                   </label>
                   <div className="flex items-center justify-between">
                     <div className="flex items-center gap-2">
                       <span className={`text-xs font-bold ${trustEnvelope.safe_for_listing ? 'text-emerald-400' : 'text-amber-400'}`}>
                         {trustEnvelope.safe_for_listing ? t('result.verified_for_sale', 'VERIFIED FOR SALE') : t('result.unverified', 'UNVERIFIED')}
                       </span>
                       <span className="text-[10px] text-white/30 font-bold">({Math.round(trustEnvelope.confidence)}%)</span>
                     </div>
                     {trustEnvelope.market_grade && (
                       <div className={`px-2 py-0.5 rounded-md text-[10px] font-black border ${
                         trustEnvelope.market_grade === 'A' ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-400' :
                         trustEnvelope.market_grade === 'B' ? 'bg-blue-500/20 border-blue-500/40 text-blue-400' :
                         'bg-neutral-500/20 border-neutral-500/40 text-neutral-400'
                       }`}>
                         {t('result.grade', 'GRADE')} {trustEnvelope.market_grade}
                       </div>
                     )}
                   </div>
                   {!trustEnvelope.safe_for_listing && (
                     <div className="mt-2 space-y-2">
                       {trustEnvelope.farmer_friendly_rejection && (
                         <p className="text-[10px] text-amber-400/80 italic leading-tight">
                           {trustEnvelope.farmer_friendly_rejection}
                         </p>
                       )}
                       <div className="bg-white/5 rounded-xl p-3 border border-white/5">
                         <label className="text-white/40 text-[8px] font-black uppercase tracking-[0.2em] block mb-1">
                           {t('result.recovery_journey', 'Recovery Journey')}
                         </label>
                         <p className="text-white/80 text-[10px] leading-snug">
                           {trustEnvelope.market_grade === 'C' 
                             ? t('result.grade_c_advice', "Action: Your crop is safe but below premium grade. Apply local organic supplements to improve quality for higher tier pricing.")
                             : trustEnvelope.recovery_steps || t('result.recovery_default', "Action: Follow the approved protocol and re-scan in 72 hours to unlock marketplace verification.")
                           }
                         </p>
                       </div>
                     </div>
                   )}
                </div>
              )}
            </div>
          )}
        </div>

        {onFeedback && type === 'success' && (
          <div className="mt-6 pt-6 border-t border-white/5 flex flex-col items-center gap-3">
            <span className="text-[10px] text-neutral-500 font-black uppercase tracking-widest">
              {t('result.feedback_prompt', 'Was this analysis helpful?')}
            </span>
            <div className="flex gap-4">
              <button 
                onClick={() => onFeedback(true)} 
                aria-label={t('common.helpful', 'Helpful')}
                className="p-3 rounded-2xl bg-white/5 hover:bg-emerald-500/20 text-emerald-500 transition-all active:scale-90"
              >
                <ThumbsUp size={20} />
              </button>
              <button 
                onClick={() => onFeedback(false)} 
                aria-label={t('common.not_helpful', 'Not Helpful')}
                className="p-3 rounded-2xl bg-white/5 hover:bg-red-500/20 text-red-500 transition-all active:scale-90"
              >
                <ThumbsDown size={20} />
              </button>
            </div>
          </div>
        )}

        <button
          onClick={onClose}
          className="w-full mt-8 py-4 rounded-2xl bg-white text-black font-black text-xs uppercase tracking-[0.2em] shadow-xl active:scale-95 transition-all"
        >
          {type === 'loading' ? t('common.loading', 'Please Wait...') : t('common.dismiss', 'Dismiss')}
        </button>
      </div>
    </div>
  );
};
