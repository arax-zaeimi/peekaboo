// app.json holds the settings. This only adds Google's app identifiers for alerts (FCM) when the file
// is there: it is not in this public repository. Without it the app builds and works, minus those alerts.
const fs = require('node:fs');
const path = require('node:path');

const file = './google-services.json';

module.exports = ({ config }) => (fs.existsSync(path.join(__dirname, file))
  ? { ...config, android: { ...config.android, googleServicesFile: file } }
  : config);
