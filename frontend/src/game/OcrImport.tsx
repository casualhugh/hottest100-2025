import { useEffect, useRef, useState } from 'react';
import type { Worker } from 'tesseract.js';
import { errorText } from './api';

export default function OcrImport({ onText, onBusyChange, onManual }: { onText: (text: string) => void; onBusyChange: (busy: boolean) => void; onManual: () => void }) {
  const [url, setUrl] = useState(''); const [image, setImage] = useState<HTMLImageElement>();
  const [top, setTop] = useState(0), [bottom, setBottom] = useState(100);
  const [status, setStatus] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const worker = useRef<Worker>(); const generation = useRef(0);
  useEffect(() => { onBusyChange(busy); }, [busy, onBusyChange]);
  useEffect(() => () => onBusyChange(false), [onBusyChange]);
  useEffect(() => () => { generation.current++; void worker.current?.terminate(); }, []);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  const cancel = () => { generation.current++; void worker.current?.terminate(); worker.current = undefined; setBusy(false); setStatus('Cancelled. You can paste a list or search instead.'); };
  async function select(file?: File) {
    setError(''); if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024) { setError('Choose a JPG, PNG or WebP image under 8 MB.'); return; }
    const next = URL.createObjectURL(file); const img = new Image();
    img.onload = () => {
      if (img.naturalWidth * img.naturalHeight > 16000000 || img.naturalWidth < 100 || img.naturalHeight < 100) {
        URL.revokeObjectURL(next); setError('Image dimensions must be at least 100 × 100 and at most 16 megapixels.'); return;
      }
      setUrl(next); setImage(img); setTop(0); setBottom(100);
    };
    img.onerror = () => { URL.revokeObjectURL(next); setError('This file could not be decoded as an image.'); }; img.src = next;
  }
  async function recognise() {
    if (!image) return;
    const run = ++generation.current; setBusy(true); setError(''); setStatus('Loading text recognition…');
    const timeout = setTimeout(() => { if (generation.current === run) { cancel(); setError('Recognition took too long. Try cropping closer to the votes or paste a list.'); } }, 90000);
    try {
      const { createWorker } = await import('tesseract.js');
      if (run !== generation.current) return;
      const current = await createWorker('eng', 1, { workerPath: '/ocr/worker.min.js', corePath: '/ocr/core', langPath: '/ocr/lang',
        logger: m => { if (run === generation.current) setStatus(`${m.status} ${Math.round(m.progress * 100)}%`); } });
      if (run !== generation.current) { await current.terminate(); return; } worker.current = current;
      const canvas = document.createElement('canvas'); const scale = Math.min(2, 2000 / image.naturalWidth);
      const y = image.naturalHeight * top / 100, height = image.naturalHeight * (bottom - top) / 100;
      canvas.width = Math.round(image.naturalWidth * scale); canvas.height = Math.round(height * scale);
      const ctx = canvas.getContext('2d', { willReadFrequently: true }); if (!ctx) throw new Error('Image processing is unavailable.');
      ctx.drawImage(image, 0, y, image.naturalWidth, height, 0, 0, canvas.width, canvas.height);
      // Vote cards use light text: suppress the dark textured background and invert to black-on-white.
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
      for (let i = 0; i < pixels.data.length; i += 4) {
        const light = pixels.data[i] * 0.299 + pixels.data[i + 1] * 0.587 + pixels.data[i + 2] * 0.114;
        const value = light > 175 ? 0 : 255; pixels.data[i] = value; pixels.data[i + 1] = value; pixels.data[i + 2] = value; pixels.data[i + 3] = 255;
      }
      ctx.putImageData(pixels, 0, 0);
      const result = await current.recognize(canvas);
      canvas.width = 0; canvas.height = 0;
      if (run === generation.current) {
        if (!result.data.text.trim()) { setError('No readable votes were found. Enter your songs manually using Search.'); setStatus(''); }
        else { onText(result.data.text); setStatus('Recognition finished. Review the proposed songs below.'); setUrl(''); setImage(undefined); }
      }
    } catch (e) { if (run === generation.current) { setStatus(''); setError(`Recognition did not work. Enter your songs manually using Search. ${errorText(e)}`); } }
    finally { clearTimeout(timeout); if (run === generation.current) { await worker.current?.terminate(); worker.current = undefined; setBusy(false); } }
  }
  return <section className="import-panel">
    <h3>Import a vote image</h3><p className="muted">Your image stays on this device. Recognition may take a little while on phones.</p>
    <p className="muted">
      Tip: When sharing your votes, choose the <strong>Feed</strong> option instead of <strong>TikTok</strong>. Its cleaner background works better with text recognition.
    </p>
    <label className="file-input">Choose screenshot<input disabled={busy} type="file" accept="image/png,image/jpeg,image/webp" onChange={e => { void select(e.target.files?.[0]); e.target.value = ''; }} /></label>
    {url && <><div className="crop-preview"><img src={url} alt="Selected vote screenshot" /><div style={{ top: `${top}%`, height: `${bottom - top}%` }} /></div>
      <label>Crop top: {top}%<input disabled={busy} type="range" min="0" max={bottom - 5} value={top} onChange={e => setTop(Number(e.target.value))} /></label>
      <label>Crop bottom: {bottom}%<input disabled={busy} type="range" min={top + 5} max="100" value={bottom} onChange={e => setBottom(Number(e.target.value))} /></label>
      <button disabled={busy} onClick={() => void recognise()}>Read my votes</button></>}
    {busy && <button className="secondary" onClick={cancel}>Cancel recognition</button>}
    <p role="status">{status}</p>{error && <><p role="alert" className="error">{error}</p><button className="secondary" onClick={onManual}>Enter songs manually</button></>}
  </section>;
}
