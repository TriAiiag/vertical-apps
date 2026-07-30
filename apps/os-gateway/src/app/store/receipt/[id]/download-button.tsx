'use client';
import { Download } from 'lucide-react';

export function DownloadButton() {
  return (
    <button 
      onClick={() => window.print()}
      className="p-2 hover:bg-white/5 rounded-full transition-colors"
    >
      <Download size={20} />
    </button>
  );
}
