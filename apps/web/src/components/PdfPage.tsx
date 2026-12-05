import { useEffect, useRef, useState } from "react";

/**
 * Renders page 1 of a PDF onto a canvas with pdf.js. Browsers disagree on PDFs
 * in iframes (Android Chrome shows nothing), so the verifier desk draws it.
 */
export default function PdfPage({ src, title }: { src: string; title: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    let cancelled = false;
    let doc: { destroy(): Promise<void> } | undefined;
    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
        pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
        const task = pdfjs.getDocument({ url: src });
        doc = task;
        const loaded = await task.promise;
        const page = await loaded.getPage(1);
        const canvas = ref.current;
        if (cancelled || !canvas) return;
        const width = canvas.parentElement?.clientWidth || 480;
        const base = page.getViewport({ scale: 1 });
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale: (width / base.width) * dpr });
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        canvas.style.width = "100%";
        await page.render({ canvas, viewport }).promise;
        if (!cancelled) setState("ready");
      } catch {
        if (!cancelled) setState("error");
      }
    })();
    return () => {
      cancelled = true;
      void doc?.destroy();
    };
  }, [src]);

  return (
    <div className="pdf-page" data-state={state}>
      <canvas ref={ref} role="img" aria-label={title} />
      {state === "loading" && <p className="pdf-note">Opening the document…</p>}
      {state === "error" && (
        <p className="pdf-note">
          This file can't be previewed here. <a href={src} target="_blank" rel="noreferrer">Open it in a new tab</a>.
        </p>
      )}
    </div>
  );
}
