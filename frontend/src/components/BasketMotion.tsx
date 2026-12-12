'use client';

import { useEffect, useRef, useState } from 'react';
import styles from './PrelaunchBrandHome.module.css';

export function BasketMotion() {
  const stage = useRef<SVGSVGElement>(null);
  const [inView, setInView] = useState(false);
  const [shouldLoad, setShouldLoad] = useState(false);
  const [loaded, setLoaded] = useState(0);

  useEffect(() => {
    const element = stage.current;
    if (!element || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(([entry]) => {
      setInView(entry.isIntersecting);
      if (entry.isIntersecting) setShouldLoad(true);
    }, { threshold: 0.3 });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const ready = () => setLoaded(count => count + 1);
  return (
    <svg ref={stage} className={styles.basketMotion} data-running={inView && loaded >= 3}
      viewBox="0 0 600 450" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <defs>
        {/* Keep the gold rim and handle in front of the groceries throughout the flight. */}
        <mask id="basket-opening" maskUnits="userSpaceOnUse" x="0" y="0" width="600" height="450">
          <path fill="white" d="M0 0H600V244L494 253Q482 262 449 262H192Q168 262 147 255L0 244Z" />
          <path fill="none" stroke="black" strokeWidth="5" d="M184 267L259 118Q265 98 299 99H367Q395 98 405 119L458 266" />
          <path stroke="black" strokeWidth="15" d="M299 99H369" />
        </mask>
      </defs>
      {shouldLoad && <g mask="url(#basket-opening)">
        <image href="/brand/basket-tomato.webp" onLoad={ready} x="201" y="267" width="48" height="52" className={styles.tomatoFlight} />
        <image href="/brand/basket-oil.webp" onLoad={ready} x="339" y="267" width="34" height="101" className={styles.oilFlight} />
        <image href="/brand/basket-greens.webp" onLoad={ready} x="255" y="267" width="69" height="86" className={styles.greensFlight} />
      </g>}
    </svg>
  );
}
