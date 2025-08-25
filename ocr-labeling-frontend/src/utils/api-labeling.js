import api from './api';

export const fetchCraftStatus = async () => {
  const response = await api.get('/craft/status');
  return response.data;
};

export const processImage = async (imagePath) => {
  const formData = new FormData();
  formData.append('image_path', imagePath);
  const response = await api.post('/process-image', formData);
  return response.data;
};

export const loadLabelsForImage = async (imagePath) => {
  const response = await api.get(`/load-labels/${imagePath}`);
  return response.data;
};

export const runCraftDetectForLabeling = async (imagePath, craftConfig) => {
  const formData = new FormData();
  formData.append('image_path', imagePath);
  formData.append('text_threshold', craftConfig.textThreshold);
  formData.append('link_threshold', craftConfig.linkThreshold);
  formData.append('low_text', craftConfig.lowText);
  formData.append('canvas_size', craftConfig.canvasSize);
  formData.append('mag_ratio', craftConfig.magRatio);
  const response = await api.post('/craft/detect-for-labeling', formData);
  return response.data;
};


