import React, { useCallback, useRef, useEffect } from 'react';

interface ResizeHandleProps {
  onResize: (width: number) => void;
}

export default function ResizeHandle({ onResize }: ResizeHandleProps) {
  const isDragging = useRef(false);
  const startX = useRef(0);
  const startWidth = useRef(0);

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    isDragging.current = true;
    startX.current = e.clientX;
    const sidebar = document.querySelector('.sidebar-panel') as HTMLElement;
    startWidth.current = sidebar?.offsetWidth || 220;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    e.preventDefault();
  }, []);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDragging.current) return;
      const delta = e.clientX - startX.current;
      const newWidth = Math.min(400, Math.max(120, startWidth.current + delta));
      onResize(newWidth);
    };

    const handleMouseUp = () => {
      if (!isDragging.current) return;
      isDragging.current = false;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [onResize]);

  return (
    <div
      onMouseDown={handleMouseDown}
      style={{
        width: '4px',
        cursor: 'col-resize',
        background: 'transparent',
        transition: 'background 0.2s',
        flexShrink: 0,
      }}
      onMouseEnter={(e) => (e.currentTarget.style.background = '#1677ff')}
      onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
    />
  );
}
