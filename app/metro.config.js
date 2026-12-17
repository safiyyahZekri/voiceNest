// Metro config: Expo's defaults, plus .wasm files as assets, which expo-sqlite's web build needs
// (the iPhone home-screen app). No COOP/COEP headers: those only enable expo-sqlite's *synchronous*
// API (SharedArrayBuffer), and we only use the async one, which works without them.
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

config.resolver.assetExts.push('wasm');

module.exports = config;
