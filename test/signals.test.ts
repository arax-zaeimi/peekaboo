import { describe, expect, it } from 'vitest';
import { guestMaySend } from '../src/shared/protocol';
import { SignalData } from '../src/server/schemas';

describe('turning a baby screen off from afar', () => {
  it('lets the server pass on the "stopped" answer', () => {
    expect(SignalData.safeParse({ k: 'busy', session: 'abcdefgh1234', reason: 'stopped' }).success).toBe(true);
    expect(SignalData.safeParse({ k: 'busy', session: 'abcdefgh1234', reason: 'whatever' }).success).toBe(false);
  });

  it('is for parents only: a guest link can never send it', () => {
    expect(guestMaySend(['screen', 'talk', 'show', 'photo'], { type: 'stop' })).toBe(false);
  });
});
