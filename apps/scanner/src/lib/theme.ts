import { StyleSheet } from "react-native";

// Color tokens mirror the GymPass web design system (docs/design/web app).
export const colors = {
  primary: "#006a63",
  primaryContainer: "#09b4a8",
  onPrimary: "#ffffff",
  surface: "#fbf9f9",
  surfaceLowest: "#ffffff",
  surfaceLow: "#f5f3f3",
  surfaceContainer: "#efeded",
  onSurface: "#1b1c1c",
  onSurfaceVariant: "#3c4947",
  outline: "#6c7a77",
  outlineVariant: "#bbcac7",
  error: "#ba1a1a",
  errorContainer: "#ffdad6",
  onErrorContainer: "#93000a",
  warningBg: "#fef3c7",
  warningText: "#b45309",
  successBg: "#dcfce7",
  successText: "#15803d",
};

export const ui = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.surface,
  },
  container: {
    flex: 1,
    padding: 24,
    gap: 16,
  },
  scrollContent: {
    flexGrow: 1,
    padding: 24,
    paddingBottom: 96,
    gap: 16,
  },
  card: {
    backgroundColor: colors.surfaceLowest,
    borderRadius: 16,
    padding: 20,
    gap: 12,
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.8,
    textTransform: "uppercase",
    color: colors.onSurfaceVariant,
  },
  title: {
    fontSize: 26,
    fontWeight: "800",
    color: colors.onSurface,
    letterSpacing: -0.4,
  },
  body: {
    fontSize: 15,
    color: colors.onSurfaceVariant,
    lineHeight: 22,
  },
  label: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.5,
    textTransform: "uppercase",
    color: colors.onSurfaceVariant,
  },
  input: {
    height: 52,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    backgroundColor: colors.surfaceLow,
    paddingHorizontal: 14,
    fontSize: 17,
    color: colors.onSurface,
  },
  primaryButton: {
    height: 52,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryButtonText: {
    color: colors.onPrimary,
    fontSize: 16,
    fontWeight: "700",
  },
  secondaryButton: {
    height: 48,
    borderRadius: 12,
    backgroundColor: colors.surfaceContainer,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryButtonText: {
    color: colors.onSurface,
    fontSize: 15,
    fontWeight: "700",
  },
  errorBox: {
    backgroundColor: colors.errorContainer,
    borderRadius: 12,
    padding: 12,
  },
  errorText: {
    color: colors.onErrorContainer,
    fontSize: 14,
    fontWeight: "600",
  },
  warningBox: {
    backgroundColor: colors.warningBg,
    borderRadius: 12,
    padding: 12,
  },
  warningText: {
    color: colors.warningText,
    fontSize: 14,
    fontWeight: "600",
  },
  disabled: {
    opacity: 0.5,
  },
});
