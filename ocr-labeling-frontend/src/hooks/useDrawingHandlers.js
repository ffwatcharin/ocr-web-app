import { useState, useEffect } from 'react';
import { transformToDisplayCoords as transformToDisplayCoordsUtil, transformToOriginalCoords as transformToOriginalCoordsUtil } from '../utils/labeling';

export const useDrawingHandlers = (imageMetadata, labels, setLabels, activeLabel, setActiveLabelWithZIndex, onAddLabel, scrollToLabel, imageRef) => {
  const [resizing, setResizing] = useState(false);
  const [resizePoint, setResizePoint] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });

  // Add global mouse up handler for resize/drag operations
  useEffect(() => {
    const handleGlobalMouseUp = () => {
      if (resizing) {
        setResizing(false);
        setResizePoint(null);
      }
      
      if (dragging) {
        setDragging(false);
      }
    };
    
    window.addEventListener('mouseup', handleGlobalMouseUp);
    
    return () => {
      window.removeEventListener('mouseup', handleGlobalMouseUp);
    };
  }, [resizing, dragging]);

  // Get scale factors with safety checks
  const getScaleFactors = () => {
    if (!imageMetadata || !imageMetadata.width || !imageMetadata.height || 
        !imageMetadata.displayWidth || !imageMetadata.displayHeight) {
      return { scaleX: 1, scaleY: 1 };
    }
    const scaleX = imageMetadata.displayWidth / imageMetadata.width;
    const scaleY = imageMetadata.displayHeight / imageMetadata.height;
    if (!isFinite(scaleX) || !isFinite(scaleY) || scaleX <= 0 || scaleY <= 0) {
      return { scaleX: 1, scaleY: 1 };
    }
    return { scaleX, scaleY };
  };

  // Transform coordinate helpers
  const transformToDisplayCoords = (coords) => {
    const { scaleX, scaleY } = getScaleFactors();
    return transformToDisplayCoordsUtil(coords, scaleX, scaleY);
  };

  const transformToOriginalCoords = (coords) => {
    const { scaleX, scaleY } = getScaleFactors();
    return transformToOriginalCoordsUtil(coords, scaleX, scaleY);
  };

  const getMousePosition = (e) => {
    if (!imageMetadata || !imageRef.current) return { x: 0, y: 0 };
    
    const rect = imageRef.current.getBoundingClientRect();
    const scaleX = imageMetadata.displayWidth / rect.width;
    const scaleY = imageMetadata.displayHeight / rect.height;
    
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY
    };
  };

  const handleResizeStart = (e, labelIndex, cornerType) => {
    e.stopPropagation();
    setActiveLabelWithZIndex(labelIndex);
    setResizing(true);
    setResizePoint(cornerType);
    scrollToLabel(labelIndex);
  };

  const handleResize = (e) => {
    if (!resizing || activeLabel === null || !resizePoint) return;
    
    const label = labels[activeLabel];
    if (!label || !label.coordinates || label.coordinates.length < 8) return;
    
    const position = getMousePosition(e);
    const displayCoords = transformToDisplayCoords([...label.coordinates]);
    
    const xCoords = [displayCoords[0], displayCoords[2], displayCoords[4], displayCoords[6]];
    const yCoords = [displayCoords[1], displayCoords[3], displayCoords[5], displayCoords[7]];
    
    const minX = Math.min(...xCoords);
    const minY = Math.min(...yCoords);
    const maxX = Math.max(...xCoords);
    const maxY = Math.max(...yCoords);
    
    let newMinX = minX;
    let newMinY = minY;
    let newMaxX = maxX;
    let newMaxY = maxY;
    
    switch (resizePoint) {
      case 'topLeft':
        newMinX = position.x;
        newMinY = position.y;
        break;
      case 'topRight':
        newMaxX = position.x;
        newMinY = position.y;
        break;
      case 'bottomRight':
        newMaxX = position.x;
        newMaxY = position.y;
        break;
      case 'bottomLeft':
        newMinX = position.x;
        newMaxY = position.y;
        break;
    }
    
    const updatedCoords = [
      newMinX, newMinY,
      newMaxX, newMinY,
      newMaxX, newMaxY,
      newMinX, newMaxY
    ];
    
    const originalUpdatedCoords = transformToOriginalCoords(updatedCoords);
    
    const updatedLabels = [...labels];
    updatedLabels[activeLabel] = {
      ...label,
      coordinates: originalUpdatedCoords.map(c => Math.round(c))
    };
    
    setLabels(updatedLabels);
  };

  const handleDragStart = (e, labelIndex) => {
    e.stopPropagation();
    setActiveLabelWithZIndex(labelIndex);
    setDragging(true);
    setDragStart(getMousePosition(e));
    scrollToLabel(labelIndex);
  };

  const handleDrag = (e) => {
    if (!dragging || activeLabel === null) return;
    
    const label = labels[activeLabel];
    if (!label || !label.coordinates) return;
    
    const currentPos = getMousePosition(e);
    const deltaX = currentPos.x - dragStart.x;
    const deltaY = currentPos.y - dragStart.y;
    
    const displayCoords = transformToDisplayCoords([...label.coordinates]);
    
    const updatedDisplayCoords = [];
    for (let i = 0; i < displayCoords.length; i += 2) {
      updatedDisplayCoords.push(displayCoords[i] + deltaX);
      updatedDisplayCoords.push(displayCoords[i + 1] + deltaY);
    }
    
    const originalUpdatedCoords = transformToOriginalCoords(updatedDisplayCoords);
    
    const updatedLabels = [...labels];
    updatedLabels[activeLabel] = {
      ...label,
      coordinates: originalUpdatedCoords.map(c => Math.round(c))
    };
    
    setLabels(updatedLabels);
    setDragStart(currentPos);
  };

  const finishRectangleDrawing = (drawStartPoint, drawEndPoint, getDistinctColor, setMode) => {
    const width = Math.abs(drawEndPoint.x - drawStartPoint.x);
    const height = Math.abs(drawEndPoint.y - drawStartPoint.y);
    
    if (width < 10 || height < 10) {
      return;
    }
    
    const left = Math.min(drawStartPoint.x, drawEndPoint.x);
    const top = Math.min(drawStartPoint.y, drawEndPoint.y);
    const right = Math.max(drawStartPoint.x, drawEndPoint.x);
    const bottom = Math.max(drawStartPoint.y, drawEndPoint.y);
    
    const displayCoords = [
      left, top,
      right, top,
      right, bottom,
      left, bottom
    ];
    
    const originalCoords = transformToOriginalCoords(displayCoords);
    
    setTimeout(() => {
      const text = prompt('Enter text for label:');
      if (text) {
        const label = {
          coordinates: originalCoords.map(c => Math.round(c)),
          text,
          type: 'rect',
          source: 'manual'
        };
        
        onAddLabel(label);
        setMode('select');
      }
    }, 100);
  };

  const handleSvgBackgroundClick = (e, svgRef) => {
    if (e.target === svgRef.current) {
      setActiveLabelWithZIndex(null);
    }
  };

  return {
    resizing,
    dragging,
    getMousePosition,
    transformToDisplayCoords,
    transformToOriginalCoords,
    handleResizeStart,
    handleResize,
    handleDragStart,
    handleDrag,
    finishRectangleDrawing,
    handleSvgBackgroundClick
  };
};
