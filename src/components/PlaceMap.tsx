import { useEffect, useRef } from 'react';
import { mapData, type MapShape, type MapView } from '../lib/mapShapes';
import { openModal } from '../lib/nav';
import { flagEmoji } from '../lib/stats';
import { isPlace } from '../lib/world';
import { MinusIcon, PlusIcon } from './icons';

/** Screen position = map position * k + (x, y). */
interface Camera { k: number; x: number; y: number }
/** Space covered by the header and by the buttons and tab bar, which the map is framed between. */
const INSET = { top: 190, bottom: 190, side: 10 };
const DOT = 7; // places smaller than this on screen (px) are drawn as dots
const MAX_ZOOM = 60;

/** Full-screen map: drag, pinch or scroll to move around, tap a place to mark or edit it. */
export default function PlaceMap({ view, visited }: { view: MapView; visited: Set<string> }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const visitedRef = useRef(visited);
  const api = useRef<{ draw: () => void; zoom: (by: number) => void } | null>(null);

  useEffect(() => { visitedRef.current = visited; api.current?.draw(); }, [visited]);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext('2d')!;
    const data = mapData(view);
    const paths = new Map(data.shapes.map((s) => [s, new Path2D(s.d)]));
    const gradient = ctx.createLinearGradient(0, 0, data.width, data.height);
    gradient.addColorStop(0, '#ffb547');
    gradient.addColorStop(1, '#ff6b8b');

    let w = 0, h = 0, dpr = 1, frame = 0;
    let cam: Camera = { k: 1, x: 0, y: 0 };
    const fitK = () => (w - INSET.side * 2) / data.width;
    const isDot = (s: MapShape) => Math.max(s.w, s.h) * cam.k < DOT;

    /** Centre the map along an axis it fits in; otherwise don't let its edge go past the middle of the visible area. */
    const clampAxis = (pos: number, size: number, from: number, to: number) => {
      const mid = (from + to) / 2;
      return size <= to - from ? mid - size / 2 : Math.min(mid, Math.max(mid - size, pos));
    };
    const clamp = () => {
      const lo = Math.min(fitK(), (h - INSET.top - INSET.bottom) / data.height);
      cam.k = Math.min(lo * MAX_ZOOM, Math.max(lo, cam.k));
      cam.x = clampAxis(cam.x, data.width * cam.k, INSET.side, w - INSET.side);
      cam.y = clampAxis(cam.y, data.height * cam.k, INSET.top, h - INSET.bottom);
    };

    /** Open with every marked place in view, zoomed in as far as that allows. */
    const frameVisited = () => {
      const been = data.shapes.filter((s) => visitedRef.current.has(s.code));
      const availW = w - INSET.side * 2, availH = h - INSET.top - INSET.bottom;
      const fit = Math.min(fitK(), availH / data.height);
      let k = fit, cx = data.width / 2, cy = data.height / 2;
      if (view === 'countries') {
        k = fit * 1.8;
        if (been.length) {
          const x0 = Math.min(...been.map((s) => s.x - s.w / 2)), x1 = Math.max(...been.map((s) => s.x + s.w / 2));
          const y0 = Math.min(...been.map((s) => s.y - s.h / 2)), y1 = Math.max(...been.map((s) => s.y + s.h / 2));
          k = Math.min(fit * 5, Math.max(fit, Math.min(availW / (x1 - x0 || 1), availH / (y1 - y0 || 1)) * 0.92));
          cx = (x0 + x1) / 2;
          cy = (y0 + y1) / 2;
        }
      }
      cam = { k, x: w / 2 - cx * k, y: (INSET.top + h - INSET.bottom) / 2 - cy * k };
      clamp();
    };

    const render = () => {
      frame = 0;
      const been = visitedRef.current;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(dpr * cam.k, 0, 0, dpr * cam.k, dpr * cam.x, dpr * cam.y);
      ctx.lineJoin = 'round';
      ctx.lineWidth = 0.7 / cam.k;
      ctx.fillStyle = '#26304a';
      ctx.strokeStyle = '#0a1020';
      for (const [s, p] of paths) if (!been.has(s.code)) { ctx.fill(p, 'evenodd'); ctx.stroke(p); }
      ctx.fillStyle = gradient;
      ctx.strokeStyle = 'rgba(70,25,10,0.75)';
      for (const [s, p] of paths) if (been.has(s.code)) { ctx.fill(p, 'evenodd'); ctx.stroke(p); }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const s of data.shapes) {
        const x = s.x * cam.k + cam.x, y = s.y * cam.k + cam.y;
        if (x < -20 || y < -20 || x > w + 20 || y > h + 20) continue;
        const on = been.has(s.code);
        if (isDot(s) && isPlace(s.code)) {
          ctx.beginPath();
          ctx.arc(x, y, on ? 4 : 1.8, 0, 7);
          ctx.fillStyle = on ? '#ffb547' : '#56648a';
          ctx.fill();
          if (on) { ctx.lineWidth = 1.2; ctx.strokeStyle = '#0a1020'; ctx.stroke(); }
        } else if (view !== 'countries' && Math.min(s.w, s.h) * cam.k > 15) {
          ctx.font = '700 11px ui-rounded, -apple-system, system-ui, sans-serif';
          ctx.fillStyle = on ? '#2a1200' : 'rgba(235,240,255,0.62)';
          ctx.fillText(s.code.slice(3), x, y);
        } else if (view === 'countries' && on && Math.min(s.w, s.h) * cam.k > 26) {
          ctx.font = '18px system-ui, sans-serif';
          ctx.fillStyle = '#000';
          ctx.fillText(flagEmoji(s.code), x, y);
        }
      }
    };
    const draw = () => { if (!frame) frame = requestAnimationFrame(render); };

    const zoomAt = (px: number, py: number, by: number) => {
      const before = cam.k;
      const mx = (px - cam.x) / before, my = (py - cam.y) / before;
      cam.k = before * by;
      clamp(); // limits k
      cam.x = px - mx * cam.k;
      cam.y = py - my * cam.k;
      clamp();
      draw();
    };

    /** The place under a tap: a dot right there, else the shape, else the nearest dot within a fingertip. */
    const pick = (px: number, py: number): string | null => {
      let dot: string | null = null, best = 22;
      for (const s of data.shapes) {
        if (!isPlace(s.code) || !isDot(s)) continue;
        const dist = Math.hypot(s.x * cam.k + cam.x - px, s.y * cam.k + cam.y - py);
        if (dist < best) { best = dist; dot = s.code; }
      }
      if (dot && best < 6) return dot;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const mx = (px - cam.x) / cam.k, my = (py - cam.y) / cam.k;
      for (const [s, p] of paths) if (isPlace(s.code) && ctx.isPointInPath(p, mx, my, 'evenodd')) return s.code;
      return dot;
    };

    // One pointer pans, two pinch; a touch that never really moves is a tap.
    const pointers = new Map<number, { x: number; y: number }>();
    let moved = false, start = { x: 0, y: 0 };
    const at = (e: PointerEvent | WheelEvent) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const down = (e: PointerEvent) => {
      canvas.setPointerCapture(e.pointerId);
      if (!pointers.size) { moved = false; start = at(e); } else moved = true;
      pointers.set(e.pointerId, at(e));
    };
    const move = (e: PointerEvent) => {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      const next = at(e);
      if (!moved && Math.hypot(next.x - start.x, next.y - start.y) < 8) return;
      moved = true;
      const other = [...pointers].find(([id]) => id !== e.pointerId)?.[1];
      pointers.set(e.pointerId, next);
      if (other) {
        const mid = (p: { x: number; y: number }) => ({ x: (p.x + other.x) / 2, y: (p.y + other.y) / 2 });
        const a = mid(prev), b = mid(next);
        cam.x += b.x - a.x;
        cam.y += b.y - a.y;
        zoomAt(b.x, b.y, Math.hypot(next.x - other.x, next.y - other.y) / Math.max(1, Math.hypot(prev.x - other.x, prev.y - other.y)));
      } else {
        cam.x += next.x - prev.x;
        cam.y += next.y - prev.y;
        clamp();
        draw();
      }
    };
    const up = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      if (e.type === 'pointercancel') moved = true;
    };
    // Open on click, not pointerup: the click that follows would land on the new sheet and close it.
    const click = () => {
      const code = moved ? null : pick(start.x, start.y);
      if (code) openModal({ type: 'place', code });
    };
    const wheel = (e: WheelEvent) => { e.preventDefault(); const p = at(e); zoomAt(p.x, p.y, Math.exp(-e.deltaY * 0.002)); };

    const resize = () => {
      const first = !w;
      w = canvas.clientWidth; h = canvas.clientHeight;
      if (!w || !h) return;
      dpr = Math.min(window.devicePixelRatio, 2);
      canvas.width = w * dpr; canvas.height = h * dpr;
      if (first) frameVisited(); else clamp();
      render();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('click', click);
    canvas.addEventListener('wheel', wheel, { passive: false });
    api.current = { draw, zoom: (by) => zoomAt(w / 2, (INSET.top + h - INSET.bottom) / 2, by) };
    return () => {
      api.current = null;
      observer.disconnect();
      cancelAnimationFrame(frame);
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', up);
      canvas.removeEventListener('click', click);
      canvas.removeEventListener('wheel', wheel);
    };
  }, [view]);

  return (
    <>
      <canvas ref={canvasRef} className="cm-canvas" role="img" aria-label="Map of the places you’ve been. Use the list to search and mark places." />
      <div className="cm-zoom">
        <button aria-label="Zoom in" onClick={() => api.current?.zoom(1.8)}><PlusIcon /></button>
        <button aria-label="Zoom out" onClick={() => api.current?.zoom(1 / 1.8)}><MinusIcon /></button>
      </div>
    </>
  );
}
