/* eslint-disable @next/next/no-img-element */
"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

type LightboxImageProps = {
  src: string;
  alt: string;
  width?: number;
  height?: number;
  className?: string;
  wrapperClassName?: string;
  lightboxClassName?: string;
  preloadOnWindowLoad?: boolean;
  trigger?: ReactNode;
};

export default function LightboxImage({
  src,
  alt,
  width,
  height,
  className,
  wrapperClassName,
  lightboxClassName,
  preloadOnWindowLoad = false,
  trigger,
}: LightboxImageProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  useEffect(() => {
    if (!preloadOnWindowLoad) {
      return;
    }

    let preloadedImage: HTMLImageElement | null = null;

    const preloadImage = () => {
      if (preloadedImage) {
        return;
      }

      preloadedImage = new window.Image();
      preloadedImage.decoding = "async";
      preloadedImage.src = src;
      void preloadedImage.decode?.().catch(() => undefined);
    };

    if (document.readyState === "complete") {
      preloadImage();
      return;
    }

    window.addEventListener("load", preloadImage, { once: true });

    return () => {
      window.removeEventListener("load", preloadImage);
    };
  }, [preloadOnWindowLoad, src]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    };
    const blockScroll = (event: Event) => event.preventDefault();

    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("wheel", blockScroll, { passive: false });
    window.addEventListener("touchmove", blockScroll, { passive: false });

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("wheel", blockScroll);
      window.removeEventListener("touchmove", blockScroll);
    };
  }, [isOpen]);

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className={cn(
          "block w-full cursor-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 rounded-[inherit]",
          wrapperClassName
        )}
      >
        {trigger ?? (
          <img
            src={src}
            alt={alt}
            width={width}
            height={height}
            loading={preloadOnWindowLoad ? "eager" : undefined}
            fetchPriority={preloadOnWindowLoad ? "high" : undefined}
            decoding="async"
            className={className}
          />
        )}
      </button>
      {isMounted
        ? createPortal(
            <AnimatePresence>
              {isOpen ? (
                <motion.div
                  className="fixed inset-0 z-[100] touch-none bg-background/80 backdrop-blur-sm px-4 py-6 sm:px-8 sm:py-10"
                  onClick={() => setIsOpen(false)}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.18, ease: "easeOut" }}
                >
                  <div className="flex h-full w-full items-center justify-center">
                    <ZoomableImage
                      src={src}
                      alt={alt}
                      width={width}
                      height={height}
                      className={lightboxClassName}
                    />
                  </div>
                </motion.div>
              ) : null}
            </AnimatePresence>,
            document.body
          )
        : null}
    </>
  );
}

const CLICK_ZOOM = 2.5;
const MAX_ZOOM = 5;
const TAP_SLOP = 6;

type Point = { x: number; y: number };

/**
 * The opened image. The frame is exactly the size of the picture (no side
 * bars). A click or tap zooms in on that spot and a second one zooms back out.
 * While zoomed, the mouse pans the picture, a finger drags it, and two fingers
 * pinch to zoom. Clicks inside the frame never close the viewer
 */
function ZoomableImage({
  src,
  alt,
  width,
  height,
  className,
}: {
  src: string;
  alt: string;
  width?: number;
  height?: number;
  className?: string;
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState<Point>({ x: 0, y: 0 });
  const [animate, setAnimate] = useState(true);
  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef({
    start: { x: 0, y: 0 },
    moved: false,
    pinchDist: 0,
    pinchScale: 1,
    pinchOffset: { x: 0, y: 0 } as Point,
    pinchMid: { x: 0, y: 0 } as Point,
    lastPan: { x: 0, y: 0 } as Point,
  });

  /** Point position relative to the frame's centre */
  const fromCentre = (p: Point): Point => {
    const r = frameRef.current!.getBoundingClientRect();
    return { x: p.x - (r.left + r.width / 2), y: p.y - (r.top + r.height / 2) };
  };

  /** Keep the zoomed picture covering the frame */
  const clamp = (o: Point, s: number): Point => {
    const r = frameRef.current!.getBoundingClientRect();
    const mx = ((s - 1) * r.width) / 2;
    const my = ((s - 1) * r.height) / 2;
    return {
      x: Math.max(-mx, Math.min(mx, o.x)),
      y: Math.max(-my, Math.min(my, o.y)),
    };
  };

  /** Offset that keeps the point d (from centre) under the cursor at scale s */
  const focusOn = (d: Point, s: number) =>
    clamp({ x: d.x * (1 - s), y: d.y * (1 - s) }, s);

  const zoomTo = (s: number, o: Point) => {
    setScale(s);
    setOffset(s === 1 ? { x: 0, y: 0 } : o);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // Capture is only a nicety: the gesture works without it
    }
    const p = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, p);
    const g = gesture.current;
    if (pointers.current.size === 1) {
      g.start = p;
      g.lastPan = p;
      g.moved = false;
    } else if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      g.pinchDist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      g.pinchScale = scale;
      g.pinchOffset = offset;
      g.pinchMid = fromCentre({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      g.moved = true;
      setAnimate(false);
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const g = gesture.current;
    const p = { x: e.clientX, y: e.clientY };

    // Mouse hover while zoomed: the picture follows the cursor
    if (e.pointerType === "mouse" && !pointers.current.has(e.pointerId)) {
      if (scale > 1) {
        setAnimate(false);
        setOffset(focusOn(fromCentre(p), scale));
      }
      return;
    }
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, p);

    if (pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const s = Math.max(1, Math.min(MAX_ZOOM, (g.pinchScale * dist) / g.pinchDist));
      const m = g.pinchMid;
      const ratio = s / g.pinchScale;
      const o = {
        x: m.x - (m.x - g.pinchOffset.x) * ratio,
        y: m.y - (m.y - g.pinchOffset.y) * ratio,
      };
      zoomTo(s, clamp(o, s));
      return;
    }

    if (Math.hypot(p.x - g.start.x, p.y - g.start.y) > TAP_SLOP) g.moved = true;
    if (g.moved && scale > 1) {
      setAnimate(false);
      const d = { x: p.x - g.lastPan.x, y: p.y - g.lastPan.y };
      setOffset((o) => clamp({ x: o.x + d.x, y: o.y + d.y }, scale));
    }
    g.lastPan = p;
  };

  const onPointerUp = (e: React.PointerEvent) => {
    e.stopPropagation();
    const wasTap = pointers.current.size === 1 && !gesture.current.moved;
    pointers.current.delete(e.pointerId);
    if (!wasTap) return;
    setAnimate(true);
    if (scale > 1) {
      zoomTo(1, { x: 0, y: 0 });
    } else {
      const d = fromCentre({ x: e.clientX, y: e.clientY });
      zoomTo(CLICK_ZOOM, focusOn(d, CLICK_ZOOM));
    }
  };

  const onPointerCancel = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
  };

  return (
    <motion.div
      ref={frameRef}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      className={cn(
        "relative shrink-0 overflow-hidden rounded-xl border border-border shadow-2xl touch-none select-none",
        scale > 1 ? "cursor-zoom-out" : "cursor-zoom-in",
        className
      )}
      initial={{ opacity: 0, scale: 0.965, y: 8 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.985, y: 4 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
    >
      <img
        src={src}
        alt={alt}
        width={width}
        height={height}
        decoding="async"
        draggable={false}
        className="block h-auto w-auto max-h-[calc(100dvh-3rem)] max-w-[calc(100vw-2rem-2px)] sm:max-h-[calc(100dvh-5rem)] sm:max-w-[calc(100vw-4rem-2px)]"
        style={{
          transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
          transition: animate ? "transform 220ms ease-out" : "none",
          willChange: "transform",
        }}
      />
    </motion.div>
  );
}
