const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const shared = path.resolve(__dirname, '../src');

// The phone app imports code it shares with the web app and the server (../src).
config.watchFolders = [shared];
// One copy of React and the other libraries: always the ones installed in mobile/.
config.resolver.nodeModulesPaths = [path.resolve(__dirname, 'node_modules')];
config.resolver.disableHierarchicalLookup = true;

// The shared code imports its own files as './crypto.js' (how TypeScript wants it for Node).
// Metro looks for a file with exactly that name, so try the TypeScript file instead.
const resolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const resolve = resolveRequest ?? context.resolveRequest;
  if (context.originModulePath.startsWith(shared) && /^\.\.?\/.*\.js$/.test(moduleName)) {
    try {
      return resolve(context, moduleName.slice(0, -3), platform);
    } catch {
      // fall through to the name as written
    }
  }
  return resolve(context, moduleName, platform);
};

module.exports = config;
