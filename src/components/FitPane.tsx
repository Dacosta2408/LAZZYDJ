import React, { useEffect, useRef, useState } from 'react';

const DESKTOP = '(min-width: 900px) and (min-height: 560px)';
const DESIGN_WIDTH = 1400;
const MIN_ZOOM = 0.45;

/** Shrinks its content so the decks and mixer fit the pane without scrolling */
export const FitPane: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ children, ...rest }) => {
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;

  useEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;
    const fit = () => {
      if (!window.matchMedia(DESKTOP).matches) return setZoom(1);
      const current = zoomRef.current;
      const natural = inner.getBoundingClientRect().height / current;
      if (!natural) return;
      const style = getComputedStyle(outer);
      const room = outer.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
      const next = Math.max(MIN_ZOOM, Math.min(1.3, room / natural, outer.clientWidth / DESIGN_WIDTH));
      // Grow reluctantly so a width change cannot make the size bounce
      if (next < current - 0.005 || next > current + 0.03) setZoom(next);
    };
    const observer = new ResizeObserver(fit);
    observer.observe(outer);
    observer.observe(inner);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={outerRef} {...rest}>
      <div ref={innerRef} className="flex flex-col shrink-0" style={{ zoom }}>
        {children}
      </div>
    </div>
  );
};
