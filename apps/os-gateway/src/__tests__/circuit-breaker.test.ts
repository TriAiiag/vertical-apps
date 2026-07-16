import { createCircuitBreaker } from '../lib/circuit-breaker';

describe('Circuit Breaker (Opossum)', () => {
  it('should execute successfully when action succeeds', async () => {
    const mockAction = jest.fn().mockResolvedValue('success');
    const breaker = createCircuitBreaker(mockAction);

    const result = await breaker.fire();
    expect(result).toBe('success');
    expect(mockAction).toHaveBeenCalledTimes(1);
  });

  it('should trip the circuit and trigger fallback after threshold failures', async () => {
    const mockAction = jest.fn().mockRejectedValue(new Error('Network failure'));
    const mockFallback = jest.fn().mockResolvedValue('fallback data');
    
    const breaker = createCircuitBreaker(mockAction, mockFallback, {
      errorThresholdPercentage: 1, // Fail immediately
      volumeThreshold: 3,          // Trip after 3 failures
      resetTimeout: 5000
    });

    // Fire 3 times (the volume threshold) - these will trigger the fallback but the circuit is still CLOSING/evaluating
    for (let i = 0; i < 3; i++) {
      const res = await breaker.fire();
      expect(res).toBe('fallback data');
    }

    // By the 4th request, the circuit is definitively OPEN.
    // The action should NOT be called, and fallback is instantly triggered.
    mockAction.mockClear();
    
    const res = await breaker.fire();
    expect(res).toBe('fallback data');
    
    // Crucial Assert: The action was NEVER called because the circuit is OPEN!
    expect(mockAction).not.toHaveBeenCalled();
  });
});
