'use client';

import { useState, useEffect, useRef } from "react";
import { Terminal, Shield, Activity, Sparkles, Cpu } from "lucide-react";

export interface AgentLogEntry {
    id: string;
    timestamp: Date;
    agent: 'Agent-Guardian' | 'Agent-Expert' | 'Agent-Engine' | 'System';
    message: string;
    type: 'success' | 'warning' | 'info' | 'critical';
}

const MOCK_LOG_SEQUENCE: Omit<AgentLogEntry, 'id' | 'timestamp'>[] = [
    { agent: 'System', message: 'Initiating 10x10m Mosaic Integrity Scan...', type: 'info' },
    { agent: 'Agent-Guardian', message: 'C2PA Signature parsed for T230-230. Validating HMAC-SHA256.', type: 'info' },
    { agent: 'Agent-Guardian', message: 'Signature Valid: [UID: TUF-889A | GPS: 14.7312, 77.8183]', type: 'success' },
    { agent: 'System', message: 'Forwarding pixel data to Agent-Expert for Biological Review.', type: 'info' },
    { agent: 'Agent-Expert', message: 'Vision Engine Confirms Early Blight reduction (88%). Soil Mulching observed.', type: 'success' },
    { agent: 'Agent-Expert', message: 'Ecological Result: HEALED. Soil Battery +15%.', type: 'success' },
    { agent: 'Agent-Engine', message: 'Triggering Product Lock release. Updating Global Oracle DB.', type: 'info' },
    { agent: 'Agent-Engine', message: 'Price Flip executed: Heritage -> Supreme Pulse (+30%). Firmware synced.', type: 'success' },
];

export function SystemConsciousnessFeed({ externalLogs }: { externalLogs?: AgentLogEntry[] }) {
    const [mockLogs, setMockLogs] = useState<AgentLogEntry[]>([]);
    const scrollRef = useRef<HTMLDivElement>(null);

    // Auto-scroll to bottom when logs update
    const activeLogs = externalLogs || mockLogs;

    useEffect(() => {
        if (scrollRef.current) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
    }, [activeLogs]);

    useEffect(() => {
        if (externalLogs) return; // Disable mock if connected to real/sim Engine

        let currentIndex = 0;
        let isMounted = true;

        const interval = setInterval(() => {
            if (!isMounted) return;

            if (currentIndex < MOCK_LOG_SEQUENCE.length) {
                const newLog: AgentLogEntry = {
                    ...MOCK_LOG_SEQUENCE[currentIndex],
                    id: Math.random().toString(36).substring(7),
                    timestamp: new Date()
                };

                setMockLogs(prev => [...prev, newLog]);
                currentIndex++;
            } else {
                // Restart for demo loop after a delay
                setTimeout(() => {
                    if (isMounted) {
                        setMockLogs([]);
                        currentIndex = 0;
                    }
                }, 10000);
            }
        }, 1500); // 1.5 seconds per thought

        return () => {
            isMounted = false;
            clearInterval(interval);
        };
    }, []);

    const getAgentIcon = (agent: string) => {
        switch (agent) {
            case 'Agent-Guardian': return <Shield size={12} className="text-blue-400" />;
            case 'Agent-Expert': return <Sparkles size={12} className="text-emerald-400" />;
            case 'Agent-Engine': return <Cpu size={12} className="text-indigo-400" />;
            default: return <Activity size={12} className="text-neutral-500" />;
        }
    };

    const getAgentColor = (agent: string) => {
        switch (agent) {
            case 'Agent-Guardian': return 'text-blue-400';
            case 'Agent-Expert': return 'text-emerald-400';
            case 'Agent-Engine': return 'text-indigo-400';
            default: return 'text-neutral-500';
        }
    };

    const getMessageColor = (type: string) => {
        switch (type) {
            case 'success': return 'text-emerald-300';
            case 'warning': return 'text-amber-400';
            case 'critical': return 'text-red-400';
            default: return 'text-white/80';
        }
    }

    return (
        <div className="w-full bg-black border border-white/10 rounded-2xl overflow-hidden flex flex-col font-mono shadow-inner h-64">
            <div className="bg-neutral-900 border-b border-white/10 px-4 py-2 flex items-center justify-between">
                <div className="flex items-center gap-2">
                    <Terminal size={14} className="text-emerald-500" />
                    <span className="text-xs font-bold text-white uppercase tracking-widest">Reasoning Trace</span>
                </div>
                <div className="flex items-center gap-2">
                    <span className="relative flex h-2 w-2">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                        <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                    </span>
                    <span className="text-[9px] text-emerald-500 uppercase tracking-widest font-black">Agent Link Active</span>
                </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 flex flex-col pt-[auto]" ref={scrollRef}>
                <div className="space-y-2 flex flex-col justify-end min-h-full">
                    {activeLogs.map((log) => (
                        <div key={log.id} className="text-[10px] md:text-xs leading-relaxed animate-fade-in flex gap-2">
                            <span className="text-neutral-600 shrink-0">[{log.timestamp.toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })}]</span>
                            <span className={`font-bold flex items-center gap-1 shrink-0 ${getAgentColor(log.agent)}`}>
                                {getAgentIcon(log.agent)}
                                [{log.agent}]
                            </span>
                            <span className={`${getMessageColor(log.type)}`}>
                                {log.message}
                            </span>
                        </div>
                    ))}
                    {activeLogs.length === 0 && (
                        <div className="text-xs text-neutral-600 w-full text-center p-4 italic mt-auto">
                            Waiting for physical intelligence triggers...
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
