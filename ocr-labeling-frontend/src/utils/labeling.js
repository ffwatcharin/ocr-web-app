// Utility helpers for image labeling

export const formatCoordinates = (coordinates) => {
  if (!coordinates || coordinates.length < 4) return 'Invalid coordinates';
  const points = [];
  for (let i = 0; i < coordinates.length; i += 2) {
    points.push(`(${coordinates[i]},${coordinates[i + 1]})`);
  }
  return points.join(', ');
};

export const getRectFromCorners = (coords) => {
  if (!coords || coords.length < 8) return { x: 0, y: 0, width: 0, height: 0 };
  const xCoords = [coords[0], coords[2], coords[4], coords[6]];
  const yCoords = [coords[1], coords[3], coords[5], coords[7]];
  const minX = Math.min(...xCoords);
  const minY = Math.min(...yCoords);
  const width = Math.max(...xCoords) - minX;
  const height = Math.max(...yCoords) - minY;
  return { x: minX, y: minY, width, height };
};

export const transformToDisplayCoords = (coords, scaleX, scaleY) => {
  if (!coords || coords.length < 4) return coords;
  const transformedCoords = [];
  for (let i = 0; i < coords.length; i += 2) {
    transformedCoords.push(coords[i] * scaleX);
    transformedCoords.push(coords[i + 1] * scaleY);
  }
  return transformedCoords;
};

export const transformToOriginalCoords = (coords, scaleX, scaleY) => {
  if (!coords || coords.length < 4) return coords;
  const transformedCoords = [];
  for (let i = 0; i < coords.length; i += 2) {
    transformedCoords.push(coords[i] / scaleX);
    transformedCoords.push(coords[i + 1] / scaleY);
  }
  return transformedCoords;
};

// Calculate intersection over union (IoU) between two rectangles
export const calculateIoU = (rect1, rect2) => {
  const { x: x1, y: y1, width: w1, height: h1 } = rect1;
  const { x: x2, y: y2, width: w2, height: h2 } = rect2;
  
  // Calculate intersection area
  const xLeft = Math.max(x1, x2);
  const yTop = Math.max(y1, y2);
  const xRight = Math.min(x1 + w1, x2 + w2);
  const yBottom = Math.min(y1 + h1, y2 + h2);
  
  if (xRight < xLeft || yBottom < yTop) {
    return 0; // No intersection
  }
  
  const intersectionArea = (xRight - xLeft) * (yBottom - yTop);
  const area1 = w1 * h1;
  const area2 = w2 * h2;
  const unionArea = area1 + area2 - intersectionArea;
  
  return unionArea > 0 ? intersectionArea / unionArea : 0;
};

// Calculate overlap area between two rectangles
export const calculateOverlapArea = (rect1, rect2) => {
  const { x: x1, y: y1, width: w1, height: h1 } = rect1;
  const { x: x2, y: y2, width: w2, height: h2 } = rect2;
  
  // Calculate intersection area
  const xLeft = Math.max(x1, x2);
  const yTop = Math.max(y1, y2);
  const xRight = Math.min(x1 + w1, x2 + w2);
  const yBottom = Math.min(y1 + h1, y2 + h2);
  
  if (xRight < xLeft || yBottom < yTop) {
    return 0; // No intersection
  }
  
  return (xRight - xLeft) * (yBottom - yTop);
};

// Check if two rectangles overlap using coordinate-based detection
export const checkOverlap = (rect1, rect2, threshold = 0) => {
  const { x: x1, y: y1, width: w1, height: h1 } = rect1;
  const { x: x2, y: y2, width: w2, height: h2 } = rect2;
  
  // Check if rectangles overlap (any pixel overlap)
  const xOverlap = x1 < x2 + w2 && x1 + w1 > x2;
  const yOverlap = y1 < y2 + h2 && y1 + h1 > y2;
  
  return xOverlap && yOverlap;
};

// Find all overlapping pairs in a list of labels
export const findOverlappingLabels = (labels, threshold = 0) => {
  const overlaps = [];
  
  for (let i = 0; i < labels.length; i++) {
    for (let j = i + 1; j < labels.length; j++) {
      const label1 = labels[i];
      const label2 = labels[j];
      
      if (!label1.coordinates || !label2.coordinates || 
          label1.coordinates.length < 4 || label2.coordinates.length < 4) {
        continue;
      }
      
      const rect1 = getRectFromCorners(label1.coordinates);
      const rect2 = getRectFromCorners(label2.coordinates);
      
      if (checkOverlap(rect1, rect2, threshold)) {
        const iou = calculateIoU(rect1, rect2);
        const overlapArea = calculateOverlapArea(rect1, rect2);
        overlaps.push({
          label1Index: i,
          label2Index: j,
          label1: label1,
          label2: label2,
          iou: iou,
          overlapArea: overlapArea,
          rect1: rect1,
          rect2: rect2
        });
      }
    }
  }
  
  return overlaps;
};

// Get labels that have overlaps
export const getLabelsWithOverlaps = (labels, threshold = 0) => {
  const overlaps = findOverlappingLabels(labels, threshold);
  const labelsWithOverlaps = new Set();
  
  overlaps.forEach(overlap => {
    labelsWithOverlaps.add(overlap.label1Index);
    labelsWithOverlaps.add(overlap.label2Index);
  });
  
  return Array.from(labelsWithOverlaps);
};


