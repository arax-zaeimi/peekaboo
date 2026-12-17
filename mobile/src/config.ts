// Where the Peekaboo server is. Set EXPO_PUBLIC_SERVER_URL to try the app against a server on this computer.
export const SERVER_URL = (process.env.EXPO_PUBLIC_SERVER_URL ?? 'https://peekaboo.zaeimi.dev').replace(/\/+$/, '');

/** The server's address as a QR code on a baby screen spells it, and as people type it. */
export const SERVER_ORIGIN = new URL(SERVER_URL).origin;
export const SERVER_HOST = new URL(SERVER_URL).host;
