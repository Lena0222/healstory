const { getDefaultConfig } = require('expo/metro-config');
const config = getDefaultConfig(__dirname);
// Bound parallel work to avoid exhausting file descriptors on macOS without Watchman.
config.maxWorkers = 2;
module.exports = config;
