import { useState, useRef } from 'react';
import JSZip from 'jszip';

export const useFileOperations = () => {
  const [snapping, setSnapping] = useState(false);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef(null);

  const getBaseFileName = (originalFilename, processedResult, image) => {
    let fullFileName = '';
    
    if (originalFilename) {
      fullFileName = originalFilename;
    } else if (processedResult && processedResult.original_filename) {
      fullFileName = processedResult.original_filename;
    } else if (processedResult && processedResult.image_path) {
      fullFileName = processedResult.image_path;
    } else if (image && image.path) {
      if (image.path.startsWith('database://')) {
        fullFileName = 'image.jpg';
      } else {
        fullFileName = image.path.split('/').pop();
      }
    } else {
      return 'image';
    }
    
    let originalFileName = fullFileName;
    
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}_/i;
    if (uuidRegex.test(fullFileName)) {
      originalFileName = fullFileName.replace(uuidRegex, '');
    }
    
    const lastDotIndex = originalFileName.lastIndexOf('.');
    return lastDotIndex !== -1 ? originalFileName.substring(0, lastDotIndex) : originalFileName;
  };

  const snapBoundingBox = async (labelIndex, label, image, imageMetadata, onMessage, getBaseFileName) => {
    if (!image || !label || !imageMetadata) {
      onMessage({ type: 'error', text: 'Cannot snap: missing image or label data' });
      return;
    }
    
    if (!label.coordinates || label.coordinates.length < 8) {
      onMessage({ type: 'error', text: 'Invalid coordinates for snapping' });
      return;
    }
    
    try {
      setSnapping(true);
      onMessage(null);
      
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      const img = new Image();
      
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
        img.src = image.src;
      });
      
      const coords = label.coordinates;
      const xCoords = [coords[0], coords[2], coords[4], coords[6]];
      const yCoords = [coords[1], coords[3], coords[5], coords[7]];
      
      const minX = Math.min(...xCoords);
      const minY = Math.min(...yCoords);
      const maxX = Math.max(...xCoords);
      const maxY = Math.max(...yCoords);
      
      const width = maxX - minX;
      const height = maxY - minY;
      
      canvas.width = width;
      canvas.height = height;
      
      ctx.drawImage(img, minX, minY, width, height, 0, 0, width, height);
      
      canvas.toBlob((blob) => {
        if (!blob) {
          onMessage({ type: 'error', text: 'Failed to create image blob' });
          setSnapping(false);
          return;
        }
        
        const baseFileName = getBaseFileName();
        const source = label.source || 'unknown';
        const fileName = `${baseFileName}_${source}_label_${labelIndex + 1}`;
        
        const imageUrl = URL.createObjectURL(blob);
        const imageLink = document.createElement('a');
        imageLink.href = imageUrl;
        imageLink.download = `${fileName}.jpg`;
        document.body.appendChild(imageLink);
        imageLink.click();
        document.body.removeChild(imageLink);
        
        const txtContent = label.text;
        const txtBlob = new Blob([txtContent], { type: 'text/plain' });
        const txtUrl = URL.createObjectURL(txtBlob);
        const txtLink = document.createElement('a');
        txtLink.href = txtUrl;
        txtLink.download = `${fileName}.txt`;
        document.body.appendChild(txtLink);
        txtLink.click();
        document.body.removeChild(txtLink);
        
        setTimeout(() => {
          URL.revokeObjectURL(imageUrl);
          URL.revokeObjectURL(txtUrl);
        }, 0);
        
        onMessage({ type: 'success', text: `Snapped ${source.toUpperCase()} label ${labelIndex + 1} successfully` });
        
        setTimeout(() => {
          onMessage(null);
        }, 3000);
        
        setSnapping(false);
      }, 'image/jpeg', 0.9);
      
    } catch (err) {
      onMessage({ type: 'error', text: 'Failed to snap bounding box' });
      setSnapping(false);
    }
  };

  const snapAllBoundingBoxes = async (labels, image, imageMetadata, onMessage, getBaseFileName) => {
    if (!image || !labels.length || !imageMetadata) {
      onMessage({ type: 'error', text: 'Cannot snap: missing image or labels' });
      return;
    }
    
    try {
      setSnapping(true);
      onMessage(null);
      
      const zip = new JSZip();
      const baseFileName = getBaseFileName();
      
      const img = new Image();
      
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
        img.src = image.src;
      });
      
      for (let i = 0; i < labels.length; i++) {
        const label = labels[i];
        
        if (!label.coordinates || label.coordinates.length < 8) {
          continue;
        }
        
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        
        const coords = label.coordinates;
        const xCoords = [coords[0], coords[2], coords[4], coords[6]];
        const yCoords = [coords[1], coords[3], coords[5], coords[7]];
        
        const minX = Math.min(...xCoords);
        const minY = Math.min(...yCoords);
        const maxX = Math.max(...xCoords);
        const maxY = Math.max(...yCoords);
        
        const width = maxX - minX;
        const height = maxY - minY;
        
        canvas.width = width;
        canvas.height = height;
        
        ctx.drawImage(img, minX, minY, width, height, 0, 0, width, height);
        
        const imageBlob = await new Promise((resolve) => {
          canvas.toBlob(resolve, 'image/jpeg', 0.9);
        });
        
        const source = label.source || 'unknown';
        const fileName = `${baseFileName}_${source}_label_${i + 1}`;
        
        zip.file(`${fileName}.jpg`, imageBlob);
        zip.file(`${fileName}.txt`, label.text);
      }
      
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${baseFileName}_all_labels.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      
      setTimeout(() => {
        URL.revokeObjectURL(url);
      }, 0);
      
      const sourceCount = {};
      labels.forEach(label => {
        const source = label.source || 'unknown';
        sourceCount[source] = (sourceCount[source] || 0) + 1;
      });
      
      const sourceSummary = Object.entries(sourceCount)
        .map(([source, count]) => `${count} ${source.toUpperCase()}`)
        .join(', ');
      
      onMessage({ type: 'success', text: `Created ZIP with ${labels.length} labels (${sourceSummary}) successfully` });
      
      setTimeout(() => {
        onMessage(null);
      }, 3000);
      
    } catch (err) {
      onMessage({ type: 'error', text: 'Failed to create ZIP file' });
    } finally {
      setSnapping(false);
    }
  };

  const exportLabelsAsTxt = (labels, onMessage, getBaseFileName) => {
    if (!labels.length) {
      onMessage({ type: 'error', text: 'No labels to export' });
      return;
    }
    
    try {
      let content = '';
      
      labels.forEach(label => {
        if (label.coordinates && label.coordinates.length === 8) {
          const coordStr = label.coordinates.join(',');
          content += `${coordStr},${label.text}\n`;
        }
      });
      
      const blob = new Blob([content], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const baseFileName = getBaseFileName();
      
      const a = document.createElement('a');
      a.href = url;
      a.download = `${baseFileName}.txt`;
      document.body.appendChild(a);
      a.click();
      
      setTimeout(() => {
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }, 0);
      
      onMessage({ type: 'success', text: 'Labels exported successfully' });
      
      setTimeout(() => {
        onMessage(null);
      }, 3000);
      
    } catch (err) {
      onMessage({ type: 'error', text: 'Failed to export labels' });
    }
  };

  const handleImportClick = () => {
    fileInputRef.current.click();
  };

  const importLabelsFromTxt = (event, onLabelsLoaded, onMessage, resetColorSelection) => {
    const file = event.target.files[0];
    if (!file) return;
    
    setImporting(true);
    onMessage(null);
    
    const reader = new FileReader();
    
    reader.onload = (e) => {
      try {
        const content = e.target.result;
        const lines = content.split('\n').filter(line => line.trim() !== '');
        
        const importedLabels = [];
        
        for (const line of lines) {
          const parts = line.split(',');
          
          if (parts.length >= 9) {
            const coordinates = parts.slice(0, 8).map(Number);
            const text = parts.slice(8).join(',');
            
            if (coordinates.length === 8) {
              importedLabels.push({
                coordinates,
                text,
                type: 'rect',
                source: 'imported'
              });
            }
          }
        }
        
        if (importedLabels.length > 0) {
          resetColorSelection();
          onLabelsLoaded(importedLabels, 'imported');
          onMessage({ type: 'success', text: `Imported ${importedLabels.length} labels successfully` });
        } else {
          onMessage({ type: 'error', text: 'No valid labels found in file' });
        }
      } catch (err) {
        onMessage({ type: 'error', text: 'Failed to parse labels file' });
      } finally {
        setImporting(false);
        event.target.value = '';
      }
    };
    
    reader.onerror = () => {
      onMessage({ type: 'error', text: 'Failed to read file' });
      setImporting(false);
      event.target.value = '';
    };
    
    reader.readAsText(file);
  };

  return {
    snapping,
    importing,
    fileInputRef,
    getBaseFileName,
    snapBoundingBox,
    snapAllBoundingBoxes,
    exportLabelsAsTxt,
    handleImportClick,
    importLabelsFromTxt
  };
};
