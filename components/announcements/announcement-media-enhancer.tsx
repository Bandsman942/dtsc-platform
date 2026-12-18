"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Minus, Plus, RotateCcw, X } from "lucide-react";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { Button } from "@/components/ui/button";
import { containModalTab, isTopmostModal } from "@/lib/client-focus-management";
import { translate } from "@/lib/i18n";

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 3;
const DETAIL_ZOOM = 2;
const ZOOM_STEP = 0.25;
const GUTTER = 8;

type ActiveImage = { src: string; alt: string; width: number; height: number };
type Point = { x: number; y: number };
type ZoomAnchor = { imageX: number; imageY: number; client: Point };

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

function pinchGeometry(touches: TouchList) {
  const first = touches[0], second = touches[1];
  return {
    center: { x: (first.clientX + second.clientX) / 2, y: (first.clientY + second.clientY) / 2 },
    distance: Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY),
  };
}

export function AnnouncementMediaEnhancer() {
  const [activeImage, setActiveImage] = useState<ActiveImage | null>(null);
  const close = useCallback(() => setActiveImage(null), []);

  useEffect(() => {
    const root = document.querySelector<HTMLElement>("[data-announcement-media-root]");
    if (!root) return;

    function handleClick(event: MouseEvent) {
      const target = event.target;
      if (!(target instanceof HTMLImageElement) || !target.closest(".dtsc-feed-content")) return;
      event.preventDefault();
      setActiveImage({ src: target.currentSrc || target.src, alt: target.alt, width: target.naturalWidth, height: target.naturalHeight });
    }

    root.addEventListener("click", handleClick);
    return () => root.removeEventListener("click", handleClick);
  }, []);

  if (!activeImage || typeof document === "undefined") return null;
  return createPortal(
    <AnnouncementImageViewer image={activeImage} onClose={close} />,
    document.body,
  );
}

function AnnouncementImageViewer({ image, onClose }: { image: ActiveImage; onClose: () => void }) {
  const locale = useAppLocale();
  const copy = (key: string) => translate(locale, "announcements.imageViewer." + key);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const [natural, setNatural] = useState({ width: image.width, height: image.height });
  const [space, setSpace] = useState({ width: 0, height: 0 });
  const [zoom, setZoom] = useState(1);
  const zoomRef = useRef(1);
  const pendingAnchor = useRef<ZoomAnchor | null>(null);

  const anchorAt = useCallback((client?: Point): ZoomAnchor | null => {
    const viewport = viewportRef.current?.getBoundingClientRect();
    const bounds = imageRef.current?.getBoundingClientRect();
    if (!viewport || !bounds?.width || !bounds.height) return null;
    const point = client ?? { x: viewport.left + viewport.width / 2, y: viewport.top + viewport.height / 2 };
    return { imageX: clamp((point.x - bounds.left) / bounds.width, 0, 1), imageY: clamp((point.y - bounds.top) / bounds.height, 0, 1), client: point };
  }, []);

  const changeZoom = useCallback((value: number, anchor = anchorAt()) => {
    const next = clamp(value, MIN_ZOOM, MAX_ZOOM);
    if (zoomRef.current === next) return;
    pendingAnchor.current = anchor;
    zoomRef.current = next;
    setZoom(next);
  }, [anchorAt]);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const measure = () => {
      const bounds = viewport.getBoundingClientRect();
      setSpace(current => current.width === bounds.width && current.height === bounds.height ? current : { width: bounds.width, height: bounds.height });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const anchor = pendingAnchor.current;
    const viewport = viewportRef.current;
    const bounds = imageRef.current?.getBoundingClientRect();
    if (!anchor || !viewport || !bounds) return;
    pendingAnchor.current = null;
    viewport.scrollLeft += bounds.left + bounds.width * anchor.imageX - anchor.client.x;
    viewport.scrollTop += bounds.top + bounds.height * anchor.imageY - anchor.client.y;
  }, [zoom]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    let gesture: { zoom: number; distance: number; anchor: ZoomAnchor | null } | null = null;
    function start(event: TouchEvent) {
      if (event.touches.length !== 2) { gesture = null; return; }
      const { center, distance } = pinchGeometry(event.touches);
      gesture = distance > 0 ? { zoom: zoomRef.current, distance, anchor: anchorAt(center) } : null;
      if (gesture && event.cancelable) event.preventDefault();
    }
    function move(event: TouchEvent) {
      if (!gesture || event.touches.length !== 2) return;
      if (event.cancelable) event.preventDefault();
      const { center, distance } = pinchGeometry(event.touches);
      // Two fingers zoom the image; a single finger uses native scrolling.
      const next = clamp(gesture.zoom * distance / gesture.distance, MIN_ZOOM, MAX_ZOOM);
      changeZoom(next, gesture.anchor ? { ...gesture.anchor, client: center } : null);
    }
    function end() { gesture = null; }
    viewport.addEventListener("touchstart", start, { passive: false });
    viewport.addEventListener("touchmove", move, { passive: false });
    viewport.addEventListener("touchend", end);
    viewport.addEventListener("touchcancel", end);
    return () => {
      viewport.removeEventListener("touchstart", start);
      viewport.removeEventListener("touchmove", move);
      viewport.removeEventListener("touchend", end);
      viewport.removeEventListener("touchcancel", end);
    };
  }, [anchorAt, changeZoom]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus({ preventScroll: true });

    function handleKeyDown(event: KeyboardEvent) {
      const dialog = dialogRef.current;
      if (!dialog || !isTopmostModal(dialog) || event.defaultPrevented) return;
      if (event.key === "Tab") { containModalTab(event, dialog); return; }
      if (event.key === "Escape") { event.preventDefault(); onClose(); return; }
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "+" || event.key === "=") { event.preventDefault(); changeZoom(zoomRef.current + ZOOM_STEP); }
      if (event.key === "-") { event.preventDefault(); changeZoom(zoomRef.current - ZOOM_STEP); }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
      previousFocus?.focus({ preventScroll: true });
    };
  }, [changeZoom, onClose]);

  const fit = natural.width && natural.height && space.width && space.height
    ? Math.min(1, Math.max(1, space.width - 2 * GUTTER) / natural.width, Math.max(1, space.height - 2 * GUTTER) / natural.height)
    : 0;
  const width = natural.width * fit * zoom;
  const height = natural.height * fit * zoom;
  const iconButton = "min-h-11 min-w-11 text-white hover:bg-white/10 hover:text-white";
  const toggleZoom = () => changeZoom(zoomRef.current === DETAIL_ZOOM ? 1 : DETAIL_ZOOM);

  return (
    <div
      ref={dialogRef}
      className="fixed inset-0 z-[1400] flex min-w-0 flex-col bg-[#020711]/96 text-white"
      role="dialog"
      aria-modal="true"
      aria-label={copy("preview")}
      data-announcement-image-viewer
    >
      <div className="flex min-h-14 shrink-0 items-center justify-between gap-1 border-b border-white/10 px-2 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] sm:gap-3 sm:px-5">
        <p className="min-w-0 truncate text-sm font-bold text-slate-200">{image.alt || copy("fallback")}</p>
        <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
          <Button type="button" variant="ghost" size="icon" aria-label={copy("out")} disabled={zoom <= MIN_ZOOM} onClick={() => changeZoom(zoomRef.current - ZOOM_STEP)} className={iconButton}>
            <Minus className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button type="button" variant="ghost" data-announcement-zoom-toggle aria-label={zoom === DETAIL_ZOOM ? copy("fit") : copy("detail")} onClick={toggleZoom} className="min-h-11 min-w-12 px-1.5 text-xs font-black text-white hover:bg-white/10 hover:text-white">
            {Math.round(zoom * 100)}%
          </Button>
          <Button type="button" variant="ghost" size="icon" aria-label={copy("in")} disabled={zoom >= MAX_ZOOM} onClick={() => changeZoom(zoomRef.current + ZOOM_STEP)} className={iconButton}>
            <Plus className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button type="button" variant="ghost" size="icon" aria-label={copy("reset")} onClick={() => changeZoom(1)} className={iconButton}>
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button ref={closeRef} type="button" variant="ghost" size="icon" aria-label={copy("close")} onClick={onClose} className={iconButton}>
            <X className="h-5 w-5" aria-hidden="true" />
          </Button>
        </div>
      </div>
      <div ref={viewportRef} data-announcement-image-viewport tabIndex={0} role="region" aria-label={copy("preview")} className="min-h-0 flex-1 overflow-auto [touch-action:pan-x_pan-y] overscroll-contain" style={{ marginBottom: "env(safe-area-inset-bottom, 0px)" }}>
        <div className="flex min-h-full min-w-full items-center justify-center" style={{ width: width + 2 * GUTTER, height: height + 2 * GUTTER }}>
          {/* Native image is intentional: reuse the existing browser source without recompression or a new endpoint. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img ref={imageRef} src={image.src} alt={image.alt || copy("fallback")} draggable={false}
            onLoad={(event) => setNatural({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
            onDoubleClick={(event) => changeZoom(zoomRef.current === DETAIL_ZOOM ? 1 : DETAIL_ZOOM, anchorAt({ x: event.clientX, y: event.clientY }))}
            className="block shrink-0 select-none object-contain"
            // The responsive root caps ordinary media; this scroller must let zoomed media overflow.
            style={{ width, height, maxWidth: "none" }}
          />
        </div>
      </div>
    </div>
  );
}
