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


