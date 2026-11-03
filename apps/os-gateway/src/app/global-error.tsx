'use client';
import './globals.css';  // Critical – otherwise the error UI will have no styles
import * as Sentry from '@sentry/nextjs';
import { useEffect } from 'react';

export default function GlobalError({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="en">
      <body className="flex flex-col items-center justify-center min-h-screen bg-gray-50 p-4 text-center">
        <h2 className="text-2xl font-bold text-red-600 mb-2">
          Something went wrong!
        </h2>
        <p className="text-gray-600 mb-6">
          Your data is safe. Please try again or contact support.
        </p>
        <button
          onClick={() => reset()}
          className="px-6 py-3 bg-green-600 text-white rounded-lg font-semibold hover:bg-green-700"
        >
          Try again
        </button>
      </body>
    </html>
  );
}
