import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from "react";

const TEXT_INPUT_SELECTOR = "input, select, option, textarea, a";

/**
 * Habilita rolagem vertical por arraste com o mouse (desktop) enquanto
 * preserva o toque nativo (mobile) e os cliques normais em botões/cards.
 */
export function useVerticalDragScroll<T extends HTMLElement = HTMLDivElement>() {
  const scrollRef = useRef<T | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const dragInfoRef = useRef({
    ativo: false,
    startY: 0,
    startScrollTop: 0,
    arrastou: false,
  });

  useEffect(() => {
    if (!isDragging) {
      return;
    }

    const handleMouseMove = (event: MouseEvent) => {
      const container = scrollRef.current;
      if (!container || !dragInfoRef.current.ativo) return;
      const dy = event.clientY - dragInfoRef.current.startY;
      if (Math.abs(dy) > 6) {
        dragInfoRef.current.arrastou = true;
      }
      container.scrollTop = dragInfoRef.current.startScrollTop - dy;
    };

    const handleMouseUp = () => {
      dragInfoRef.current.ativo = false;
      setIsDragging(false);
      setTimeout(() => {
        dragInfoRef.current.arrastou = false;
      }, 40);
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [isDragging]);

  const onMouseDown = useCallback((event: ReactMouseEvent<T>) => {
    if (event.button !== 0) return;
    if (
      event.target instanceof Element &&
      event.target.closest(TEXT_INPUT_SELECTOR)
    ) {
      return;
    }
    const container = scrollRef.current;
    if (!container) return;
    dragInfoRef.current = {
      ativo: true,
      startY: event.clientY,
      startScrollTop: container.scrollTop,
      arrastou: false,
    };
    setIsDragging(true);
  }, []);

  const onClickCapture = useCallback((event: ReactMouseEvent<T>) => {
    if (dragInfoRef.current.arrastou) {
      event.stopPropagation();
      event.preventDefault();
      dragInfoRef.current.arrastou = false;
    }
  }, []);

  return {
    scrollRef,
    isDragging,
    dragHandlers: {
      onMouseDown,
      onClickCapture,
    },
  };
}
