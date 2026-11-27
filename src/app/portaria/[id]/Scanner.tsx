"use client";

import jsQR from "jsqr";
import { useEffect, useRef, useState } from "react";

/** Câmera traseira lendo QR Codes. O mesmo código é ignorado enquanto continuar na frente da câmera. */
export function Scanner({ onRead }: { onRead: (content: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const callback = useRef(onRead);
  const [error, setError] = useState("");

  useEffect(() => {
    callback.current = onRead;
  }, [onRead]);

  useEffect(() => {
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    let last = { content: "", seenAt: 0 };
    const canvas = document.createElement("canvas");

    function tick() {
      const element = video.current;
      if (stopped || !element) return;
      if (element.readyState >= 2 && element.videoWidth) {
        const scale = Math.min(1, 640 / element.videoWidth);
        canvas.width = element.videoWidth * scale;
        canvas.height = element.videoHeight * scale;
        const context = canvas.getContext("2d", { willReadFrequently: true })!;
        context.drawImage(element, 0, 0, canvas.width, canvas.height);
        const frame = context.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(frame.data, frame.width, frame.height, { inversionAttempts: "dontInvert" });
        if (code?.data) {
          const now = Date.now();
          const repeated = code.data === last.content && now - last.seenAt < 3000;
          last = { content: code.data, seenAt: now };
          if (!repeated) callback.current(code.data);
        }
      }
      timer = setTimeout(tick, 160);
    }

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError("A câmera só funciona em endereço HTTPS (ou em localhost).");
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        if (stopped || !video.current) return stream.getTracks().forEach((t) => t.stop());
        video.current.srcObject = stream;
        await video.current.play();
        tick();
      } catch {
        setError("Não foi possível abrir a câmera. Libere a permissão no navegador.");
      }
    })();

    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  if (error) return <p className="alert error">{error}</p>;
  return <video ref={video} className="door-video" playsInline muted />;
}
