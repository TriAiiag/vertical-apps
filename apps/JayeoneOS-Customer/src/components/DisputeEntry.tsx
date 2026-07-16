import React from 'react';
import { AlertCircle, ChevronRight, MessageSquare } from 'lucide-react';

interface DisputeEntryProps {
    orderId: string;
    onOpenDispute: (orderId: string) => void;
}

export const DisputeEntry: React.FC<DisputeEntryProps> = ({ orderId, onOpenDispute }) => {
    return (
        <button 
            onClick={() => onOpenDispute(orderId)}
            className="w-full mt-4 p-4 bg-red-50 rounded-2xl border border-red-100 flex items-center justify-between group hover:bg-red-100 transition-all"
        >
            <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-white flex items-center justify-center text-red-500 shadow-sm">
                    <AlertCircle size={20} />
                </div>
                <div className="text-left">
                    <p className="text-xs font-bold text-red-900">Issue with this order?</p>
                    <p className="text-[10px] text-red-700/70 font-medium">Open a sovereign dispute claim</p>
                </div>
            </div>
            <div className="flex items-center gap-2 text-red-400 group-hover:text-red-600 transition-colors">
                <MessageSquare size={16} />
                <ChevronRight size={14} />
            </div>
        </button>
    );
};
