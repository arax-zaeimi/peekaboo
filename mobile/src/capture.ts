// The phone's camera and microphone together, as the baby screen and the car seat phone use them.
import { openCamera, type Facing } from '../../src/client/lib/camera';
import { micConstraints } from '../../src/client/lib/speaker';

/** Opens the camera `facing` and the microphone. Throws if either is blocked; nothing stays open then. */
export async function openMedia(facing: Facing): Promise<MediaStream> {
  const mic = (await navigator.mediaDevices.getUserMedia({ audio: micConstraints(false) })).getAudioTracks()[0]!;
  try {
    return new MediaStream([await openCamera(facing), mic]);
  } catch (e) {
    mic.stop();
    throw e;
  }
}
