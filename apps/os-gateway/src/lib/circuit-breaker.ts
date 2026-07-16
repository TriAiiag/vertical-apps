import CircuitBreaker from 'opossum';

export interface CircuitBreakerOptions {
  timeout?: number; // Time in ms before the request times out (Default: 3000ms)
  errorThresholdPercentage?: number; // Error percentage threshold before opening (Default: 50%)
  volumeThreshold?: number; // Minimum requests before calculating error threshold (Default: 3)
  resetTimeout?: number; // Time in ms before attempting to close the circuit (Default: 30000ms)
}

/**
 * Wraps an async function in an Opossum Circuit Breaker.
 * This protects the system from cascading failures when 3rd party APIs (e.g. Twilio, Stripe) go down.
 */
export function createCircuitBreaker<TArgs extends any[], TResult>(
  action: (...args: TArgs) => Promise<TResult>,
  fallback?: (...args: TArgs) => Promise<TResult>,
  options?: CircuitBreakerOptions
): CircuitBreaker<TArgs, TResult> {
  const defaultOptions = {
    timeout: 5000, 
    errorThresholdPercentage: 50,
    volumeThreshold: 3, 
    resetTimeout: 30000, 
  };

  const breakerOptions = { ...defaultOptions, ...options };
  
  const breaker = new CircuitBreaker(action, breakerOptions);

  if (fallback) {
    breaker.fallback(fallback);
  }

  // Hook into events for centralized telemetry
  breaker.on('open', () => {
    console.warn('🚨 [Circuit Breaker] OPENED! Traffic is now failing fast.');
  });

  breaker.on('halfOpen', () => {
    console.info('⚠️ [Circuit Breaker] HALF_OPEN. Testing the connection...');
  });

  breaker.on('close', () => {
    console.info('✅ [Circuit Breaker] CLOSED. Service restored.');
  });

  breaker.on('fallback', () => {
    console.warn('🔄 [Circuit Breaker] Fallback triggered.');
  });

  return breaker;
}
