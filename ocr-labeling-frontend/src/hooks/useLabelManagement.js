import { useState } from 'react';

export const useLabelManagement = () => {
  const [labels, setLabels] = useState([]);
  const [activeLabel, setActiveLabel] = useState(null);
  const [labelVisibility, setLabelVisibility] = useState({});
  const [zIndexCounter, setZIndexCounter] = useState(0);

  // Color palette for distinct label colors
  const COLORS = [
    '#FF1744', '#00E676', '#2196F3', '#FF9800', '#E91E63', '#9C27B0',
    '#00BCD4', '#FFEB3B', '#FF5722', '#795548', '#607D8B', '#4CAF50'
  ];

  const [colorIndex, setColorIndex] = useState(0);

  const getDistinctColor = () => {
    const color = COLORS[colorIndex % COLORS.length];
    setColorIndex(prev => prev + 1);
    return color;
  };

  const resetColorSelection = () => {
    setColorIndex(0);
  };

  const addLabel = (label) => {
    const newLabel = { 
      ...label, 
      color: getDistinctColor(),
      zIndex: zIndexCounter + 1
    };
    const newLabels = [...labels, newLabel];
    setLabels(newLabels);
    setZIndexCounter(prev => prev + 1);
    
    setLabelVisibility(prev => ({
      ...prev,
      [newLabels.length - 1]: true
    }));
    
    return newLabels.length - 1;
  };

  const updateLabelText = (index, text) => {
    const updatedLabels = [...labels];
    updatedLabels[index].text = text;
    setLabels(updatedLabels);
  };

  const deleteLabel = (index) => {
    const updatedLabels = labels.filter((_, i) => i !== index);
    setLabels(updatedLabels);
    
    const newVisibility = {};
    Object.keys(labelVisibility).forEach(key => {
      const labelIndex = parseInt(key);
      if (labelIndex < index) {
        newVisibility[labelIndex] = labelVisibility[labelIndex];
      } else if (labelIndex > index) {
        newVisibility[labelIndex - 1] = labelVisibility[labelIndex];
      }
    });
    setLabelVisibility(newVisibility);
    
    setActiveLabel(null);
  };

  const deleteAllLabels = () => {
    setLabels([]);
    setLabelVisibility({});
    setActiveLabel(null);
  };

  const toggleLabelVisibility = (index) => {
    setLabelVisibility(prev => ({
      ...prev,
      [index]: !prev[index]
    }));
  };

  const showAllLabels = () => {
    const allVisible = {};
    labels.forEach((_, index) => {
      allVisible[index] = true;
    });
    setLabelVisibility(allVisible);
  };

  const hideAllLabels = () => {
    const allHidden = {};
    labels.forEach((_, index) => {
      allHidden[index] = false;
    });
    setLabelVisibility(allHidden);
  };

  const toggleAllLabels = () => {
    if (labels.length === 0) return;
    const visibleCount = labels.filter((_, index) => labelVisibility[index] !== false).length;
    if (visibleCount > 0) hideAllLabels(); else showAllLabels();
  };

  const bringToFront = (index) => {
    const updatedLabels = [...labels];
    const maxZIndex = Math.max(...labels.map(label => label.zIndex || 0));
    updatedLabels[index] = {
      ...updatedLabels[index],
      zIndex: maxZIndex + 1
    };
    setLabels(updatedLabels);
    setZIndexCounter(maxZIndex + 1);
  };

  const setActiveLabelWithZIndex = (index) => {
    setActiveLabel(index);
    if (index !== null) {
      bringToFront(index);
    }
  };

  const initializeLabels = (detections, source = 'easyocr') => {
    const typedLabels = detections.map((detection, index) => ({
      coordinates: detection.coordinates,
      text: detection.text || `Label_${index + 1}`,
      type: 'rect',
      source,
      color: COLORS[index % COLORS.length],
      zIndex: index + 1
    }));
    
    setLabels(typedLabels);
    setZIndexCounter(typedLabels.length);
    
    const initialVisibility = {};
    typedLabels.forEach((_, index) => {
      initialVisibility[index] = true;
    });
    setLabelVisibility(initialVisibility);
    
    return typedLabels;
  };

  return {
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
  };
};
