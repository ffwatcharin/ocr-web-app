import { useEffect } from 'react';

const useLabelerHotkeys = ({
  labels,
  labelVisibility,
  craftStatus,
  craftProcessing,
  setMode,
  setIsDrawing,
  setShowCrosshair,
  toggleAllLabels,
  runCraftDetection,
  setActiveLabelWithZIndex,
}) => {
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

      const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
      const modifierKey = isMac ? e.metaKey : e.ctrlKey;

      if (modifierKey && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        e.stopPropagation();
        setMode('rect');
        setIsDrawing(false);
        setShowCrosshair(true);
        return;
      }

      if (modifierKey && e.key.toLowerCase() === 'h') {
        e.preventDefault();
        e.stopPropagation();
        toggleAllLabels();
        return;
      }

      if (modifierKey && e.key.toLowerCase() === 'r') {
        e.preventDefault();
        e.stopPropagation();
        if (craftStatus?.model_loaded && !craftProcessing) {
          runCraftDetection();
        }
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setMode('select');
        setIsDrawing(false);
        setActiveLabelWithZIndex(null);
        return;
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [labels.length, labelVisibility, craftStatus, craftProcessing, setMode, setIsDrawing, setShowCrosshair, toggleAllLabels, runCraftDetection, setActiveLabelWithZIndex]);
};

export default useLabelerHotkeys;


