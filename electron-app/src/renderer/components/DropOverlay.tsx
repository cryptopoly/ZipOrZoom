import React, { useEffect, useRef, useState } from 'react';

interface DropOverlayProps {
  /** What a drop will do, shown while files hover over the window. */
  label: string;
  onDropPaths: (paths: string[]) => void;
}

const INTERNAL_TYPE = 'application/x-ziporzoom-entries';

function isExternalFileDrag(event: DragEvent): boolean {
  const types = Array.from(event.dataTransfer?.types ?? []);
  return types.includes('Files') && !types.includes(INTERNAL_TYPE);
}

/** Window-wide drop target with a visible drag-over state. */
export const DropOverlay: React.FC<DropOverlayProps> = ({ label, onDropPaths }) => {
  const [active, setActive] = useState(false);
  const depth = useRef(0);
  const onDropRef = useRef(onDropPaths);
  onDropRef.current = onDropPaths;

  useEffect(() => {
    const onDragEnter = (event: DragEvent) => {
      if (!isExternalFileDrag(event)) return;
      event.preventDefault();
      depth.current += 1;
      setActive(true);
    };
    const onDragOver = (event: DragEvent) => {
      if (!isExternalFileDrag(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    };
    const onDragLeave = (event: DragEvent) => {
      if (!isExternalFileDrag(event)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (depth.current === 0) setActive(false);
    };
    const onDrop = (event: DragEvent) => {
      depth.current = 0;
      setActive(false);
      if (!isExternalFileDrag(event)) return;
      event.preventDefault();
      const paths = Array.from(event.dataTransfer?.files ?? [])
        .map((file) => window.api.getPathForFile(file))
        .filter(Boolean);
      if (paths.length > 0) onDropRef.current(paths);
    };
    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, []);

  if (!active) return null;
  return (
    <div className="drop-overlay" aria-hidden="true">
      <div className="drop-overlay-card">
        <div className="drop-overlay-icon">{'⬇'}</div>
        <div>{label}</div>
      </div>
    </div>
  );
};
