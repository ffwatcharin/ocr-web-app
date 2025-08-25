// Drawing and interaction handlers for labeler component

// Handle SVG mouse down for drawing
export const handleSvgMouseDown = (mode, getMousePosition, setIsDrawing, setDrawStartPoint, setDrawEndPoint, e) => {
  if (mode !== 'rect') return;
  
  const position = getMousePosition(e);
  setIsDrawing(true);
  setDrawStartPoint(position);
  setDrawEndPoint(position);
};

// Handle SVG mouse move
export const handleSvgMouseMove = (mode, isDrawing, resizing, activeLabel, dragging, getMousePosition, setMousePosition, setDrawEndPoint, handleResize, handleDrag, e) => {
  if (mode === 'rect') {
    const position = getMousePosition(e);
    setMousePosition(position);
  }
  
  if (mode === 'rect' && isDrawing) {
    setDrawEndPoint(getMousePosition(e));
  } else if (resizing && activeLabel !== null) {
    handleResize(e);
  } else if (dragging && activeLabel !== null) {
    handleDrag(e);
  }
};

// Handle SVG mouse enter for crosshair
export const handleSvgMouseEnter = (mode, setShowCrosshair) => {
  if (mode === 'rect') {
    setShowCrosshair(true);
  }
};

// Handle SVG mouse leave for crosshair
export const handleSvgMouseLeave = (setShowCrosshair) => {
  setShowCrosshair(false);
};

// Handle SVG mouse up for drawing completion
export const handleSvgMouseUp = (mode, isDrawing, getMousePosition, drawStartPoint, setIsDrawing, setMode, labels, setLabels, setLabelVisibility, transformToOriginalCoords, e) => {
  if (mode !== 'rect' || !isDrawing) return;
  
  setIsDrawing(false);
  const endPos = getMousePosition(e);
  
  const width = Math.abs(endPos.x - drawStartPoint.x);
  const height = Math.abs(endPos.y - drawStartPoint.y);
  
  if (width < 10 || height < 10) return;
  
  const left = Math.min(drawStartPoint.x, endPos.x);
  const top = Math.min(drawStartPoint.y, endPos.y);
  const right = Math.max(drawStartPoint.x, endPos.x);
  const bottom = Math.max(drawStartPoint.y, endPos.y);
  
  const displayCoords = [left, top, right, top, right, bottom, left, bottom];
  const originalCoords = transformToOriginalCoords(displayCoords);
  
  setTimeout(() => {
    const text = prompt('Enter text for label:');
    if (text) {
      const newLabels = [
        ...labels, 
        { 
          coordinates: originalCoords.map(c => Math.round(c)), 
          text, type: 'rect', source: 'manual'
        }
      ];
      setLabels(newLabels);
      
      setLabelVisibility(prev => ({
        ...prev,
        [newLabels.length - 1]: true
      }));
      
      setMode('select');
    }
  }, 100);
};

// Handle SVG background click for deselection
export const handleSvgBackgroundClick = (svgRef, setActiveLabel, e) => {
  if (e.target === svgRef.current) {
    setActiveLabel(null);
  }
};

// Handle resize start
export const handleResizeStart = (setActiveLabel, setResizing, setResizePoint, setShowCrosshair, scrollToLabel, e, labelIndex, cornerType) => {
  e.stopPropagation();
  setActiveLabel(labelIndex);
  setResizing(true);
  setResizePoint(cornerType);
  setShowCrosshair(false);
  scrollToLabel(labelIndex);
};

// Handle resize operation
export const handleResize = (resizing, activeLabel, resizePoint, labels, getMousePosition, transformToDisplayCoords, transformToOriginalCoords, setLabels, e) => {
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
  
  let newMinX = minX, newMinY = minY, newMaxX = maxX, newMaxY = maxY;
  
  switch (resizePoint) {
    case 'topLeft':
      newMinX = position.x; newMinY = position.y; break;
    case 'topRight':
      newMaxX = position.x; newMinY = position.y; break;
    case 'bottomRight':
      newMaxX = position.x; newMaxY = position.y; break;
    case 'bottomLeft':
      newMinX = position.x; newMaxY = position.y; break;
  }
  
  const updatedCoords = [newMinX, newMinY, newMaxX, newMinY, newMaxX, newMaxY, newMinX, newMaxY];
  const originalUpdatedCoords = transformToOriginalCoords(updatedCoords);
  
  const updatedLabels = [...labels];
  updatedLabels[activeLabel] = {
    ...label,
    coordinates: originalUpdatedCoords.map(c => Math.round(c))
  };
  
  setLabels(updatedLabels);
};

// Handle drag start
export const handleDragStart = (setActiveLabel, setDragging, getMousePosition, setDragStart, setShowCrosshair, scrollToLabel, e, labelIndex) => {
  e.stopPropagation();
  setActiveLabel(labelIndex);
  setDragging(true);
  setDragStart(getMousePosition(e));
  setShowCrosshair(false);
  scrollToLabel(labelIndex);
};

// Handle drag operation
export const handleDrag = (dragging, activeLabel, labels, dragStart, getMousePosition, transformToDisplayCoords, transformToOriginalCoords, setLabels, setDragStart, e) => {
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
