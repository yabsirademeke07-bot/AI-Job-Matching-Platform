import { useCallback, useEffect, useRef } from "react";

export default function useNotificationSound() {
  const audioContextRef = useRef(null);
  const pendingSoundRef = useRef(false);
  const lastPlayedAtRef = useRef(0);

  const playNotificationSound = useCallback(() => {
    const audioContext = audioContextRef.current;
    if (!audioContext || audioContext.state !== "running") {
      pendingSoundRef.current = true;
      return;
    }

    const now = performance.now();
    if (now - lastPlayedAtRef.current < 500) return;
    lastPlayedAtRef.current = now;

    const startAt = audioContext.currentTime;
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(880, startAt);
    oscillator.frequency.setValueAtTime(660, startAt + 0.12);
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.exponentialRampToValueAtTime(0.12, startAt + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.32);
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.start(startAt);
    oscillator.stop(startAt + 0.34);
  }, []);

  useEffect(() => {
    const unlockAudio = () => {
      if (audioContextRef.current?.state === "running") return;
      try {
        const AudioContextConstructor = window.AudioContext;
        if (!AudioContextConstructor) return;
        audioContextRef.current ||= new AudioContextConstructor();
        audioContextRef.current.resume()
          .then(() => {
            if (!pendingSoundRef.current) return;
            pendingSoundRef.current = false;
            playNotificationSound();
          })
          .catch((error) => console.warn("Unable to enable notification sounds:", error));
      } catch (error) {
        console.warn("Unable to enable notification sounds:", error);
      }
    };

    document.addEventListener("pointerdown", unlockAudio, true);
    document.addEventListener("keydown", unlockAudio, true);
    return () => {
      document.removeEventListener("pointerdown", unlockAudio, true);
      document.removeEventListener("keydown", unlockAudio, true);
      audioContextRef.current?.close().catch((error) => {
        console.warn("Unable to close notification sound audio context:", error);
      });
    };
  }, [playNotificationSound]);

  return playNotificationSound;
}
