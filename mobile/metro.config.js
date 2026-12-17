const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
// The phone app imports the code it shares with the web app and the server.
config.watchFolders = [path.resolve(__dirname, '../src/shared')];

module.exports = config;
