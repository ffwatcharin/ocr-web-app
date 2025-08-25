import { useState, useRef } from 'react';
import { transformToDisplayCoords as transformToDisplayCoordsUtil, transformToOriginalCoords as transformToOriginalCoordsUtil } from '../utils/labeling';

const useLabelEditor = ({ getScaleFactors, scrollToLabel }) => {
  const [mode, setMode] = useState('select');
  const [isDrawing, setIsDrawing] = useState(false);
  const [drawStartPoint, setDrawStartPoint] = useState({ x: 0, y: 0 });
  const [drawEndPoint, setDrawEndPoint] = useState({ x: 0, y: 0 });
  const [mousePosition, setMousePosition] = useState({ x: 0, y: 0 });
  const [showCrosshair, setShowCrosshair] = useState(false);
  const [resizing, setResizing] = useState(false);
  const [resizePoint, setResizePoint] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });

  const svgRef = useRef(null);

  const transformToDisplayCoords = (coords) => {
    const { scaleX, scaleY } = getScaleFactors();
    return transformToDisplayCoordsUtil(coords, scaleX, scaleY);
  };
  const transformToOriginalCoords = (coords) => {
    const { scaleX, scaleY } = getScaleFactors();
    return transformToOriginalCoordsUtil(coords, scaleX, scaleY);
  };

  const getMousePosition = (e) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  return {
    // state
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
    resizing,
    setResizing,
    resizePoint,
    setResizePoint,
    dragging,
    setDragging,
    dragStart,
    setDragStart,
    svgRef,
    // helpers
    getMousePosition,
    transformToDisplayCoords,
    transformToOriginalCoords,
  };
};

export default useLabelEditor;


