'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Terminal, Send, Shield, Mic, Upload, Activity, Info, Menu, X } from 'lucide-react';

export default function AmbassadorPortal() {
    const [messages, setMessages] = useState([
        { role: 'assistant', content: "Welcome to the TriAiiag Intelligence Portal. I am the Ambassador. How can I assist you in navigating the Jayeone OS ecosystem?" }
    ]);
    const [input, setInput] = useState('');
    const [isTyping, setIsTyping] = useState(false);
    const scrollRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (scrollRef.current) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
    }, [messages, isTyping]);

    const handleVoiceDemo = () => {
        setMessages(prev => [...prev, { role: 'user', content: '[🎙️ Voice Identity Triggered]' }]);
        setIsTyping(true);

        setTimeout(() => {
            setMessages(prev => [...prev, {
                role: 'assistant',
                content: "Sovereign Voice Protocol (Phase 6.2) Activated. \n\nI am currently synthesizing the Founder's vocal grain for the 'Global Legend' layer. You can hear the emotive Telugu timbre now being mirrored in real-time."
            }]);
            setIsTyping(false);
        }, 2000);
    };

    const fileInputRef = useRef<HTMLInputElement>(null);

    const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onloadend = async () => {
            const base64 = reader.result as string;
            setMessages(prev => [...prev, { role: 'user', content: '[📷 Image Uploaded for Analysis]' }]);
            setIsTyping(true);

            try {
                const response = await fetch('/api/ambassador/vision', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ image: base64 }),
                });

                const data = await response.json();
                if (data.success) {
                    setMessages(prev => [...prev, {
                        role: 'assistant',
                        content: `**Analysis Result:** ${data.analysis.disease_name} identified with ${Math.round(data.analysis.confidence * 100)}% confidence. \n\n**Restoration Guidance:** ${data.analysis.immediate_rescue}`
                    }]);
                } else {
                    throw new Error(data.error);
                }
            } catch (error) {
                setMessages(prev => [...prev, { role: 'assistant', content: "Vision Logic-Chain failure. Please ensure the plant leaf is clearly visible." }]);
            } finally {
                setIsTyping(false);
            }
        };
        reader.readAsDataURL(file);
    };

    const handleSend = async () => {
        if (!input.trim()) return;

        const userMsg = { role: 'user', content: input };
        setMessages(prev => [...prev, userMsg]);
        setInput('');
        setIsTyping(true);

        try {
            const response = await fetch('/api/ambassador', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ message: input }),
            });

            const data = await response.json();

            setMessages(prev => [...prev, {
                role: 'assistant',
                content: data.response
            }]);
        } catch (error) {
            setMessages(prev => [...prev, {
                role: 'assistant',
                content: "Error in Logic-Chain. Reconnecting to Sovereign Memory..."
            }]);
        } finally {
            setIsTyping(false);
        }
    };

    return (
        <div className="min-h-screen bg-[#0a0a0c] text-slate-200 font-sans selection:bg-emerald-500/30">
            {/* Hidden File Input */}
            <input
                type="file"
                ref={fileInputRef}
                onChange={handleImageUpload}
                className="hidden"
                accept="image/*"
            />

            {/* Dynamic Background */}
            <div className="fixed inset-0 overflow-hidden pointer-events-none opacity-20">
                <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-emerald-500/20 blur-[120px] rounded-full animate-pulse" />
                <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-blue-500/20 blur-[120px] rounded-full animate-pulse" style={{ animationDelay: '2s' }} />
            </div>

            {/* Header */}
            <header className="fixed top-0 left-0 right-0 z-50 border-b border-white/5 bg-black/20 backdrop-blur-xl">
                <div className="max-w-7xl mx-auto px-6 h-20 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-400 to-blue-500 flex items-center justify-center text-black font-bold shadow-lg shadow-emerald-500/20">
                            T
                        </div>
                        <div>
                            <h1 className="font-bold tracking-tight text-lg leading-none">TriAiiag</h1>
                            <p className="text-[10px] uppercase tracking-[0.2em] text-emerald-400 font-semibold mt-1">Sovereign OS Architecture</p>
                        </div>
                    </div>

                    <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-slate-400">
                        <a href="https://linkedin.com" target="_blank" className="hover:text-emerald-400 transition-colors">LinkedIn</a>
                        <a href="#" className="hover:text-emerald-400 transition-colors">Roadmap</a>
                        <button className="px-5 py-2 rounded-full bg-emerald-500 text-black font-bold hover:bg-emerald-400 transition-all shadow-lg shadow-emerald-500/10">
                            Consultation
                        </button>
                    </nav>
                </div>
            </header>

            <main className="pt-24 pb-12 px-6 max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 h-[calc(100vh-6rem)]">

                {/* Sidebar Info */}
                <div className="hidden lg:flex lg:col-span-4 flex-col gap-6">
                    <div className="p-6 rounded-3xl border border-white/5 bg-white/5 backdrop-blur-md">
                        <div className="flex items-center gap-3 mb-6">
                            <Shield className="w-5 h-5 text-emerald-400" />
                            <h2 className="font-bold text-sm tracking-wide uppercase">Core Intelligence</h2>
                        </div>
                        <div className="space-y-4">
                            <div className="group p-4 rounded-2xl bg-white/5 border border-white/5 hover:border-emerald-500/30 transition-all cursor-pointer">
                                <p className="text-xs text-slate-400 mb-1">Architecture</p>
                                <p className="text-sm font-semibold group-hover:text-emerald-400">Agent-Oriented Operations</p>
                            </div>
                            <div className="group p-4 rounded-2xl bg-white/5 border border-white/5 hover:border-blue-500/30 transition-all cursor-pointer">
                                <p className="text-xs text-slate-400 mb-1">Current State</p>
                                <p className="text-sm font-semibold group-hover:text-blue-400">Phase 5.9.14 (Validated)</p>
                            </div>
                        </div>
                    </div>

                    <div className="flex-1 p-6 rounded-3xl border border-white/5 bg-white/5 backdrop-blur-md overflow-hidden relative">
                        <div className="flex items-center gap-3 mb-6">
                            <Activity className="w-5 h-5 text-blue-400" />
                            <h2 className="font-bold text-sm tracking-wide uppercase">Live Demos</h2>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <button
                                onClick={() => fileInputRef.current?.click()}
                                className="flex flex-col items-center justify-center aspect-square rounded-2xl bg-emerald-500/10 border border-emerald-500/20 hover:bg-emerald-500/20 transition-all group"
                            >
                                <Upload className="w-6 h-6 mb-2 text-emerald-400 group-hover:scale-110 transition-transform" />
                                <span className="text-[10px] font-bold uppercase tracking-wider">Vision</span>
                            </button>
                            <button
                                onClick={handleVoiceDemo}
                                className="flex flex-col items-center justify-center aspect-square rounded-2xl bg-blue-500/10 border border-blue-500/20 hover:bg-blue-500/20 transition-all group"
                            >
                                <Mic className="w-6 h-6 mb-2 text-blue-400 group-hover:scale-110 transition-transform" />
                                <span className="text-[10px] font-bold uppercase tracking-wider">Voice Demo</span>
                            </button>
                        </div>

                        <div className="absolute bottom-6 left-6 right-6 p-4 rounded-2xl bg-black/40 border border-white/5">
                            <div className="flex justify-between items-center mb-2">
                                <span className="text-[10px] uppercase font-bold text-slate-500">System Load</span>
                                <span className="text-[10px] font-mono text-emerald-400">12ms</span>
                            </div>
                            <div className="h-1 w-full bg-white/5 rounded-full overflow-hidden">
                                <div className="h-full w-[15%] bg-emerald-500 animate-pulse" />
                            </div>
                        </div>
                    </div>
                </div>

                {/* Chat Interface */}
                <div className="lg:col-span-8 flex flex-col h-full bg-white/5 border border-white/5 rounded-3xl overflow-hidden backdrop-blur-md">
                    <div className="p-5 border-b border-white/5 flex items-center justify-between bg-black/20">
                        <div className="flex items-center gap-3">
                            <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                            <span className="text-sm font-bold tracking-tight">Ambassador Logic-Chain</span>
                        </div>
                        <Info className="w-4 h-4 text-slate-500 cursor-pointer" />
                    </div>

                    <div ref={scrollRef} className="flex-1 overflow-y-auto p-6 space-y-6 scrollbar-hide">
                        {messages.map((msg, i) => (
                            <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                                <div className={`max-w-[85%] p-4 rounded-2xl ${msg.role === 'user'
                                    ? 'bg-emerald-500 text-black font-medium'
                                    : 'bg-white/5 border border-white/10 text-slate-200'
                                    }`}>
                                    <p className="text-sm whitespace-pre-line leading-relaxed">{msg.content}</p>
                                </div>
                            </div>
                        ))}
                        {isTyping && (
                            <div className="flex justify-start">
                                <div className="bg-white/5 border border-white/10 p-4 rounded-2xl flex gap-1">
                                    <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce" />
                                    <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce [animation-delay:0.2s]" />
                                    <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce [animation-delay:0.4s]" />
                                </div>
                            </div>
                        )}
                    </div>

                    <div className="p-6 bg-black/40 border-t border-white/5">
                        <div className="relative group">
                            <input
                                type="text"
                                value={input}
                                onChange={(e) => setInput(e.target.value)}
                                onKeyDown={(e) => e.key === 'Enter' && handleSend()}
                                placeholder="Ask the Ambassador about TriAiiag..."
                                className="w-full bg-white/5 border border-white/10 rounded-2xl py-4 pl-6 pr-14 focus:outline-none focus:border-emerald-500/50 transition-all placeholder:text-slate-600"
                            />
                            <button
                                onClick={handleSend}
                                className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-xl bg-emerald-500 text-black flex items-center justify-center hover:bg-emerald-400 transition-all"
                            >
                                <Send className="w-4 h-4" />
                            </button>
                        </div>
                        <p className="text-center text-[10px] text-slate-600 mt-4 uppercase tracking-[0.3em] font-bold">
                            Powered by TriAiiag AOO Architecture
                        </p>
                    </div>
                </div>
            </main>
        </div>
    );
}
