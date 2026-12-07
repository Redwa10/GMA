import { setAudioModeAsync, useAudioPlayer } from "expo-audio";
import { useCallback, useEffect } from "react";
import type { EvaluatedScanResult } from "./checkin";

const admittedSound = require("../../assets/sounds/admitted.wav");
const warningSound = require("../../assets/sounds/warning.wav");
const alertSound = require("../../assets/sounds/alert.wav");

let audioModeConfigured = false;

export function useScanChimes() {
  const admittedPlayer = useAudioPlayer(admittedSound);
  const warningPlayer = useAudioPlayer(warningSound);
  const alertPlayer = useAudioPlayer(alertSound);

  useEffect(() => {
    if (audioModeConfigured) return;
    audioModeConfigured = true;
    void setAudioModeAsync({
      playsInSilentMode: true,
      interruptionMode: "mixWithOthers",
    }).catch(() => {
      audioModeConfigured = false;
    });
  }, []);

  return useCallback(
    async (kind: EvaluatedScanResult["kind"]) => {
      const player =
        kind === "green"
          ? admittedPlayer
          : kind === "orange"
            ? warningPlayer
            : alertPlayer;
      try {
        await player.seekTo(0).catch(() => {});
        player.play();
      } catch {
        // Audio feedback is best-effort
      }
    },
    [admittedPlayer, alertPlayer, warningPlayer],
  );
}
