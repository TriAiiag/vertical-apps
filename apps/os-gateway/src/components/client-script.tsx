"use client";

import Script from "next/script";
import React from "react";

interface ClientScriptProps {
  src: string;
  id?: string;
  strategy?: "afterInteractive" | "lazyOnload" | "worker";
}

export default function ClientScript({ src, id, strategy = "lazyOnload" }: ClientScriptProps) {
  // @ts-expect-error: Next 15 ScriptProps typings mismatch with src prop
  return <Script src={src} id={id} strategy={strategy} />;
}
