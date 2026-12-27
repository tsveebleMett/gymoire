import { useCallback, useRef, useState } from "react";

const STEP = 30;

/** Grows the number of rendered rows while the end of the list comes into view. */
export function useLazyCount(total: number, resetKey: string) {
  const [state, setState] = useState({ key: resetKey, count: STEP }),
    // Another list starts over without first rendering the previous length.
    count = state.key === resetKey ? state.count : STEP,
    observer = useRef<IntersectionObserver>();
  const sentinel = useCallback(
    (element: HTMLElement | null) => {
      observer.current?.disconnect();
      if (!element) return;
      observer.current = new IntersectionObserver(
        ([entry]) => {
          if (entry.isIntersecting)
            setState({ key: resetKey, count: count + STEP });
        },
        // Load ahead of the visible area of the page's own scroll container.
        { root: element.closest(".scroll-content"), rootMargin: "600px 0px" },
      );
      observer.current.observe(element);
    },
    // A new observer per step reports again if the end is still in view.
    [count, resetKey],
  );
  return { count, more: count < total, sentinel };
}
