"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { askJayeone } from "@/lib/ai/knowledge-orchestrator";
import { isVerifiedLanguage } from "@/lib/ai/language-utils";
import {
  CompanionState,
  FarmerContext,
  Message,
  CompanionAction,
  buildSystemPrompt,
} from "../_utils/farm-companion.utils";

import { useDiagnosticAnalysis } from "./useDiagnosticAnalysis";
import { useVoiceRecognition } from "./useVoiceRecognition";

export function useFarmCompanion() {
  const [farmer, setFarmer] = useState<FarmerContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [state, setState] = useState<CompanionState>("idle");
  const [messages, setMessages] = useState<Message[]>([]);
  const [currentSpoken, setCurrentSpoken] = useState("");
  const [language, setLanguage] = useState<"Telugu" | "Hindi" | "Kannada" | "English">("Telugu");
  const [conversationHistory, setConversationHistory] = useState<{ role: string; content: string }[]>([]);
  const [activeAction, setActiveAction] = useState<CompanionAction | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    async function loadFarmer() {
      try {
        const res = await fetch("/api/farmer/context");
        const data = await res.json();
        if (data.success) {
          setFarmer(data.farmer);
          greetFarmer(data.farmer);
        }
      } catch (err) {
        console.error("Failed to load farmer context", err);
      } finally {
        setLoading(false);
      }
    }
    loadFarmer();
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const addMessage = useCallback((role: "farmer" | "companion", text: string, action?: CompanionAction) => {
    setMessages((prev) => [...prev, { role, text, action, timestamp: new Date() }]);
  }, []);

  const speakText = useCallback(
    (text: string) => {
      if (!("speechSynthesis" in window)) {
        setState("idle");
        return;
      }
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang =
        language === "Telugu" ? "te-IN" : language === "Hindi" ? "hi-IN" : language === "Kannada" ? "kn-IN" : "en-IN";
      utter.rate = 0.85;
      utter.pitch = 1.1;
      window.speechSynthesis.speak(utter);
      utter.onend = () => setState("idle");
    },
    [language]
  );

  const greetFarmer = (f: FarmerContext) => {
    const hour = new Date().getHours();
    const greeting = hour < 12 ? "శుభోదయం" : hour < 17 ? "శుభ మధ్యాహ్నం" : "శుభ సాయంత్రం";
    const greetText = `${greeting} ${f.nameTelugu}! మీకు ఈరోజు ${f.weeklyOrders} orders ఉన్నాయి. మీకు ఏమి సహాయం కావాలి?`;

    setState("speaking");
    setCurrentSpoken(greetText);
    speakText(greetText);
    addMessage("companion", greetText);
    setTimeout(() => setState("idle"), 3000);
  };

  const processInput = useCallback(async (input: string) => {
    setState("thinking");

    try {
      const data = await askJayeone(input, "companion", {
        systemPrompt: farmer ? buildSystemPrompt(farmer) : "",
        language: language === "Telugu" ? "te" : language === "Hindi" ? "hi" : language === "Kannada" ? "kn" : "en",
      });

      const rawText = data.text || "";

      let parsed = { spoken: "", action: "none", actionData: {} };
      try {
        const clean = rawText.replace(/```json|```/g, "").trim();
        parsed = JSON.parse(clean);
      } catch {
        parsed.spoken = rawText.substring(0, 300);
      }

      const isVerified = isVerifiedLanguage(data.language || "en");
      const containsSafety =
        parsed.spoken.toLowerCase().includes("warning") ||
        parsed.spoken.toLowerCase().includes("danger") ||
        parsed.spoken.toLowerCase().includes("safety");

      let finalSpoken = parsed.spoken;
      if (!isVerified && containsSafety) {
        finalSpoken += " (Safety Notice: Please verify labels and safety instructions in English/Hindi.)";
      }

      setState("speaking");
      setCurrentSpoken(finalSpoken);

      setMessages((prev) => [
        ...prev,
        {
          role: "companion",
          text: finalSpoken,
          action: { type: parsed.action as CompanionAction["type"], data: parsed.actionData },
          timestamp: new Date(),
          source: data.source,
        },
      ]);

      speakText(finalSpoken);

      if (parsed.action && parsed.action !== "none") {
        setActiveAction({ type: parsed.action as CompanionAction["type"], data: parsed.actionData });
      }
    } catch (err) {
      console.error(err);
      const fallback = "క్షమించండి, నాకు అర్థం కాలేదు. మళ్ళీ చెప్పండి.";
      setState("speaking");
      setCurrentSpoken(fallback);
      addMessage("companion", fallback);
      speakText(fallback);
    }
  }, [farmer, language, addMessage, speakText]);

  const handleQuickAction = (intent: string) => {
    addMessage("farmer", intent);
    setState("thinking");
    processInput(intent);
  };

  const diagnosticState = useDiagnosticAnalysis({ farmer, setState, addMessage, speakText });
  const voiceState = useVoiceRecognition({ language, setLanguage, state, setState, addMessage, processInput });

  return {
    farmer, loading, state, messages, currentSpoken,
    language, setLanguage, conversationHistory, activeAction,
    messagesEndRef, handleQuickAction,
    ...diagnosticState,
    ...voiceState
  };
}
