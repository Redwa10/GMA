// Expo SDK 58 metro config. getDefaultConfig auto-detects the pnpm monorepo
// (watchFolders + nodeModulesPaths), so apps/scanner resolves its own
// react@19.3.0 / react-native while apps/web keeps react@19.1.0.
const { getDefaultConfig } = require("expo/metro-config");

module.exports = getDefaultConfig(__dirname);
