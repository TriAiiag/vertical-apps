/**
 * PHASE 4.10.3: HARDWARE ABSTRACTION LAYER (HAL)
 * The "Voice and Haptic" interface for farmers in the field.
 * 
 * Replaces text-on-screen commands with multi-sensory feedback
 * (vibrations and localized Telugu/Hindi speech).
 */

import { SCOUTING_LOCALES } from "@jayeone/shared-logic";

export class HapticVoiceRelay {
    private isVoiceSupported = false;
    private synth: SpeechSynthesis | null = null;
    private teluguVoice: SpeechSynthesisVoice | null = null;

    constructor() {
        if (typeof window !== 'undefined') {
            this.isVoiceSupported = 'speechSynthesis' in window;
            if (this.isVoiceSupported) {
                this.synth = window.speechSynthesis;
                // Preload voices to find a suitable Telugu/Hindi voice if available
                window.speechSynthesis.onvoiceschanged = () => {
                    const voices = this.synth?.getVoices() || [];
                    this.teluguVoice = voices.find(v => v.lang.includes('te-IN')) ||
                        voices.find(v => v.lang.includes('hi-IN')) ||
                        voices[0];
                };
            }
        }
    }

    /**
     * Triggers a specific vibration pattern.
     * @param pattern Array of milliseconds [vibrate, pause, vibrate...]
     */
    public vibrate(pattern: number[]) {
        if (typeof window !== 'undefined' && 'vibrate' in navigator) {
            navigator.vibrate(pattern);
        }
    }

    /**
     * Speaks the command using the Web Speech API.
     * @param text The string to speak.
     */
    public speak(text: string) {
        console.warn(`[Haptic-Voice] 🗣️ Synthesizing: "${text}"`);
        if (this.synth && this.isVoiceSupported) {
            const utterance = new SpeechSynthesisUtterance(text);
            if (this.teluguVoice) {
                utterance.voice = this.teluguVoice;
            }
            this.synth.speak(utterance);
        }
    }

    // ------------------------------------------------------------------------
    // PREDEFINED AGRITECH COMMANDS
    // ------------------------------------------------------------------------

    public triggerMoveCloser() {
        // Double pulse vibration indicates "Action Required"
        this.vibrate([100, 50, 100]);
        const loc = SCOUTING_LOCALES['en-IN'].hardware; // In real app, determine lang dynamically
        this.speak(loc.moveCloser);
    }

    public triggerHoldSteady() {
        // Single long pulse indicating "Locking On"
        this.vibrate([200]);
        const loc = SCOUTING_LOCALES['en-IN'].hardware;
        this.speak(loc.holdSteady);
    }

    public triggerSuccess() {
        // Rapid triple pulse for success
        this.vibrate([50, 50, 50, 50, 50]);
    }
}

export const hardwareRelay = new HapticVoiceRelay();
