import React, { InputHTMLAttributes } from 'react';

/**
 * SecureInput automatically appends the `ph-no-capture` CSS class
 * ensuring that PostHog and other visual telemetry tools mask this 
 * specific input field to protect PII (Personally Identifiable Information).
 */
export function SecureInput({ className = '', ...props }: InputHTMLAttributes<HTMLInputElement>) {
  // Combine custom classes with the PostHog masking class
  const combinedClassName = `${className} ph-no-capture`.trim();
  
  return (
    <input 
      className={combinedClassName} 
      {...props} 
    />
  );
}
