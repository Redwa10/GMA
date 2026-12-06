"use client";

import { useEffect } from "react";

export function PwaRegistrar() {
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }

    const hadController = Boolean(navigator.serviceWorker.controller);
    let reloaded = false;
    let activeRegistration: ServiceWorkerRegistration | null = null;

    function handleControllerChange() {
      if (hadController && !reloaded) {
        reloaded = true;
        window.location.reload();
      }
    }

    function handleVisibilityChange() {
      if (document.visibilityState === "visible" && activeRegistration) {
        activeRegistration.update().catch(() => {
          // Best-effort SW update check
        });
      }
    }

    navigator.serviceWorker.addEventListener(
      "controllerchange",
      handleControllerChange,
    );
    document.addEventListener("visibilitychange", handleVisibilityChange);

    navigator.serviceWorker
      .register("/sw.js")
      .then((registration) => {
        activeRegistration = registration;
        return registration.update();
      })
      .catch(() => {
        // Service worker registration/update is best-effort
      });

    return () => {
      navigator.serviceWorker.removeEventListener(
        "controllerchange",
        handleControllerChange,
      );
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  return null;
}
