import { describe, expect, it } from 'vitest';
import { micConstraints } from '../src/client/lib/speaker.js';

const devices = [
  { kind: 'audioinput', label: 'Headset earpiece', deviceId: 'ear' },
  { kind: 'audioinput', label: 'Speakerphone', deviceId: 'loud' },
  { kind: 'audiooutput', label: 'Speakerphone', deviceId: 'out' },
];

describe('baby screen microphone', () => {
  it('cancels echo and leaves the choice of speaker to the phone by default', () => {
    expect(micConstraints(false, devices)).toEqual({ echoCancellation: true, noiseSuppression: false, autoGainControl: false });
  });

  it('turns echo cancellation off and asks for the speakerphone when the loudspeaker is forced', () => {
    expect(micConstraints(true, devices)).toEqual({ echoCancellation: false, noiseSuppression: false, autoGainControl: false, deviceId: { exact: 'loud' } });
  });

  it('asks for no particular device when the phone lists no speakerphone', () => {
    expect(micConstraints(true, [devices[0]!])).not.toHaveProperty('deviceId');
    expect(micConstraints(true)).not.toHaveProperty('deviceId');
  });
});
