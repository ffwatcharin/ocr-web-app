import { useState, useEffect, useRef } from 'react';
import api from '../utils/api';
import { FaPlus, FaMousePointer, FaTrash, FaUpload, FaCamera, FaDownload } from 'react-icons/fa';
import JSZip from 'jszip';

const ImageLabeler = ({ imagePath, processedResult }) => {
  const [loading, setLoading] = useState(false);
  const [image, setImage] = useState(null);
  const [labels, setLabels] = useState([]);
  const [activeLabel, setActiveLabel] = useState(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  const [imageMetadata, setImageMetadata] = useState(null);
  const [importing, setImporting] = useState(false);
  const [snapping, setSnapping] = useState(false); // สำหรับสถานะการ snap
  const [showBoundingBoxes, setShowBoundingBoxes] = useState(true); // เพิ่มบรรทัดนี้
  // Drawing states
  const [mode, setMode] = useState('select'); // 'select', 'rect'
  const [isDrawing, setIsDrawing] = useState(false);
  const [drawStartPoint, setDrawStartPoint] = useState({ x: 0, y: 0 });
  const [drawEndPoint, setDrawEndPoint] = useState({ x: 0, y: 0 });
  
  // Resize and drag states
  const [resizing, setResizing] = useState(false);
  const [resizePoint, setResizePoint] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  
  const svgRef = useRef(null);
  const imageRef = useRef(null);
  const containerRef = useRef(null);
  const fileInputRef = useRef(null);
  const canvasRef = useRef(null); // สำหรับ canvas ที่ใช้ crop รูปภาพ
  
  // Constants for bounding box colors
  const COLORS = ['#FF6384', '#36A2EB', '#FFCE56', '#4BC0C0', '#9966FF'];
  
  // Load image and existing labels
  useEffect(() => {
    if (imagePath) {
      // If we have processed results, use those
      if (processedResult) {
        setImage({
          path: processedResult.image_path,
          src: processedResult.base64_image
        });
        
        const ocrLabels = processedResult.detections.map(detection => ({
          coordinates: detection.coordinates,
          text: detection.text,
          type: 'rect' // Default type for OCR labels
        }));
        
        setLabels(ocrLabels);
      } else {
        // Otherwise load and process the image
        loadImageAndLabels();
      }
    }
  }, [imagePath, processedResult]);
  
  // Update metadata when image is loaded
  useEffect(() => {
    if (image) {
      const img = imageRef.current;
      
      if (img && img.complete) {
        updateImageMetadata();
      } else if (img) {
        img.onload = () => {
          updateImageMetadata();
        };
      }
    }
  }, [image]);
  
  // Update SVG size using ResizeObserver with immediate update
  useEffect(() => {
    if (!imageRef.current) return;
    
    const updateOnResize = () => {
      // Force immediate update
      requestAnimationFrame(() => {
        updateImageMetadata();
      });
    };
    
    const observer = new ResizeObserver(updateOnResize);
    observer.observe(imageRef.current);
    
    // Also listen to window resize as backup
    window.addEventListener('resize', updateOnResize);
    
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', updateOnResize);
    };
  }, [image]); // เพิ่ม image dependency
  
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

// Add keyboard shortcut for rectangle mode
useEffect(() => {
  const handleKeyDown = (e) => {
    // Check if user is in a text input
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') {
      return;
    }

    // For Mac: Cmd+R, For Windows/Linux: Ctrl+R
    const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
    const modifierKey = isMac ? e.metaKey : e.ctrlKey;

    if (modifierKey && e.key.toLowerCase() === 'r') {
      e.preventDefault();
      setMode('rect');
      setIsDrawing(false);
    }

    // For Mac: Cmd+H, For Windows/Linux: Ctrl+H
    if (modifierKey && e.key.toLowerCase() === 'h') {
      e.preventDefault();
      setShowBoundingBoxes(prev => !prev);
    }

    // ESC key to switch back to select mode
    if (e.key === 'Escape') {
      e.preventDefault();
      setMode('select');
      setIsDrawing(false);
      setActiveLabel(null);
    }
  };

  window.addEventListener('keydown', handleKeyDown);

  return () => {
    window.removeEventListener('keydown', handleKeyDown);
  };
}, []);
  
  // Function to update image metadata consistently with better error handling
  const updateImageMetadata = () => {
    const img = imageRef.current;
    if (!img || !img.complete || img.naturalWidth === 0) return;
    
    const rect = img.getBoundingClientRect();
    
    // Only update if we have valid dimensions
    if (rect.width > 0 && rect.height > 0 && img.naturalWidth > 0 && img.naturalHeight > 0) {
      setImageMetadata({
        width: img.naturalWidth,
        height: img.naturalHeight,
        displayWidth: rect.width,
        displayHeight: rect.height,
        offsetLeft: rect.left,
        offsetTop: rect.top
      });
    }
  };
  
  const loadImageAndLabels = async () => {
    try {
      setLoading(true);
      setMessage(null);
      
      // Create FormData and send data as FormData
      const formData = new FormData();
      formData.append('image_path', imagePath);
      
      const response = await api.post('/process-image', formData);
      
      // Set the image
      setImage({
        path: response.data.image_path,
        src: response.data.base64_image
      });
      
      // Now try to load existing labels
      try {
        const labelsResponse = await api.get(`/load-labels/${imagePath}`);
        if (labelsResponse.data.labels && labelsResponse.data.labels.length > 0) {
          // Add type property if it doesn't exist
          const typedLabels = labelsResponse.data.labels.map(label => ({
            ...label,
            type: label.type || 'rect' // Default to rect if type not specified
          }));
          setLabels(typedLabels);
        } else {
          // If no existing labels, use EasyOCR detections
          const ocrLabels = response.data.detections.map(detection => ({
            coordinates: detection.coordinates,
            text: detection.text,
            type: 'rect' // Default type for OCR labels
          }));
          setLabels(ocrLabels);
        }
      } catch (labelErr) {
        // If loading labels fails, use EasyOCR detections
        const ocrLabels = response.data.detections.map(detection => ({
          coordinates: detection.coordinates,
          text: detection.text,
          type: 'rect' // Default type for OCR labels
        }));
        setLabels(ocrLabels);
      }
      
    } catch (err) {
      setMessage({ type: 'error', text: 'Failed to process image' });
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  // Get scale factors with safety checks
  const getScaleFactors = () => {
    if (!imageMetadata || !imageMetadata.width || !imageMetadata.height || 
        !imageMetadata.displayWidth || !imageMetadata.displayHeight) {
      return { scaleX: 1, scaleY: 1 };
    }
    
    // Calculate actual scaling factors based on current displayed vs natural dimensions
    const scaleX = imageMetadata.displayWidth / imageMetadata.width;
    const scaleY = imageMetadata.displayHeight / imageMetadata.height;
    
    // Safety check for invalid scale factors
    if (!isFinite(scaleX) || !isFinite(scaleY) || scaleX <= 0 || scaleY <= 0) {
      return { scaleX: 1, scaleY: 1 };
    }
    
    return { scaleX, scaleY };
  };
  
  // Transform original image coordinates to display coordinates
  const transformToDisplayCoords = (coords) => {
    if (!coords || coords.length < 4) return coords;
    
    const { scaleX, scaleY } = getScaleFactors();
    const transformedCoords = [];
    
    for (let i = 0; i < coords.length; i += 2) {
      transformedCoords.push(coords[i] * scaleX);
      transformedCoords.push(coords[i + 1] * scaleY);
    }
    
    return transformedCoords;
  };
  
  // Transform display coordinates to original image coordinates
  const transformToOriginalCoords = (coords) => {
    if (!coords || coords.length < 4) return coords;
    
    const { scaleX, scaleY } = getScaleFactors();
    const transformedCoords = [];
    
    for (let i = 0; i < coords.length; i += 2) {
      transformedCoords.push(coords[i] / scaleX);
      transformedCoords.push(coords[i + 1] / scaleY);
    }
    
    return transformedCoords;
  };
  
  // ฟังก์ชันใหม่: Snap รูปภาพจาก bounding box
  const snapBoundingBox = async (labelIndex) => {
    if (!image || !labels[labelIndex] || !imageMetadata) {
      setMessage({ type: 'error', text: 'Cannot snap: missing image or label data' });
      return;
    }
    
    const label = labels[labelIndex];
    if (!label.coordinates || label.coordinates.length < 8) {
      setMessage({ type: 'error', text: 'Invalid coordinates for snapping' });
      return;
    }
    
    try {
      setSnapping(true);
      setMessage(null);
      
      // สร้าง canvas element สำหรับ crop รูปภาพ
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      
      // สร้าง img element เพื่อโหลดรูปภาพ
      const img = new Image();
      
      // รอให้รูปภาพโหลด
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
        img.src = image.src;
      });
      
      // หา bounding box จากพิกัด
      const coords = label.coordinates;
      const xCoords = [coords[0], coords[2], coords[4], coords[6]];
      const yCoords = [coords[1], coords[3], coords[5], coords[7]];
      
      const minX = Math.min(...xCoords);
      const minY = Math.min(...yCoords);
      const maxX = Math.max(...xCoords);
      const maxY = Math.max(...yCoords);
      
      const width = maxX - minX;
      const height = maxY - minY;
      
      // ตั้งค่าขนาด canvas
      canvas.width = width;
      canvas.height = height;
      
      // วาดส่วนที่ crop จากรูปภาพต้นฉบับ
      ctx.drawImage(
        img,
        minX, minY, width, height,  // source rectangle
        0, 0, width, height         // destination rectangle
      );
      
      // แปลง canvas เป็น blob
      canvas.toBlob((blob) => {
        if (!blob) {
          setMessage({ type: 'error', text: 'Failed to create image blob' });
          setSnapping(false);
          return;
        }
        
        // สร้างชื่อไฟล์ตามรูปแบบใหม่
        const baseFileName = getBaseFileName();
        const fileName = `${baseFileName}_label_${labelIndex + 1}`;
        
        // ดาวน์โหลดรูปภาพ
        const imageUrl = URL.createObjectURL(blob);
        const imageLink = document.createElement('a');
        imageLink.href = imageUrl;
        imageLink.download = `${fileName}.jpg`;
        document.body.appendChild(imageLink);
        imageLink.click();
        document.body.removeChild(imageLink);
        
        // สร้างและดาวน์โหลดไฟล์ TXT
        const txtContent = label.text;
        const txtBlob = new Blob([txtContent], { type: 'text/plain' });
        const txtUrl = URL.createObjectURL(txtBlob);
        const txtLink = document.createElement('a');
        txtLink.href = txtUrl;
        txtLink.download = `${fileName}.txt`;
        document.body.appendChild(txtLink);
        txtLink.click();
        document.body.removeChild(txtLink);
        
        // ทำความสะอาด URLs
        setTimeout(() => {
          URL.revokeObjectURL(imageUrl);
          URL.revokeObjectURL(txtUrl);
        }, 0);
        
        setMessage({ type: 'success', text: `Snapped label ${labelIndex + 1} successfully` });
        
        // Clear message after 3 seconds
        setTimeout(() => {
          setMessage(null);
        }, 3000);
        
        setSnapping(false);
      }, 'image/jpeg', 0.9);
      
    } catch (err) {
      setMessage({ type: 'error', text: 'Failed to snap bounding box' });
      console.error(err);
      setSnapping(false);
    }
  };
  
  // ฟังก์ชันใหม่: Snap ทุก labels และสร้าง ZIP file
  const snapAllBoundingBoxes = async () => {
    if (!image || !labels.length || !imageMetadata) {
      setMessage({ type: 'error', text: 'Cannot snap: missing image or labels' });
      return;
    }
    
    try {
      setSnapping(true);
      setMessage(null);
      
      // สร้าง JSZip instance
      const zip = new JSZip();
      const baseFileName = getBaseFileName();
      
      // สร้าง img element เพื่อโหลดรูปภาพ
      const img = new Image();
      
      // รอให้รูปภาพโหลด
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
        img.src = image.src;
      });
      
      // วนลูป snap ทุก label
      for (let i = 0; i < labels.length; i++) {
        const label = labels[i];
        
        if (!label.coordinates || label.coordinates.length < 8) {
          continue; // ข้าม label ที่ไม่ถูกต้อง
        }
        
        // สร้าง canvas element สำหรับ crop รูปภาพ
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        
        // หา bounding box จากพิกัด
        const coords = label.coordinates;
        const xCoords = [coords[0], coords[2], coords[4], coords[6]];
        const yCoords = [coords[1], coords[3], coords[5], coords[7]];
        
        const minX = Math.min(...xCoords);
        const minY = Math.min(...yCoords);
        const maxX = Math.max(...xCoords);
        const maxY = Math.max(...yCoords);
        
        const width = maxX - minX;
        const height = maxY - minY;
        
        // ตั้งค่าขนาด canvas
        canvas.width = width;
        canvas.height = height;
        
        // วาดส่วนที่ crop จากรูปภาพต้นฉบับ
        ctx.drawImage(
          img,
          minX, minY, width, height,  // source rectangle
          0, 0, width, height         // destination rectangle
        );
        
        // แปลง canvas เป็น blob
        const imageBlob = await new Promise((resolve) => {
          canvas.toBlob(resolve, 'image/jpeg', 0.9);
        });
        
        // สร้างชื่อไฟล์ตามรูปแบบใหม่
        const fileName = `${baseFileName}_label_${i + 1}`;
        
        // เพิ่มไฟล์รูปภาพใน ZIP
        zip.file(`${fileName}.jpg`, imageBlob);
        
        // เพิ่มไฟล์ TXT ใน ZIP
        zip.file(`${fileName}.txt`, label.text);
      }
      
      // สร้างและดาวน์โหลด ZIP file
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${baseFileName}_labels.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      
      // ทำความสะอาด
      setTimeout(() => {
        URL.revokeObjectURL(url);
      }, 0);
      
      setMessage({ type: 'success', text: `Created ZIP with all ${labels.length} labels successfully` });
      
      // Clear message after 3 seconds
      setTimeout(() => {
        setMessage(null);
      }, 3000);
      
    } catch (err) {
      setMessage({ type: 'error', text: 'Failed to create ZIP file' });
      console.error(err);
    } finally {
      setSnapping(false);
    }
  };
  
  // ฟังก์ชันช่วย: ดึงชื่อไฟล์พื้นฐาน
  const getBaseFileName = () => {
    if (!image || !image.path) return 'image';
    
    const fullFileName = image.path.split('/').pop();
    let originalFileName = fullFileName;
    
    // ถ้ามี UUID นำหน้า ให้ตัดออก
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}_/i;
    if (uuidRegex.test(fullFileName)) {
      originalFileName = fullFileName.replace(uuidRegex, '');
    }
    
    // ตัดนามสกุลออก
    return originalFileName.substring(0, originalFileName.lastIndexOf('.')) || originalFileName;
  };
  
  // Start rectangle drawing
  const handleSvgMouseDown = (e) => {
    if (mode !== 'rect') return;
    
    const position = getMousePosition(e);
    setIsDrawing(true);
    setDrawStartPoint(position);
    setDrawEndPoint(position);
  };
  
  // Update rectangle drawing
  const handleSvgMouseMove = (e) => {
    if (mode === 'rect' && isDrawing) {
      setDrawEndPoint(getMousePosition(e));
    } else if (resizing && activeLabel !== null) {
      handleResize(e);
    } else if (dragging && activeLabel !== null) {
      handleDrag(e);
    }
  };
  
  // Finish rectangle drawing
  const handleSvgMouseUp = (e) => {
    if (mode !== 'rect' || !isDrawing) return;
    
    setIsDrawing(false);
    
    // Get final end position
    const endPos = getMousePosition(e);
    
    // Check if box is large enough
    const width = Math.abs(endPos.x - drawStartPoint.x);
    const height = Math.abs(endPos.y - drawStartPoint.y);
    
    if (width < 10 || height < 10) {
      // Box too small, don't create label
      return;
    }
    
    // Make sure the box is correct regardless of drawing direction
    const left = Math.min(drawStartPoint.x, endPos.x);
    const top = Math.min(drawStartPoint.y, endPos.y);
    const right = Math.max(drawStartPoint.x, endPos.x);
    const bottom = Math.max(drawStartPoint.y, endPos.y);
    
    // Create coordinates for the box in display coordinates
    const displayCoords = [
      left, top,       // Top left
      right, top,      // Top right
      right, bottom,   // Bottom right
      left, bottom     // Bottom left
    ];
    
    // Transform to original image coordinates for storage
    const originalCoords = transformToOriginalCoords(displayCoords);
    
    // Prompt for label text
    setTimeout(() => {
      const text = prompt('กรอกข้อความสำหรับ label:');
      if (text) {
        // Add new label
        setLabels(prev => [
          ...prev, 
          { 
            coordinates: originalCoords.map(c => Math.round(c)), 
            text,
            type: 'rect'
          }
        ]);
        
        // Return to select mode
        setMode('select');
      }
    }, 100);
  };
  
  // Handle deselection when clicking on empty space
  const handleSvgBackgroundClick = (e) => {
    if (e.target === svgRef.current) {
      setActiveLabel(null);
    }
  };
  
  // Handle start of resize operation
  const handleResizeStart = (e, labelIndex, cornerType) => {
    e.stopPropagation();
    setActiveLabel(labelIndex);
    setResizing(true);
    setResizePoint(cornerType);
  };
  
  // Handle resize operation
  const handleResize = (e) => {
    if (!resizing || activeLabel === null || !resizePoint) return;
    
    const label = labels[activeLabel];
    if (!label || !label.coordinates || label.coordinates.length < 8) return;
    
    // Get current mouse position
    const position = getMousePosition(e);
    
    // Get display coordinates
    const displayCoords = transformToDisplayCoords([...label.coordinates]);
    
    // Find corner points
    const xCoords = [displayCoords[0], displayCoords[2], displayCoords[4], displayCoords[6]];
    const yCoords = [displayCoords[1], displayCoords[3], displayCoords[5], displayCoords[7]];
    
    const minX = Math.min(...xCoords);
    const minY = Math.min(...yCoords);
    const maxX = Math.max(...xCoords);
    const maxY = Math.max(...yCoords);
    
    // Update based on which corner is being resized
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
    
    // Create updated rectangle coordinates
    const updatedCoords = [
      newMinX, newMinY,  // Top left
      newMaxX, newMinY,  // Top right
      newMaxX, newMaxY,  // Bottom right
      newMinX, newMaxY   // Bottom left
    ];
    
    // Transform back to original coordinates
    const originalUpdatedCoords = transformToOriginalCoords(updatedCoords);
    
    // Update the label
    const updatedLabels = [...labels];
    updatedLabels[activeLabel] = {
      ...label,
      coordinates: originalUpdatedCoords.map(c => Math.round(c))
    };
    
    setLabels(updatedLabels);
  };
  
  // Handle start of drag operation
  const handleDragStart = (e, labelIndex) => {
    e.stopPropagation();
    setActiveLabel(labelIndex);
    setDragging(true);
    setDragStart(getMousePosition(e));
  };
  
  // Handle drag operation
  const handleDrag = (e) => {
    if (!dragging || activeLabel === null) return;
    
    const label = labels[activeLabel];
    if (!label || !label.coordinates) return;
    
    // Get current mouse position
    const currentPos = getMousePosition(e);
    
    // Calculate movement delta
    const deltaX = currentPos.x - dragStart.x;
    const deltaY = currentPos.y - dragStart.y;
    
    // Get display coordinates
    const displayCoords = transformToDisplayCoords([...label.coordinates]);
    
    // Move all points by delta
    const updatedDisplayCoords = [];
    for (let i = 0; i < displayCoords.length; i += 2) {
      updatedDisplayCoords.push(displayCoords[i] + deltaX);
      updatedDisplayCoords.push(displayCoords[i + 1] + deltaY);
    }
    
    // Transform back to original coordinates
    const originalUpdatedCoords = transformToOriginalCoords(updatedDisplayCoords);
    
    // Update the label
    const updatedLabels = [...labels];
    updatedLabels[activeLabel] = {
      ...label,
      coordinates: originalUpdatedCoords.map(c => Math.round(c))
    };
    
    setLabels(updatedLabels);
    
    // Update drag start position
    setDragStart(currentPos);
  };
  
  const updateLabelText = (index, text) => {
    const updatedLabels = [...labels];
    updatedLabels[index].text = text;
    setLabels(updatedLabels);
  };
  
  const deleteLabel = (index) => {
    const updatedLabels = labels.filter((_, i) => i !== index);
    setLabels(updatedLabels);
    setActiveLabel(null);
  };
  
  // Export labels as TXT
  const exportLabelsAsTxt = () => {
    if (!labels.length) {
      setMessage({ type: 'error', text: 'No labels to export' });
      return;
    }
    
    try {
      // สร้างเนื้อหาของไฟล์ txt
      let content = '';
      
      // รูปแบบใหม่: x1,y1,x2,y2,x3,y3,x4,y4,ข้อความ
      labels.forEach(label => {
        if (label.coordinates && label.coordinates.length === 8) {
          const coordStr = label.coordinates.join(',');
          content += `${coordStr},${label.text}\n`;
        }
      });
      
      // สร้าง Blob
      const blob = new Blob([content], { type: 'text/plain' });
      
      // สร้าง URL สำหรับดาวน์โหลด
      const url = URL.createObjectURL(blob);
      
      // ดึงชื่อไฟล์จาก path (ไม่รวมโฟลเดอร์)
      const fullFileName = image.path.split('/').pop();
      
      // ถ้ามี UUID นำหน้า (รูปแบบ uuid_filename.ext) ให้ตัดออก
      let originalFileName = fullFileName;
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}_/i;
      
      if (uuidRegex.test(fullFileName)) {
        // ตัดส่วน UUID_ ออก
        originalFileName = fullFileName.replace(uuidRegex, '');
      }
      
      // ตัดนามสกุลออก และใช้ชื่อไฟล์เดิม
      const baseFileName = originalFileName.substring(0, originalFileName.lastIndexOf('.'));
      
      // สร้าง element a สำหรับดาวน์โหลด
      const a = document.createElement('a');
      a.href = url;
      a.download = `${baseFileName}.txt`;
      document.body.appendChild(a);
      a.click();
      
      // ทำความสะอาด
      setTimeout(() => {
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }, 0);
      
      setMessage({ type: 'success', text: 'Labels exported successfully' });
      
      // Clear message after 3 seconds
      setTimeout(() => {
        setMessage(null);
      }, 3000);
      
    } catch (err) {
      setMessage({ type: 'error', text: 'Failed to export labels' });
      console.error(err);
    }
  };
  
  // เปิด file dialog เพื่อเลือกไฟล์ txt
  const handleImportClick = () => {
    fileInputRef.current.click();
  };
  
  // นำเข้าไฟล์ txt
  const importLabelsFromTxt = (event) => {
    const file = event.target.files[0];
    if (!file) return;
    
    setImporting(true);
    setMessage(null);
    
    const reader = new FileReader();
    
    reader.onload = (e) => {
      try {
        const content = e.target.result;
        const lines = content.split('\n').filter(line => line.trim() !== '');
        
        const importedLabels = [];
        
        // รูปแบบใหม่: x1,y1,x2,y2,x3,y3,x4,y4,ข้อความ
        for (const line of lines) {
          const parts = line.split(',');
          
          // ตรวจสอบว่ามีข้อมูลอย่างน้อย 9 ส่วน (8 ตัวเลขพิกัด + 1 ข้อความ)
          if (parts.length >= 9) {
            // 8 ตัวแรกเป็นพิกัด
            const coordinates = parts.slice(0, 8).map(Number);
            
            // ส่วนที่เหลือเป็นข้อความ (อาจมี , อยู่ในข้อความ)
            const text = parts.slice(8).join(',');
            
            if (coordinates.length === 8) {
              importedLabels.push({
                coordinates,
                text,
                type: 'rect'
              });
            }
          }
        }
        
        if (importedLabels.length > 0) {
          setLabels(importedLabels);
          setMessage({ type: 'success', text: `Imported ${importedLabels.length} labels successfully` });
        } else {
          setMessage({ type: 'error', text: 'No valid labels found in file' });
        }
      } catch (err) {
        setMessage({ type: 'error', text: 'Failed to parse labels file' });
        console.error(err);
      } finally {
        setImporting(false);
        // ล้างค่า input file เพื่อให้สามารถเลือกไฟล์เดิมได้อีก
        event.target.value = '';
      }
    };
    
    reader.onerror = () => {
      setMessage({ type: 'error', text: 'Failed to read file' });
      setImporting(false);
      event.target.value = '';
    };
    
    reader.readAsText(file);
  };
  const formatCoordinates = (coordinates) => {
    if (!coordinates || coordinates.length < 4) return 'Invalid coordinates';
    
    // Format coordinates as readable (x,y) pairs
    const points = [];
    for (let i = 0; i < coordinates.length; i += 2) {
      points.push(`(${coordinates[i]},${coordinates[i+1]})`);
    }
    
    return points.join(', ');
  };
  
  // Get rectangle coordinates from corner points
  const getRectFromCorners = (coords) => {
    if (!coords || coords.length < 8) return { x: 0, y: 0, width: 0, height: 0 };
    
    const xCoords = [coords[0], coords[2], coords[4], coords[6]];
    const yCoords = [coords[1], coords[3], coords[5], coords[7]];
    
    const minX = Math.min(...xCoords);
    const minY = Math.min(...yCoords);
    const width = Math.max(...xCoords) - minX;
    const height = Math.max(...yCoords) - minY;
    
    return { x: minX, y: minY, width, height };
  };
  
// Mode toggle buttons
const renderModeButtons = () => {
  const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
  const shortcutText = isMac ? 'Cmd+R' : 'Ctrl+R';
  
  return (
    <div className="flex space-x-2 mb-4">
      <button
        onClick={() => {
          setMode('select');
          setIsDrawing(false);
        }}
        className={`flex items-center px-3 py-1 rounded ${
          mode === 'select' ? 'bg-blue-600 text-white' : 'bg-gray-200'
        }`}
        title="Select Mode (ESC)"
      >
        <FaMousePointer className="mr-1" /> เลือก
        
      </button>
      <button
        onClick={() => {
          setMode('rect');
        }}
        className={`flex items-center px-3 py-1 rounded ${
          mode === 'rect' ? 'bg-blue-600 text-white' : 'bg-gray-200'
        }`}
        title={`Rectangle Mode (${shortcutText})`}
      >
        <FaPlus className="mr-1" /> สี่เหลี่ยม
        
      </button>
      <button
        onClick={() => setShowBoundingBoxes(prev => !prev)}
        className={`flex items-center px-3 py-1 rounded ${
          showBoundingBoxes ? 'bg-green-600 text-white' : 'bg-gray-400 text-white'
        }`}
        title="Toggle Bounding Boxes Visibility (Cmd+H / Ctrl+H)"
      >
        {showBoundingBoxes ? '👁️' : '🙈'} {showBoundingBoxes ? 'แสดงกล่อง' : 'ซ่อนกล่อง'}
        
      </button>
    </div>
  );
};
  
  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <h2 className="text-xl font-bold">Image Labeler</h2>
        <div className="flex items-center">
          {message && (
            <div className={`mr-4 px-3 py-1 rounded ${
              message.type === 'success' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
            }`}>
              {message.text}
            </div>
          )}
          {/* Keyboard shortcuts help */}
          <div className="text-sm text-gray-600 mr-4">
            <div className="bg-gray-100 px-2 py-1 rounded text-xs">
              คีย์ลัด: {navigator.platform.toUpperCase().indexOf('MAC') >= 0 ? 'Cmd+R' : 'Ctrl+R'} (สี่เหลี่ยม) | {navigator.platform.toUpperCase().indexOf('MAC') >= 0 ? 'Cmd+H' : 'Ctrl+H'} (ซ่อน/แสดงกล่อง) | ESC (เลือก)
            </div>
          </div>
          
          {/* ปุ่ม Snap All */}
          {image && labels.length > 0 && (
            <button 
              onClick={snapAllBoundingBoxes}
              disabled={snapping}
              className={`px-3 py-1 rounded mr-2 flex items-center ${
                snapping ? 'bg-gray-300 cursor-not-allowed' : 'bg-purple-600 hover:bg-purple-700 text-white'
              }`}
              title="Snap all bounding boxes"
            >
              {snapping ? 'Snapping...' : (
                <>
                  <FaDownload className="mr-1" /> Snap All
                </>
              )}
            </button>
          )}
          
          {/* ปุ่ม Export และ Import */}
          {image && (
            <div className="flex mr-2">
              <button 
                onClick={exportLabelsAsTxt}
                disabled={!image || !labels.length}
                className={`px-3 py-1 rounded mr-2 ${
                  !image || !labels.length ? 'bg-gray-300 cursor-not-allowed' : 'bg-green-600 hover:bg-green-700 text-white'
                }`}
                title="Export labels as TXT file"
              >
                Export TXT
              </button>
              
              <button 
                onClick={handleImportClick}
                disabled={!image || importing}
                className={`px-3 py-1 rounded flex items-center ${
                  !image || importing ? 'bg-gray-300 cursor-not-allowed' : 'bg-blue-500 hover:bg-blue-600 text-white'
                }`}
                title="Import labels from TXT file"
              >
                {importing ? 'Importing...' : (
                  <>
                    <FaUpload className="mr-1" /> Import TXT
                  </>
                )}
              </button>
              
              <input 
                type="file"
                ref={fileInputRef}
                onChange={importLabelsFromTxt}
                accept=".txt"
                style={{ display: 'none' }}
              />
            </div>
          )}
        </div>
      </div>
      
      {loading ? (
        <div className="flex justify-center items-center h-64">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
        </div>
      ) : image ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2">
            <div className="bg-white p-4 rounded shadow">
              {renderModeButtons()}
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
                    mode === 'rect' ? 'cursor-crosshair' : 'cursor-default'
                  }`}
                  style={{
                    width: '100%',
                    height: '100%',
                    pointerEvents: 'auto'
                  }}
                  onClick={handleSvgBackgroundClick}
                  onMouseDown={mode === 'rect' ? handleSvgMouseDown : undefined}
                  onMouseMove={handleSvgMouseMove}
                  onMouseUp={mode === 'rect' ? handleSvgMouseUp : undefined}
                  preserveAspectRatio="none"
                  viewBox={imageMetadata ? `0 0 ${imageMetadata.displayWidth} ${imageMetadata.displayHeight}` : "0 0 100 100"}
                >
                  {/* Existing labels: rectangles */}
                  {showBoundingBoxes && labels.map((label, index) => {
                    if (!label.coordinates || label.coordinates.length < 4) return null;
                    
                    const displayCoords = transformToDisplayCoords(label.coordinates);
                    const color = COLORS[index % COLORS.length];
                    
                    const { x, y, width, height } = getRectFromCorners(displayCoords);
                    
                    return (
                      <g key={index}>
                        <rect
                          x={x}
                          y={y}
                          width={width}
                          height={height}
                          fill={`${color}22`}
                          stroke={activeLabel === index ? '#00FF00' : color}
                          strokeWidth={activeLabel === index ? 3 : 2}
                          style={{ cursor: 'move' }}
                          onMouseDown={(e) => handleDragStart(e, index)}
                        />
                        
                        {/* Resize handles (shown only for active label) */}
                        {activeLabel === index && (
                          <>
                            {/* Top left */}
                            <circle 
                              cx={x} 
                              cy={y} 
                              r={5} 
                              fill="white" 
                              stroke="blue" 
                              strokeWidth={2}
                              style={{ cursor: 'nw-resize' }}
                              onMouseDown={(e) => handleResizeStart(e, index, 'topLeft')}
                            />
                            
                            {/* Top right */}
                            <circle 
                              cx={x + width} 
                              cy={y} 
                              r={5} 
                              fill="white" 
                              stroke="blue" 
                              strokeWidth={2}
                              style={{ cursor: 'ne-resize' }}
                              onMouseDown={(e) => handleResizeStart(e, index, 'topRight')}
                            />
                            
                            {/* Bottom right */}
                            <circle 
                              cx={x + width} 
                              cy={y + height} 
                              r={5} 
                              fill="white" 
                              stroke="blue" 
                              strokeWidth={2}
                              style={{ cursor: 'se-resize' }}
                              onMouseDown={(e) => handleResizeStart(e, index, 'bottomRight')}
                            />
                            
                            {/* Bottom left */}
                            <circle 
                              cx={x} 
                              cy={y + height} 
                              r={5} 
                              fill="white" 
                              stroke="blue" 
                              strokeWidth={2}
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
                      fill="rgba(255, 0, 0, 0.1)"
                      stroke="#FF0000"
                      strokeWidth={2}
                    />
                  )}
                </svg>
              </div>
            </div>
          </div>
          <div className="md:col-span-1">
            <div className="bg-white p-4 rounded shadow">
              <h3 className="font-bold mb-2">Labels</h3>
              {labels.length === 0 ? (
                <p className="text-gray-500">No labels detected</p>
              ) : (
                <div className="space-y-2 max-h-96 overflow-y-auto">
                  {labels.map((label, index) => (
                    <div 
                      key={index}
                      className={`p-2 border rounded transition-all ${
                        activeLabel === index ? 'border-green-500 bg-green-50' : ''
                      }`}
                      onClick={() => setActiveLabel(index)}
                    >
                      <div className="flex justify-between items-center">
                        <span className="font-medium text-sm">
                          Label {index + 1}
                        </span>
                        <div className="flex space-x-1">
                          {/* ปุ่ม Snap สำหรับแต่ละ label */}
                          <button 
                            onClick={(e) => {
                              e.stopPropagation();
                              snapBoundingBox(index);
                            }}
                            disabled={snapping}
                            className={`text-sm p-1 rounded ${
                              snapping ? 'text-gray-400 cursor-not-allowed' : 'text-purple-600 hover:text-purple-800'
                            }`}
                            title="Snap this bounding box"
                          >
                            <FaCamera />
                          </button>
                          <button 
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteLabel(index);
                            }}
                            className="text-red-500 hover:text-red-700"
                          >
                            <FaTrash />
                          </button>
                        </div>
                      </div>
                      <input 
                        type="text"
                        value={label.text}
                        onChange={(e) => updateLabelText(index, e.target.value)}
                        onClick={(e) => e.stopPropagation()}
                        className="w-full mt-1 p-1 border rounded"
                      />
                      <div className="mt-2 text-xs text-gray-500 break-words">
                        <details>
                          <summary>พิกัด</summary>
                          <div className="mt-1 p-1 bg-gray-100 rounded">
                            {formatCoordinates(label.coordinates)}
                          </div>
                        </details>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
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