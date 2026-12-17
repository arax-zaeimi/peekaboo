// Where the Peekaboo server is. Set EXPO_PUBLIC_SERVER_URL to try the app against a server on this computer.
export const SERVER_URL = (process.env.EXPO_PUBLIC_SERVER_URL ?? 'https://peekaboo.zaeimi.dev').replace(/\/+$/, '');
