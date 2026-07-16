import React from 'react';
import { ShieldAlert } from 'lucide-react';
import { HarvestPayload } from '@jayeone/shared-logic';

interface SecondaryInspectionProps {
    isOpen: boolean;
    onClose: () => void;
    questions: string[];
    answers: Record<string, string>;
    setAnswers: React.Dispatch<React.SetStateAction<Record<string, string>>>;
    onSubmit: (item: HarvestPayload, answers: Record<string, string>) => void;
    pendingItem: HarvestPayload | null;
}

export const SecondaryInspection: React.FC<SecondaryInspectionProps> = ({
    isOpen,
    onClose,
    questions,
    answers,
    setAnswers,
    onSubmit,
    pendingItem
}) => {
    if (!isOpen) return null;

    return (
        <div className="absolute inset-0 bg-black/90 z-[100] flex items-center justify-center p-6">
            <div className="bg-neutral-900 border-2 border-amber-500/50 rounded-[32px] w-full max-w-md p-8 shadow-[0_0_50px_rgba(245,158,11,0.2)]">
                <div className="flex items-center gap-4 mb-6">
                    <div className="w-12 h-12 rounded-2xl bg-amber-500/20 flex items-center justify-center text-amber-500">
                        <ShieldAlert size={24} />
                    </div>
                    <div>
                        <h2 className="text-white text-xl font-black uppercase italic tracking-tighter">Action Required</h2>
                        <p className="text-amber-500 text-[10px] font-bold uppercase tracking-widest">Conflicting Signals Detected</p>
                    </div>
                </div>

                <p className="text-neutral-400 text-sm mb-6 leading-relaxed">
                    The Arbiter detected multiple possibilities. Please answer these safety questions to clarify:
                </p>

                <div className="space-y-6 mb-8">
                    {questions.map((q, idx) => (
                        <div key={idx} className="space-y-3">
                            <p className="text-white text-xs font-bold uppercase tracking-wider">{q}</p>
                            <div className="flex gap-2">
                                <button 
                                    onClick={() => setAnswers(prev => ({ ...prev, [q]: 'YES_CONFIRMED' }))}
                                    className={`flex-1 py-3 rounded-xl text-[10px] font-black uppercase transition-all ${answers[q] === 'YES_CONFIRMED' ? 'bg-amber-500 text-black' : 'bg-white/5 text-white/40 border border-white/10'}`}
                                >
                                    Yes
                                </button>
                                <button 
                                    onClick={() => setAnswers(prev => ({ ...prev, [q]: 'NO_ABSENT' }))}
                                    className={`flex-1 py-3 rounded-xl text-[10px] font-black uppercase transition-all ${answers[q] === 'NO_ABSENT' ? 'bg-amber-500 text-black' : 'bg-white/5 text-white/40 border border-white/10'}`}
                                >
                                    No
                                </button>
                                <button 
                                    onClick={() => setAnswers(prev => ({ ...prev, [q]: 'NOT_SURE' }))}
                                    className={`flex-1 py-3 rounded-xl text-[10px] font-black uppercase transition-all ${answers[q] === 'NOT_SURE' ? 'bg-amber-500 text-black' : 'bg-white/5 text-white/40 border border-white/10'}`}
                                >
                                    Not Sure
                                </button>
                            </div>
                        </div>
                    ))}
                </div>

                <div className="flex gap-4">
                    <button
                        onClick={onClose}
                        className="flex-1 py-4 rounded-2xl bg-white/5 text-white/50 font-bold text-xs uppercase tracking-widest border border-white/10"
                    >
                        Cancel
                    </button>
                    <button
                        disabled={Object.keys(answers).length < questions.length}
                        onClick={() => pendingItem && onSubmit(pendingItem, answers)}
                        className="flex-[2] py-4 rounded-2xl bg-amber-500 text-black font-black text-xs uppercase tracking-widest shadow-lg active:scale-95 transition-all disabled:opacity-50 disabled:grayscale"
                    >
                        Submit Analysis
                    </button>
                </div>
            </div>
        </div>
    );
};
