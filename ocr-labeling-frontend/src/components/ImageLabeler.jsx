import { useState, useEffect, useRef } from 'react';
import ModeButtons from './ModeButtons';
import CraftPanel from './CraftPanel';
import LabelsSidebar from './LabelsSidebar';
import ImageHeader from './ImageHeader';
import {
  formatCoordinates as formatCoordinatesUtil,
  getRectFromCorners as getRectFromCornersUtil,
  findOverlappingLabels,
  getLabelsWithOverlaps
} from '../utils/labeling';
import useLabelEditor from '../hooks/useLabelEditor';
import useLabelerHotkeys from '../hooks/useLabelerHotkeys';
import { useImageProcessing } from '../hooks/useImageProcessing';
import { useLabelManagement } from '../hooks/useLabelManagement';
import { useCraftDetection } from '../hooks/useCraftDetection';
import { useFileOperations } from '../hooks/useFileOperations';
import { useDrawingHandlers } from '../hooks/useDrawingHandlers';

const ImageLabeler = ({ imagePath, processedResult }) => {
  const [message, setMessage] = useState(null);
  const canvasRef = useRef(null);
  const labelListRef = useRef(null);
  const [overlaps, setOverlaps] = useState([]);
  const [labelsWithOverlaps, setLabelsWithOverlaps] = useState([]);
  
  // Custom hooks
  const {
    loading,
    image,
    imageMetadata,
    originalFilename,
    imageRef,
    containerRef,
    updateImageMetadata,
    loadImageAndLabels,
    processEasyOCRResults
  } = useImageProcessing(imagePath, processedResult);
  
  const {
    labels,
    setLabels,
    activeLabel,
    setActiveLabel,
    setActiveLabelWithZIndex,
    labelVisibility,
    setLabelVisibility,
    COLORS,
    getDistinctColor,
    resetColorSelection,
    addLabel,
    updateLabelText,
    deleteLabel,
    deleteAllLabels,
    toggleLabelVisibility,
    showAllLabels,
    hideAllLabels,
    toggleAllLabels,
    initializeLabels,
    bringToFront
  } = useLabelManagement();
  
  const {
    craftStatus,
    craftProcessing,
    showCraftPanel,
    setShowCraftPanel,
    selectedCraftModel,
    setSelectedCraftModel,
    craftConfig,
    setCraftConfig,
    referenceDetection,
    setReferenceDetection,
    showReference,
    referenceLabels,
    loadCraftStatus,
    runCraftDetection,
    toggleReferenceDisplay,
    clearReferenceDetection,
    createReferenceLabels
  } = useCraftDetection();
  
  const {
    snapping,
    importing,
    fileInputRef,
    getBaseFileName,
    snapBoundingBox,
    snapAllBoundingBoxes,
    exportLabelsAsTxt,
    handleImportClick,
    importLabelsFromTxt
  } = useFileOperations();
  
  const {
    mode,
    setMode,
    isDrawing,
    setIsDrawing,
    drawStartPoint,
    setDrawStartPoint,
    drawEndPoint,
    setDrawEndPoint,
    mousePosition,
    setMousePosition,
    showCrosshair,
    setShowCrosshair,
    svgRef,
  } = useLabelEditor({
    getScaleFactors: () => {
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
    },
    scrollToLabel: (labelIndex) => {
      // Disabled auto-scroll - user will scroll manually
    },
  });
  
  const {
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
  } = useDrawingHandlers(imageMetadata, labels, setLabels, activeLabel, setActiveLabelWithZIndex, addLabel, (labelIndex) => {
    // Disabled auto-scroll - user will scroll manually
  }, imageRef);
  
  // Register hotkeys
  useLabelerHotkeys({
    labels,
    labelVisibility,
    craftStatus,
    craftProcessing,
    setMode,
    setIsDrawing,
    setShowCrosshair,
    toggleAllLabels,
    runCraftDetection: () => runCraftDetection(imagePath, (detections) => {
        resetColorSelection();
      const craftLabels = detections.map((detection, index) => ({
        coordinates: detection.bbox || detection.coordinates,
            text: detection.text || `CRAFT_${index + 1}`,
            type: 'rect',
        source: 'craft'
      }));
      initializeLabels(craftLabels);
      createReferenceLabels(craftLabels);
    }, setMessage),
    setActiveLabelWithZIndex,
  });
  
  // Main image and label loading logic
  useEffect(() => {
    if (imagePath) {
      resetColorSelection();
      
      if (processedResult) {
        const detections = processEasyOCRResults(processedResult);
        initializeLabels(detections, 'easyocr');
        createReferenceLabels(detections);
      } else {
        if (craftStatus?.model_loaded) {
          const useCraft = window.confirm(
            'CRAFT model is available! Would you like to use CRAFT detection instead of EasyOCR?\n\n' +
            'CRAFT: Custom trained model for text detection\n' +
            'EasyOCR: General purpose OCR with text recognition\n\n' +
            'Click OK for CRAFT or Cancel for EasyOCR'
          );
          
          if (useCraft) {
            runCraftDetection(imagePath, (detections) => {
              resetColorSelection();
              const craftLabels = detections.map((detection, index) => ({
                coordinates: detection.bbox || detection.coordinates,
                text: detection.text || `CRAFT_${index + 1}`,
                type: 'rect',
                source: 'craft'
              }));
              initializeLabels(craftLabels);
              createReferenceLabels(craftLabels);
            }, setMessage);
            return;
          }
        }
        
        loadImageAndLabels((detections, source = 'easyocr') => {
          initializeLabels(detections, source);
          createReferenceLabels(detections);
        });
      }
    }
  }, [imagePath, processedResult, craftStatus]);

  // Calculate overlaps when labels change
  useEffect(() => {
    if (labels.length > 0) {
      const detectedOverlaps = findOverlappingLabels(labels, 0);
      const overlappingLabels = getLabelsWithOverlaps(labels, 0);
      
      setOverlaps(detectedOverlaps);
      setLabelsWithOverlaps(overlappingLabels);
    } else {
      setOverlaps([]);
      setLabelsWithOverlaps([]);
    }
  }, [labels]);

  // Prevent accidental page refresh
  useEffect(() => {
    const handleBeforeUnload = (e) => {
      if (labels.length > 0) {
        e.preventDefault();
        e.returnValue = '';
        return 'You have unsaved label data. If you leave this page, the data will be lost.';
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [labels.length]); 
  
  const handleSvgMouseDown = (e) => {
    if (mode !== 'rect') return;
    const position = getMousePosition(e);
    setIsDrawing(true);
    setDrawStartPoint(position);
    setDrawEndPoint(position);
  };
  
  const handleSvgMouseMove = (e) => {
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
  
  const handleSvgMouseEnter = () => {
    if (mode === 'rect') {
      setShowCrosshair(true);
    }
  };
  
  const handleSvgMouseLeave = () => {
    setShowCrosshair(false);
  };
  
  const handleSvgMouseUp = (e) => {
    if (mode !== 'rect' || !isDrawing) return;
    
    setIsDrawing(false);
    const endPos = getMousePosition(e);
    finishRectangleDrawing(drawStartPoint, endPos, getDistinctColor, setMode);
  };

  // Re-exported utils for local JSX usage
  const formatCoordinates = formatCoordinatesUtil;
  const getRectFromCorners = getRectFromCornersUtil;

  // Wrapper functions for file operations
  const handleSnapBoundingBox = (labelIndex) => {
    const label = labels[labelIndex];
    const baseFileName = () => getBaseFileName(originalFilename, processedResult, image);
    snapBoundingBox(labelIndex, label, image, imageMetadata, setMessage, baseFileName);
  };

  const handleSnapAllBoundingBoxes = () => {
    const baseFileName = () => getBaseFileName(originalFilename, processedResult, image);
    snapAllBoundingBoxes(labels, image, imageMetadata, setMessage, baseFileName);
  };

  const handleExportLabelsAsTxt = () => {
    const baseFileName = () => getBaseFileName(originalFilename, processedResult, image);
    exportLabelsAsTxt(labels, setMessage, baseFileName);
  };

  const handleImportLabelsFromTxt = (event) => {
    importLabelsFromTxt(event, (importedLabels) => {
      resetColorSelection();
      const coloredLabels = importedLabels.map((label, index) => ({
      ...label,
        color: COLORS[index % COLORS.length]
      }));
      initializeLabels(coloredLabels, 'imported');
    }, setMessage, resetColorSelection);
  };

  const handleDeleteAllLabels = () => {
    if (labels.length === 0) {
      setMessage({ type: 'error', text: 'No labels to delete' });
      return;
    }
    
    const confirmDelete = window.confirm(
      `Are you sure you want to delete all ${labels.length} labels? This action cannot be undone.`
    );
    
    if (confirmDelete) {
      deleteAllLabels();
      setMessage({ type: 'success', text: 'All labels deleted successfully' });
      
      setTimeout(() => {
        setMessage(null);
      }, 3000);
    }
  };
  
  const handleClearReferenceDetection = () => {
    clearReferenceDetection();
    setMessage({ type: 'info', text: 'Reference detection cleared' });
    setTimeout(() => setMessage(null), 3000);
  };
  
  return (
    <div>
      <ImageHeader
        originalFilename={originalFilename}
        message={message}
        isMac={navigator.platform.toUpperCase().indexOf('MAC') >= 0}
        snapping={snapping}
        image={image}
        labels={labels}
        onSnapAll={handleSnapAllBoundingBoxes}
        onExportTxt={handleExportLabelsAsTxt}
        onImportClick={handleImportClick}
        importing={importing}
        fileInputRef={fileInputRef}
        onImportChange={handleImportLabelsFromTxt}
      />
      
      {loading ? (
        <div className="flex justify-center items-center h-64">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
        </div>
      ) : image ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2">
            <div className="bg-white p-4 rounded shadow">
              <ModeButtons
                mode={mode}
                setMode={setMode}
                setIsDrawing={setIsDrawing}
                setShowCrosshair={setShowCrosshair}
                showCraftPanel={showCraftPanel}
                setShowCraftPanel={setShowCraftPanel}
                craftStatus={craftStatus}
              />
              <CraftPanel
                showCraftPanel={showCraftPanel}
                setShowCraftPanel={setShowCraftPanel}
                craftStatus={craftStatus}
                craftConfig={craftConfig}
                setCraftConfig={setCraftConfig}
                runCraftDetection={() => runCraftDetection(imagePath, (detections) => {
                  resetColorSelection();
                  const craftLabels = detections.map((detection, index) => ({
                    coordinates: detection.bbox || detection.coordinates,
                    text: detection.text || `CRAFT_${index + 1}`,
                    type: 'rect',
                    source: 'craft'
                  }));
                  initializeLabels(craftLabels);
                  createReferenceLabels(craftLabels);
                }, setMessage)}
                craftProcessing={craftProcessing}
                loadCraftStatus={loadCraftStatus}
                imagePath={imagePath}
                referenceDetection={referenceDetection}
                showReference={showReference}
                toggleReferenceDisplay={toggleReferenceDisplay}
                clearReferenceDetection={handleClearReferenceDetection}
              />
              <div className="relative" ref={containerRef}>
                <img 
                  src={image.src} 
                  alt="Image to label" 
                  className="max-w-full block"
                  ref={imageRef}
                  onLoad={updateImageMetadata}
                  style={{ 
                    width: '100%', 
                    height: 'auto',
                    display: 'block'
                  }}
                />
                
                {/* SVG Overlay for drawing and annotations */}
                <svg 
                  ref={svgRef}
                  className={`absolute top-0 left-0 w-full h-full ${
                    mode === 'rect' ? 'cursor-none' : 'cursor-default'
                  }`}
                  style={{
                    width: '100%',
                    height: '100%',
                    pointerEvents: 'auto'
                  }}
                  onClick={(e) => handleSvgBackgroundClick(e, svgRef)}
                  onMouseDown={mode === 'rect' ? handleSvgMouseDown : undefined}
                  onMouseMove={handleSvgMouseMove}
                  onMouseUp={mode === 'rect' ? handleSvgMouseUp : undefined}
                  onMouseEnter={handleSvgMouseEnter}
                  onMouseLeave={handleSvgMouseLeave}
                  preserveAspectRatio="none"
                  viewBox={imageMetadata ? `0 0 ${imageMetadata.displayWidth} ${imageMetadata.displayHeight}` : "0 0 100 100"}
                >
                  {/* Crosshair Lines */}
                  {showCrosshair && mode === 'rect' && !isDrawing && !resizing && !dragging && imageMetadata && (
                    <g className="crosshair" style={{ pointerEvents: 'none' }}>
                      {/* Vertical line */}
                      <line
                        x1={mousePosition.x}
                        y1={0}
                        x2={mousePosition.x}
                        y2={imageMetadata.displayHeight}
                        stroke="#FFFFFF"
                        strokeWidth={2}
                        opacity={0.9}
                      />
                      {/* Horizontal line */}
                      <line
                        x1={0}
                        y1={mousePosition.y}
                        x2={imageMetadata.displayWidth}
                        y2={mousePosition.y}
                        stroke="#FFFFFF"
                        strokeWidth={2}
                        opacity={0.9}
                      />
                      {/* Center dot */}
                      <circle
                        cx={mousePosition.x}
                        cy={mousePosition.y}
                        r={3}
                        fill="#FFFFFF"
                        opacity={0.9}
                      />
                    </g>
                  )}
                  
                  {/* Reference labels: rectangles (shown when showReference is true) */}
                  {showReference && referenceLabels.map((label, index) => {
                    if (!label.coordinates || label.coordinates.length < 4) return null;
                    
                    const displayCoords = transformToDisplayCoords(label.coordinates);
                    const { x, y, width, height } = getRectFromCorners(displayCoords);
                    
                    return (
                      <g key={`ref-${index}`}>
                        <rect
                          x={x}
                          y={y}
                          width={width}
                          height={height}
                          fill={`${label.color}30`}
                          stroke={label.color}
                          strokeWidth={1.5}
                          strokeDasharray="8,4"
                          style={{ 
                            pointerEvents: 'none',
                            opacity: 1.0
                          }}
                        />
                      </g>
                    );
                  })}
                  
                  {/* Existing labels: rectangles - sorted by z-index */}
                  {labels
                    .map((label, index) => ({ label, index }))
                    .sort((a, b) => (a.label.zIndex || 0) - (b.label.zIndex || 0))
                    .map(({ label, index }) => {
                    // Check if this specific label should be visible
                    const isLabelVisible = labelVisibility[index] !== false; // Default to true if not set
                    const hasOverlap = labelsWithOverlaps.includes(index);
                    
                    if (!label.coordinates || label.coordinates.length < 4 || !isLabelVisible) return null;
                    
                    const displayCoords = transformToDisplayCoords(label.coordinates);
                    let color = label.color || '#FF0000';
                    const { x, y, width, height } = getRectFromCorners(displayCoords);

                    return (
                      <g key={index}>
                        <rect
                          x={x}
                          y={y}
                          width={width}
                          height={height}
                          fill={hasOverlap ? `${color}60` : `${color}40`}
                          stroke={activeLabel === index ? '#00FF00' : hasOverlap ? '#FF6B35' : color}
                          strokeWidth={activeLabel === index ? 2.5 : hasOverlap ? 3 : 2}
                          strokeDasharray={activeLabel === index ? '5,3' : hasOverlap ? '8,4' : '0'}
                          style={{ 
                            cursor: 'move',
                            filter: activeLabel === index ? 'drop-shadow(0 0 6px rgba(0,255,0,0.6))' : 
                                   hasOverlap ? 'drop-shadow(0 0 6px rgba(255,107,53,0.8))' : 
                                   `drop-shadow(0 0 3px ${color}80)`
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveLabelWithZIndex(index);
                            // Disabled auto-scroll - user will scroll manually
                          }}
                          onMouseDown={(e) => handleDragStart(e, index)}
                        />
                        
                        
                        {/* Resize handles (shown only for active label) */}
                        {activeLabel === index && (
                          <>
                            {/* Top left */}
                            <circle 
                              cx={x} 
                              cy={y} 
                              r={3} 
                              fill="white" 
                              stroke="#1E40AF" 
                              strokeWidth={1.5}
                              style={{ cursor: 'nw-resize' }}
                              onMouseDown={(e) => handleResizeStart(e, index, 'topLeft')}
                            />
                            
                            {/* Top right */}
                            <circle 
                              cx={x + width} 
                              cy={y} 
                              r={3} 
                              fill="white" 
                              stroke="#1E40AF" 
                              strokeWidth={1.5}
                              style={{ cursor: 'ne-resize' }}
                              onMouseDown={(e) => handleResizeStart(e, index, 'topRight')}
                            />
                            
                            {/* Bottom right */}
                            <circle 
                              cx={x + width} 
                              cy={y + height} 
                              r={3} 
                              fill="white" 
                              stroke="#1E40AF" 
                              strokeWidth={1.5}
                              style={{ cursor: 'se-resize' }}
                              onMouseDown={(e) => handleResizeStart(e, index, 'bottomRight')}
                            />
                            
                            {/* Bottom left */}
                            <circle 
                              cx={x} 
                              cy={y + height} 
                              r={3} 
                              fill="white" 
                              stroke="#1E40AF" 
                              strokeWidth={1.5}
                              style={{ cursor: 'sw-resize' }}
                              onMouseDown={(e) => handleResizeStart(e, index, 'bottomLeft')}
                            />
                          </>
                        )}
                      </g>
                    );
                  })}
                  
                  {/* Currently drawing rectangle */}
                  {mode === 'rect' && isDrawing && (
                    <rect
                      x={Math.min(drawStartPoint.x, drawEndPoint.x)}
                      y={Math.min(drawStartPoint.y, drawEndPoint.y)}
                      width={Math.abs(drawEndPoint.x - drawStartPoint.x)}
                      height={Math.abs(drawEndPoint.y - drawStartPoint.y)}
                      fill="rgba(255, 0, 0, 0.2)"
                      stroke="#DC2626"
                      strokeWidth={3}
                    />
                  )}
                </svg>
              </div>
            </div>
          </div>
          <div className="md:col-span-1">
            <LabelsSidebar
              labels={labels}
              activeLabel={activeLabel}
              setActiveLabel={setActiveLabelWithZIndex}
              labelVisibility={labelVisibility}
              toggleLabelVisibility={toggleLabelVisibility}
              snapBoundingBox={handleSnapBoundingBox}
              snapping={snapping}
              deleteLabel={deleteLabel}
              updateLabelText={updateLabelText}
              formatCoordinates={formatCoordinates}
              showAllLabels={showAllLabels}
              hideAllLabels={hideAllLabels}
              deleteAllLabels={handleDeleteAllLabels}
              labelListRef={labelListRef}
              COLORS={COLORS}
              craftModelInfo={selectedCraftModel}
            />
          </div>
        </div>
      ) : (
        <div className="flex justify-center items-center h-64 bg-gray-100 rounded">
          <p className="text-gray-500">Select an image to label</p>
        </div>
      )}
      
      {/* Hidden canvas for image processing */}
      <canvas ref={canvasRef} style={{ display: 'none' }} />
    </div>
  );
};

export default ImageLabeler;
