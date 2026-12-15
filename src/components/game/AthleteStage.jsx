import { useEffect, useRef } from 'react';
import { PreviewStage } from '../../game/preview3d';

// Box that renders one or two 3D athletes. looks/names/colors are arrays like the match renderer
// takes; the figures are rebuilt only when their signature changes. A fresh <canvas> is created on
// every mount because a disposed WebGL context cannot be reused (React StrictMode remounts).
export default function AthleteStage({
  count = 1,
  looks,
  names,
  colors,
  draggable = false,
  zoomable = false,
  view = null,
  onZoomChange = null,
  arena = false,
  pose = 'ready',
  className = '',
}) {
  const box = useRef(null);
  const stage = useRef(null);
  const sig = JSON.stringify([looks, names, colors]);
  const latest = useRef([looks, names, colors]);
  latest.current = [looks, names, colors];
  const onZoomRef = useRef(onZoomChange);
  onZoomRef.current = onZoomChange;

  useEffect(() => {
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'display:block;width:100%;height:100%';
    box.current.appendChild(canvas);
    let st = null;
    try {
      st = new PreviewStage(canvas, {
        count,
        draggable,
        zoomable,
        arena,
        onZoomChange: (z) => onZoomRef.current?.(z),
      });
    } catch {
      canvas.remove(); // no WebGL: the surrounding UI still works without the figure
      return undefined;
    }
    stage.current = st;
    st.setPose(pose);
    if (view) st.setView(view.zoom, view.focusY, view.focusZ, Boolean(view.resetYaw));
    st.setLooks(...latest.current);
    return () => {
      st.dispose();
      canvas.remove();
      stage.current = null;
    };
  }, [count, draggable, zoomable, arena]);

  useEffect(() => {
    stage.current?.setLooks(...latest.current);
  }, [sig]);

  useEffect(() => {
    stage.current?.setPose(pose);
  }, [pose]);

  useEffect(() => {
    if (view) stage.current?.setView(view.zoom, view.focusY, view.focusZ, Boolean(view.resetYaw));
  }, [view?.zoom, view?.focusY, view?.focusZ, view?.resetYaw, view?.seq]);

  if (arena) {
    return (
      <div className={`relative w-full h-full overflow-hidden ${className}`}>
        <div className="arena-stage-photo" aria-hidden="true" />
        <div ref={box} className="relative z-[1] w-full h-full" />
      </div>
    );
  }

  return <div ref={box} className={`w-full h-full ${className}`} />;
}
