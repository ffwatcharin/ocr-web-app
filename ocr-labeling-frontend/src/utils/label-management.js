// Label management utilities for labeler component

// Update label text
export const updateLabelText = (labels, setLabels, index, text) => {
  const updatedLabels = [...labels];
  updatedLabels[index].text = text;
  setLabels(updatedLabels);
};

// Delete single label
export const deleteLabel = (labels, setLabels, labelVisibility, setLabelVisibility, setActiveLabel, index) => {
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

// Toggle label visibility
export const toggleLabelVisibility = (labelVisibility, setLabelVisibility, index) => {
  setLabelVisibility(prev => ({
    ...prev,
    [index]: !prev[index]
  }));
};

// Show all labels
export const showAllLabels = (labels, setLabelVisibility) => {
  const allVisible = {};
  labels.forEach((_, index) => {
    allVisible[index] = true;
  });
  setLabelVisibility(allVisible);
};

// Hide all labels
export const hideAllLabels = (labels, setLabelVisibility) => {
  const allHidden = {};
  labels.forEach((_, index) => {
    allHidden[index] = false;
  });
  setLabelVisibility(allHidden);
};

// Toggle all labels
export const toggleAllLabels = (labels, labelVisibility, setLabelVisibility) => {
  if (labels.length === 0) return;
  const visibleCount = labels.filter((_, index) => labelVisibility[index] !== false).length;
  if (visibleCount > 0) {
    hideAllLabels(labels, setLabelVisibility);
  } else {
    showAllLabels(labels, setLabelVisibility);
  }
};

// Delete all labels
export const deleteAllLabels = (labels, setLabels, setLabelVisibility, setActiveLabel, setMessage) => {
  if (labels.length === 0) {
    setMessage({ type: 'error', text: 'No labels to delete' });
    return;
  }
  
  const confirmDelete = window.confirm(
    `Are you sure you want to delete all ${labels.length} labels? This action cannot be undone.`
  );
  
  if (confirmDelete) {
    setLabels([]);
    setLabelVisibility({});
    setActiveLabel(null);
    setMessage({ type: 'success', text: 'All labels deleted successfully' });
    setTimeout(() => setMessage(null), 3000);
  }
};

// Initialize label visibility
export const initializeLabelVisibility = (labels, setLabelVisibility) => {
  const initialVisibility = {};
  labels.forEach((_, index) => {
    initialVisibility[index] = true;
  });
  setLabelVisibility(initialVisibility);
};
