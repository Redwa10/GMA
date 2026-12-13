const baseConfig = require("./app.json");

/**
 * Reversible build-time white-label config for apps/scanner.
 * Reads ./app.json untouched and overrides only display name + camera permission
 * copy when EXPO_PUBLIC_APP_SKIN === "study_hub", preserving slug, android.package,
 * versionCode, EAS projectId, and signing seamlessly for Google Play updates.
 */
module.exports = () => {
  const isStudyHub = process.env.EXPO_PUBLIC_APP_SKIN === "study_hub";
  const expo = { ...baseConfig.expo };

  if (!isStudyHub) {
    return { expo };
  }

  const plugins = Array.isArray(expo.plugins)
    ? expo.plugins.map((plugin) => {
        if (Array.isArray(plugin) && plugin[0] === "expo-camera") {
          return [
            "expo-camera",
            {
              ...(plugin[1] || {}),
              cameraPermission:
                "Allow StudyHub Access to use the camera to scan pass QR codes at entry.",
            },
          ];
        }
        return plugin;
      })
    : expo.plugins;

  return {
    expo: {
      ...expo,
      name: "StudyHub Access",
      plugins,
    },
  };
};
