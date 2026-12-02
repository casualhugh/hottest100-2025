import { useEffect, useRef, useState } from "react";
import Hls from "hls.js";

const STREAM_URL =
  "https://mediaserviceslive.akamaized.net/hls/live/2109456/triplejnsw/v0-221.m3u8";

export function useLiveHlsAudio() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [error, setError] = useState("");

  // Init HLS
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const update = () => setIsPlaying(!audio.paused);
    const failed = () => { setIsPlaying(false); setError("Radio playback was interrupted. Press play to retry."); };
    audio.addEventListener("play", update);
    audio.addEventListener("pause", update);
    audio.addEventListener("error", failed);

    if (audio.canPlayType("application/vnd.apple.mpegurl")) {
      audio.src = STREAM_URL;
    } else if (Hls.isSupported()) {
      const hls = new Hls({
        lowLatencyMode: true,
        backBufferLength: 90,
        liveSyncDuration: 0.5,  
      });

      hls.loadSource(STREAM_URL);
      hls.on(Hls.Events.ERROR, (_, data) => { if (data.fatal) failed(); });
      hls.attachMedia(audio);
      hlsRef.current = hls;
    }

    return () => {
      audio.removeEventListener("play", update);
      audio.removeEventListener("pause", update);
      audio.removeEventListener("error", failed);
      hlsRef.current?.destroy();
      hlsRef.current = null;
    };
  }, []);

  const play = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    
    try { setError(""); await audio.play(); }
    catch { setError("Couldn’t start the radio. Check your connection and try again."); }
  };

  const pause = () => {
    const audio = audioRef.current;
    if (!audio) return;

    audio.pause();
    setIsPlaying(false);
  };

  const toggle = () => {
    if (isPlaying) pause(); else void play();
  };

  return {
    audioRef,
    isPlaying,
    error,
    play,
    pause,
    toggle,
  };
}
