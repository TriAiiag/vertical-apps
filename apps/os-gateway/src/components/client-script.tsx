"use client";

import Script from "next/script";
import React from "react";

interface ClientScriptProps {
  src: string;
  id?: string;
  strategy?: "afterInteractive" | "lazyOnload" | "worker";
}

export default function ClientScript({ src, id, strategy = "lazyOnload" }: ClientScriptProps) {
  // cast to any to satisfy TS while preserving Script functionality
  return <Script {...({ src, id, strategy } as any)} />;
}
