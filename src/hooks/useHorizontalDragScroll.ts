import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from "react";

const INTERACTIVE_SELECTOR =
  'button, input, select, option, textarea, a, label, [data-drag-handle="true"], [draggable="true"]';

/**
 * Habilita rolagem horizontal por arraste com o mouse (desktop) enquanto
 * preserva a navegação por toque (mobile) com a classe `.flowchart-scroll`.
 */
export function useHorizontalDragScroll<T extends HTMLElement = HTMLDivElement>() {
  const scrollRef = useRef<T | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const dragInfoRef = useRef({
    ativo: false,
    startX: 0,
    startScrollLeft: 0,
    arrastou: false,
  });

  useEffect(() => {
    if (!isDragging) {
      return;
    }

    const handleMouseMove = (event: MouseEvent) => {
      const container = scrollRef.current;
      if (!container || !dragInfoRef.current.ativo) return;
      const dx = event.clientX - dragInfoRef.current.startX;
      if (Math.abs(dx) > 5) {
        dragInfoRef.current.arrastou = true;
      }
      container.scrollLeft = dragInfoRef.current.startScrollLeft - dx;
    };

    const handleMouseUp = () => {
      dragInfoRef.current.ativo = false;
      setIsDragging(false);
      // Limpa após o ciclo de click caso o mouseup ocorra fora do elemento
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
      event.target.closest(INTERACTIVE_SELECTOR)
    ) {
      return;
    }
    const container = scrollRef.current;
    if (!container) return;
    dragInfoRef.current = {
      ativo: true,
      startX: event.clientX,
      startScrollLeft: container.scrollLeft,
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
