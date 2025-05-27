import { useState, useRef, useEffect } from 'react';
import api from '../utils/api';
import { FaUpload, FaPlay, FaEdit, FaSave, FaChartBar, FaRegFilePdf, FaImage } from 'react-icons/fa';

const OCRRun = () => {
  // State สำหรับจัดการรูปภาพและผลลัพธ์
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [ocrResults, setOcrResults] = useState([]);
  const [processing, setProcessing] = useState(false);
  const [message, setMessage] = useState(null);
  const [selectedModels, setSelectedModels] = useState(['easyocr']); // ค่าเริ่มต้นเลือก EasyOCR
  const [showGroundTruth, setShowGroundTruth] = useState(false); // สถานะการแสดง Ground Truth
  const [groundTruthFiles, setGroundTruthFiles] = useState([]);
  const [activeResultIndex, setActiveResultIndex] = useState(0); // ตั้งค่าเริ่มต้นเป็น 0 เพื่อแสดงผลแรก
  const [editMode, setEditMode] = useState(false);
  const [editedText, setEditedText] = useState('');
  const [activeModelTab, setActiveModelTab] = useState('');
  const [showMetricsDetails, setShowMetricsDetails] = useState(false);
  
  // Refs
  const fileInputRef = useRef(null);
  const groundTruthInputRef = useRef(null);
  const resultsContainerRef = useRef(null);
  
  // รายชื่อ models ที่รองรับ (เฉพาะ EasyOCR และ Tesseract)
  const availableModels = [
    { id: 'easyocr', name: 'EasyOCR' },
    { id: 'tesseract', name: 'Tesseract OCR' }
  ];
  
  // ฟังก์ชันสำหรับตรวจสอบ Ground Truth
  const hasMatchingGroundTruth = (imageFileName, groundTruthFiles) => {
    // ตรวจสอบว่า imageFileName ไม่เป็น undefined และเป็น string
    if (!imageFileName || typeof imageFileName !== 'string') {
      return false;
    }

    // ตรวจสอบว่า groundTruthFiles มีค่าและเป็น array
    if (!groundTruthFiles || !Array.isArray(groundTruthFiles)) {
      return false;
    }

    // หาตำแหน่งของจุดสุดท้ายเพื่อแยกนามสกุลไฟล์
    const lastDotIndex = imageFileName.lastIndexOf('.');
    
    // ถ้าไม่พบจุด ให้ใช้ชื่อไฟล์ทั้งหมด
    const imageBaseName = lastDotIndex !== -1 ? 
      imageFileName.substring(0, lastDotIndex) : 
      imageFileName;

    // ตรวจสอบว่ามีไฟล์ Ground Truth ที่ตรงกับชื่อไฟล์ภาพหรือไม่
    return groundTruthFiles.some(file => {
      // ตรวจสอบว่า file.name มีค่าและเป็น string
      if (!file.name || typeof file.name !== 'string') {
        return false;
      }
      
      // หาตำแหน่งของจุดสุดท้ายในชื่อไฟล์ Ground Truth
      const gtLastDotIndex = file.name.lastIndexOf('.');
      
      // ถ้าไม่พบจุด ให้ใช้ชื่อไฟล์ทั้งหมด
      const gtBaseName = gtLastDotIndex !== -1 ? 
        file.name.substring(0, gtLastDotIndex) : 
        file.name;
        
      // เปรียบเทียบชื่อพื้นฐานของไฟล์ภาพและไฟล์ Ground Truth
      return imageBaseName === gtBaseName;
    });
  };

  // ฟังก์ชันสำหรับหาไฟล์ Ground Truth ที่ตรงกับชื่อไฟล์รูปภาพ
  const findMatchingGroundTruthFile = (imageFileName, groundTruthFiles) => {
    // ตรวจสอบว่า imageFileName ไม่เป็น undefined และเป็น string
    if (!imageFileName || typeof imageFileName !== 'string') {
      return null;
    }

    // ตรวจสอบว่า groundTruthFiles มีค่าและเป็น array
    if (!groundTruthFiles || !Array.isArray(groundTruthFiles)) {
      return null;
    }

    // หาตำแหน่งของจุดสุดท้ายเพื่อแยกนามสกุลไฟล์
    const lastDotIndex = imageFileName.lastIndexOf('.');
    
    // ถ้าไม่พบจุด ให้ใช้ชื่อไฟล์ทั้งหมด
    const imageBaseName = lastDotIndex !== -1 ? 
      imageFileName.substring(0, lastDotIndex) : 
      imageFileName;

    // ค้นหาไฟล์ Ground Truth ที่ตรงกับชื่อไฟล์ภาพ
    return groundTruthFiles.find(file => {
      // ตรวจสอบว่า file.name มีค่าและเป็น string
      if (!file.name || typeof file.name !== 'string') {
        return false;
      }
      
      // หาตำแหน่งของจุดสุดท้ายในชื่อไฟล์ Ground Truth
      const gtLastDotIndex = file.name.lastIndexOf('.');
      
      // ถ้าไม่พบจุด ให้ใช้ชื่อไฟล์ทั้งหมด
      const gtBaseName = gtLastDotIndex !== -1 ? 
        file.name.substring(0, gtLastDotIndex) : 
        file.name;
        
      // เปรียบเทียบชื่อพื้นฐานของไฟล์ภาพและไฟล์ Ground Truth
      return imageBaseName === gtBaseName;
    });
  };
  
  // ฟังก์ชันเปิด file dialog
  const handleFileSelect = () => {
    fileInputRef.current.click();
  };
  
  // ฟังก์ชันเปิด file dialog สำหรับ Ground Truth
  const handleGroundTruthSelect = () => {
    groundTruthInputRef.current.click();
  };
  
  // ฟังก์ชันจัดการไฟล์ที่เลือก
  const handleFilesChange = (event) => {
    const files = Array.from(event.target.files);
    if (files.length === 0) return;
    
    // ตรวจสอบว่าเป็นไฟล์รูปภาพเท่านั้น
    const imageFiles = files.filter(file => file.type.startsWith('image/'));
    
    // Preview รูปภาพ
    const newSelectedFiles = imageFiles.map(file => ({
      file,
      name: file.name,
      preview: URL.createObjectURL(file),
      size: file.size,
      type: file.type
    }));
    
    setSelectedFiles(prev => [...prev, ...newSelectedFiles]);
    event.target.value = '';
  };
  
  // ฟังก์ชันจัดการไฟล์ Ground Truth ที่เลือก
  const handleGroundTruthFilesChange = async (event) => {
    const files = Array.from(event.target.files);
    if (files.length === 0) return;
    
    // ตรวจสอบว่าเป็นไฟล์ .txt เท่านั้น
    const txtFiles = files.filter(file => file.name.toLowerCase().endsWith('.txt'));
    
    if (txtFiles.length === 0) {
      setMessage({ type: 'error', text: 'กรุณาเลือกไฟล์ .txt เท่านั้น' });
      return;
    }
    
    setMessage({ type: 'info', text: 'กำลังอัปโหลดไฟล์ Ground Truth...' });
    
    try {
      // อัปโหลดไฟล์ Ground Truth ทีละไฟล์
      const uploadedFiles = [];
      
      for (const file of txtFiles) {
        const formData = new FormData();
        formData.append('file', file);
        
        const response = await api.post('/upload-ground-truth', formData, {
          headers: {
            'Content-Type': 'multipart/form-data'
          }
        });
        
        // Debug: ตรวจสอบ Ground Truth ที่อัปโหลด
        console.log('=== GROUND TRUTH UPLOAD DEBUG ===');
        console.log('File name:', response.data.file_name);
        console.log('Content:', response.data.content);
        console.log('Content length:', response.data.content.length);
        
        // เก็บข้อมูลที่ได้รับจาก API
        uploadedFiles.push({
          name: response.data.file_name,
          path: response.data.file_path,
          content: response.data.content
        });
      }
      
      setGroundTruthFiles(uploadedFiles);
      setShowGroundTruth(true);
      setMessage({ type: 'success', text: `อัปโหลดไฟล์ Ground Truth สำเร็จ ${uploadedFiles.length} ไฟล์` });
      
      // เคลียร์ข้อความแจ้งเตือนหลัง 3 วินาที
      setTimeout(() => {
        setMessage(null);
      }, 3000);
      
    } catch (error) {
      console.error('Error uploading ground truth files:', error);
      setMessage({ type: 'error', text: 'เกิดข้อผิดพลาดในการอัปโหลดไฟล์ Ground Truth' });
    }
    
    // รีเซ็ตค่า input file
    event.target.value = '';
  };
  
  // ฟังก์ชันลบรูปภาพที่เลือก
  const removeFile = (index) => {
    setSelectedFiles(prev => {
      const newFiles = [...prev];
      // คืน URL object เพื่อลดการรั่วไหลของหน่วยความจำ
      URL.revokeObjectURL(newFiles[index].preview);
      newFiles.splice(index, 1);
      
      // ถ้าลบรูปที่กำลังแสดงผล ให้เปลี่ยนไปแสดงรูปแรก
      if (index === activeResultIndex && newFiles.length > 0) {
        setActiveResultIndex(0);
      } else if (index < activeResultIndex) {
        // ถ้าลบรูปที่อยู่ก่อนรูปที่กำลังแสดง ให้ปรับ index ลง
        setActiveResultIndex(prev => prev - 1);
      } else if (newFiles.length === 0) {
        // ถ้าไม่มีรูปเหลือ
        setActiveResultIndex(-1);
      }
      
      return newFiles;
    });
  };
  
  // ฟังก์ชัน Toggle การเลือก model
  const toggleModelSelection = (modelId) => {
    setSelectedModels(prev => {
      if (prev.includes(modelId)) {
        return prev.filter(id => id !== modelId);
      } else {
        return [...prev, modelId];
      }
    });
  };
  
  // ฟังก์ชันเลือกรูปภาพจากแถบด้านข้าง
  const selectResult = (index) => {
    setActiveResultIndex(index);
    
    if (resultsContainerRef.current) {
      // เลื่อนไปที่ผลลัพธ์ที่เลือก
      resultsContainerRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  };
  
  // ฟังก์ชันอัปเดต metrics เมื่อเปลี่ยนแท็บโมเดล
  const updateActiveMetrics = (modelId) => {
    if (activeResultIndex >= 0 && ocrResults[activeResultIndex]) {
      const updatedResults = [...ocrResults];
      const currentResult = updatedResults[activeResultIndex];
      
      if (currentResult.ocrData.metrics && currentResult.ocrData.metrics[modelId]) {
        currentResult.metrics = {
          cer: currentResult.ocrData.metrics[modelId]?.cer || 'N/A',
          wer: currentResult.ocrData.metrics[modelId]?.wer || 'N/A',
          iou: currentResult.ocrData.metrics[modelId]?.iou || 'N/A',
          runtime: currentResult.ocrData.metrics[modelId]?.runtime || 'N/A'
        };
        
        setOcrResults(updatedResults);
      }
    }
  };
  
  // ฟังก์ชันประมวลผล OCR
  const processOCR = async () => {
    if (selectedFiles.length === 0) {
      setMessage({ type: 'error', text: 'กรุณาเลือกรูปภาพอย่างน้อย 1 รูป' });
      return;
    }
    
    if (selectedModels.length === 0) {
      setMessage({ type: 'error', text: 'กรุณาเลือกโมเดล OCR อย่างน้อย 1 โมเดล' });
      return;
    }
    
    setProcessing(true);
    setMessage(null);
    setOcrResults([]);
    
    // ตั้งค่า activeModelTab ก่อนประมวลผล
    if (!activeModelTab && selectedModels.length > 0) {
      setActiveModelTab(selectedModels[0]);
    }
    
    try {
      // ส่งรูปภาพไปประมวลผลทีละรูป
      const results = [];
      
      for (const fileData of selectedFiles) {
        console.log(`=== PROCESSING IMAGE: ${fileData.name} ===`);
        
        const formData = new FormData();
        formData.append('image', fileData.file);
        formData.append('models', JSON.stringify(selectedModels));
        
        // ถ้ามีการเลือกใช้ Ground Truth
        let groundTruthContent = null;
        let hasGroundTruth = false;
        
        if (showGroundTruth && groundTruthFiles.length > 0) {
          // หา ground truth ที่ตรงกับชื่อไฟล์
          const matchingGtFile = findMatchingGroundTruthFile(fileData.name, groundTruthFiles);
          
          if (matchingGtFile) {
            groundTruthContent = matchingGtFile.content;
            hasGroundTruth = true;
            formData.append('ground_truth', groundTruthContent);
            
            // Debug log
            console.log('=== GROUND TRUTH DEBUG ===');
            console.log('Image file:', fileData.name);
            console.log('Ground Truth content:', groundTruthContent);
            console.log('Ground Truth length:', groundTruthContent.length);
            
            // ตรวจสอบ format ของ Ground Truth
            if (groundTruthContent.includes(',')) {
              console.log('🤔 Ground Truth contains coordinates? Content:', groundTruthContent);
            }
          } else {
            console.log('⚠️ No matching Ground Truth found for:', fileData.name);
          }
        }
        
        const response = await api.post('/ocr-process', formData);
        
        // Debug: ตรวจสอบ response จาก API
        console.log('=== API RESPONSE DEBUG ===');
        console.log('Full response:', response.data);
        console.log('Metrics received:', response.data.metrics);
        console.log('Ground Truth in response:', response.data.ground_truth);
        console.log('Results:', response.data.results);
        
        // ตรวจสอบว่ามี metrics หรือไม่
        if (!response.data.metrics && hasGroundTruth) {
          console.error('❌ No metrics returned despite having Ground Truth!');
          setMessage({ 
            type: 'warning', 
            text: `ไม่พบการคำนวณ CER/WER สำหรับ ${fileData.name} - ตรวจสอบ Ground Truth format` 
          });
        }
        
        // ตรวจสอบ CER/WER ที่ได้
        if (response.data.metrics) {
          selectedModels.forEach(modelId => {
            const metrics = response.data.metrics[modelId];
            if (metrics) {
              console.log(`${modelId} metrics:`, metrics);
              console.log(`${modelId} CER:`, metrics.cer);
              console.log(`${modelId} WER:`, metrics.wer);
              
              // ตรวจสอบค่าที่ผิดปกติ
              if (metrics.cer > 1) {
                console.warn(`⚠️ Unusual CER value for ${modelId}:`, metrics.cer);
              }
              if (metrics.wer > 1) {
                console.warn(`⚠️ Unusual WER value for ${modelId}:`, metrics.wer);
              }
            } else {
              console.warn(`⚠️ No metrics for model ${modelId}`);
            }
          });
        }
        
        // แสดงการเปรียบเทียบข้อความ
        if (hasGroundTruth) {
          console.log('=== TEXT COMPARISON ===');
          console.log('Ground Truth sent:', groundTruthContent);
          console.log('Cleaned Ground Truth from response:', response.data.ground_truth);
          selectedModels.forEach(modelId => {
            const ocrText = response.data.results[modelId]?.text;
            console.log(`${modelId} OCR Result:`, ocrText);
          });
          console.log('=== END TEXT COMPARISON ===');
        }
        
        // เลือกโมเดลแรกที่เลือกเป็นค่าเริ่มต้น
        const defaultModel = activeModelTab || selectedModels[0];
        setActiveModelTab(defaultModel);
        
        // จัดรูปแบบผลลัพธ์
        const result = {
          image: fileData,
          ocrData: response.data,
          // ใช้ metrics จากโมเดลที่เลือกในแท็บ หรือโมเดลแรกถ้ายังไม่ได้เลือก
          metrics: response.data.metrics ? {
            cer: response.data.metrics[defaultModel]?.cer || 'N/A',
            wer: response.data.metrics[defaultModel]?.wer || 'N/A', 
            iou: response.data.metrics[defaultModel]?.iou || 'N/A',
            runtime: response.data.metrics[defaultModel]?.runtime || 'N/A'
          } : {
            cer: 'N/A',
            wer: 'N/A',
            iou: 'N/A',
            runtime: 'N/A'
          },
          modelResults: response.data.results || {},
          editedText: response.data.results[defaultModel]?.text || '',
          groundTruth: response.data.ground_truth || groundTruthContent || '',
          hasGroundTruth: hasGroundTruth
        };
        
        results.push(result);
      }
      
      setOcrResults(results);
      setActiveResultIndex(0); // แสดงผลแรกหลังจากประมวลผลเสร็จ
      
      // ตรวจสอบผลรวม
      const withGT = results.filter(r => r.hasGroundTruth).length;
      const withoutGT = results.length - withGT;
      
      if (withGT > 0 && withoutGT > 0) {
        setMessage({ 
          type: 'info', 
          text: `ประมวลผลสำเร็จ: ${withGT} รูปมี Ground Truth, ${withoutGT} รูปไม่มี Ground Truth` 
        });
      } else if (withGT === 0 && showGroundTruth) {
        setMessage({ 
          type: 'warning', 
          text: 'ไม่พบ Ground Truth ที่ตรงกับรูปภาพใดๆ - CER/WER จะไม่สามารถคำนวณได้' 
        });
      } else {
        setMessage({ type: 'success', text: `ประมวลผล OCR สำเร็จ ${selectedFiles.length} รูปภาพ` });
      }
      
    } catch (error) {
      console.error('OCR processing error:', error);
      setMessage({ type: 'error', text: 'เกิดข้อผิดพลาดในการประมวลผล OCR' });
    } finally {
      setProcessing(false);
    }
  };
  
  // ฟังก์ชันสำหรับเข้าสู่โหมดแก้ไขข้อความ
  const handleEditText = (index) => {
    setEditMode(true);
    setEditedText(ocrResults[index].editedText || '');
  };
  
  // ฟังก์ชันบันทึกข้อความที่แก้ไข
  const saveEditedText = async () => {
    if (activeResultIndex < 0 || activeResultIndex >= ocrResults.length) return;
    
    try {
      const updatedResults = [...ocrResults];
      updatedResults[activeResultIndex].editedText = editedText;
      
      // ส่งข้อมูลไปบันทึกที่ API
      const formData = new FormData();
      formData.append('image_path', updatedResults[activeResultIndex].image.name);
      formData.append('edited_text', editedText);
      
      await api.post('/save-ocr-edit', formData);
      
      setOcrResults(updatedResults);
      setEditMode(false);
      
      setMessage({ type: 'success', text: 'บันทึกข้อความที่แก้ไขสำเร็จ' });
      
      // เคลียร์ข้อความหลัง 3 วินาที
      setTimeout(() => {
        setMessage(null);
      }, 3000);
      
    } catch (error) {
      console.error('Error saving edited text:', error);
      setMessage({ type: 'error', text: 'เกิดข้อผิดพลาดในการบันทึกข้อความที่แก้ไข' });
    }
  };
  
  // ฟังก์ชันสำหรับสร้างรายงานผลลัพธ์ OCR เป็น PDF
  const generatePdfReport = () => {
    setMessage({ type: 'info', text: 'กำลังสร้างรายงาน PDF...' });
    
    // สร้างตัวแทนรายการสร้าง PDF (ในโค้ดจริงจะต้องเรียกใช้ไลบรารี PDF เช่น jsPDF)
    setTimeout(() => {
      setMessage({ type: 'success', text: 'สร้างรายงาน PDF สำเร็จ' });
      
      // เคลียร์ข้อความหลัง 3 วินาที
      setTimeout(() => {
        setMessage(null);
      }, 3000);
    }, 1500);
  };
  
  // เคลียร์ URLs เมื่อคอมโพเนนต์ถูกทำลาย
  useEffect(() => {
    return () => {
      selectedFiles.forEach(fileData => {
        URL.revokeObjectURL(fileData.preview);
      });
    };
  }, [selectedFiles]);
  
  // ตั้งค่า activeModelTab เมื่อ selectedModels เปลี่ยน
  useEffect(() => {
    if (selectedModels.length > 0 && !activeModelTab) {
      setActiveModelTab(selectedModels[0]);
    }
  }, [selectedModels, activeModelTab]);
  
  // ฟังก์ชันสำหรับเปลี่ยนสีพื้นหลังตาม CER
  const getBackgroundColorForCER = (cer) => {
    if (cer === 'N/A') return 'bg-gray-100';
    const cerValue = parseFloat(cer);
    if (isNaN(cerValue)) return 'bg-gray-100';
    if (cerValue <= 0.1) return 'bg-green-100';
    if (cerValue <= 0.3) return 'bg-yellow-100';
    return 'bg-red-100';
  };
  
  // ฟังก์ชันเลือกแท็บโมเดล
  const selectModelTab = (modelId) => {
    setActiveModelTab(modelId);
    updateActiveMetrics(modelId);
  };
  
  // แสดงรายละเอียดเมทริกซ์
  const toggleMetricsDetails = () => {
    setShowMetricsDetails(!showMetricsDetails);
  };
  
  // ฟังก์ชันแสดงผล metrics ที่ถูกต้องตามแท็บที่เลือก
  const getCurrentMetrics = (result) => {
    if (!result.ocrData.metrics || !activeModelTab) {
      return result.metrics;
    }
    
    const modelMetrics = result.ocrData.metrics[activeModelTab];
    if (modelMetrics) {
      return {
        cer: modelMetrics.cer || 'N/A',
        wer: modelMetrics.wer || 'N/A',
        iou: modelMetrics.iou || 'N/A',
        runtime: modelMetrics.runtime || 'N/A'
      };
    }
    
    return result.metrics;
  };
  
  // สร้างคอมโพเนนต์สำหรับแสดงผลลัพธ์ OCR (แบบแถบด้านข้าง)
  const renderOCRResults = () => {
    if (ocrResults.length === 0) return null;
    
    // ตรวจสอบว่ามีผลลัพธ์ที่เลือกที่ถูกต้องหรือไม่
    if (activeResultIndex < 0 || activeResultIndex >= ocrResults.length) {
      setActiveResultIndex(0);
      return null;
    }
    
    const activeResult = ocrResults[activeResultIndex];
    const currentMetrics = getCurrentMetrics(activeResult);
    
    return (
      <div className="mt-6" ref={resultsContainerRef}>
        <div className="flex justify-between items-center mb-4">
          <h3 className="text-lg font-bold">ผลลัพธ์ OCR ({ocrResults.length} รูปภาพ)</h3>
        </div>
        
        <div className="grid grid-cols-1 md:grid-cols-4 lg:grid-cols-5 gap-4">
          {/* แถบด้านข้างสำหรับเลือกรูปภาพ */}
          <div className="md:col-span-1 border rounded-lg p-3 h-fit">
            <h4 className="font-medium mb-2">รูปภาพที่ประมวลผล</h4>
            <div className="space-y-2 max-h-[600px] overflow-y-auto">
              {ocrResults.map((result, index) => {
                // แสดง CER ตามโมเดลที่เลือกในแท็บ
                const displayMetrics = getCurrentMetrics(result);
                
                return (
                  <div 
                    key={index} 
                    className={`p-2 rounded-md cursor-pointer flex items-center ${
                      index === activeResultIndex ? 'bg-blue-100 border border-blue-400' : 'hover:bg-gray-100'
                    }`}
                    onClick={() => selectResult(index)}
                  >
                    <div className="w-12 h-12 mr-2 flex-shrink-0">
                      <img 
                        src={result.image.preview} 
                        alt={result.image.name}
                        className="w-full h-full object-cover rounded"
                      />
                    </div>
                    <div className="overflow-hidden">
                      <div className="text-sm truncate" title={result.image.name}>
                        {result.image.name}
                      </div>
                      <div className="text-xs text-gray-500">
                        CER: {displayMetrics.cer}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          
          {/* แสดงผลลัพธ์รูปภาพที่เลือก */}
          <div className="md:col-span-3 lg:col-span-4 border rounded-lg overflow-hidden">
            <div className="bg-gray-50 px-4 py-3 flex justify-between items-center border-b">
              <h4 className="font-medium">{activeResult.image.name}</h4>
              <div className="flex items-center">
                <button
                  onClick={() => toggleMetricsDetails()}
                  className="flex items-center text-blue-600 hover:text-blue-800 mr-3"
                >
                  <FaChartBar className="mr-1" /> {showMetricsDetails ? 'ซ่อน' : 'แสดง'}รายละเอียดเมทริกซ์
                </button>
                <button
                  onClick={() => handleEditText(activeResultIndex)}
                  className="flex items-center text-blue-600 hover:text-blue-800"
                  disabled={editMode}
                >
                  <FaEdit className="mr-1" /> แก้ไขข้อความ
                </button>
              </div>
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4">
              {/* แสดงรูปภาพ */}
              <div>
                <div className="aspect-w-16 aspect-h-9 mb-2">
                  <img 
                    src={activeResult.image.preview} 
                    alt={activeResult.image.name}
                    className="object-contain w-full h-48 border rounded"
                  />
                </div>
                
                {/* แสดงข้อมูล Metrics */}
                <div className="grid grid-cols-2 gap-2 mt-2">
                  <div className={`p-2 rounded ${getBackgroundColorForCER(currentMetrics.cer)}`}>
                    <span className="text-sm font-medium block">Character Error Rate</span>
                    <span className="text-lg">{currentMetrics.cer}</span>
                  </div>
                  <div className="p-2 rounded bg-gray-100">
                    <span className="text-sm font-medium block">Word Error Rate</span>
                    <span className="text-lg">{currentMetrics.wer}</span>
                  </div>
                  <div className="p-2 rounded bg-gray-100">
                    <span className="text-sm font-medium block">IOU</span>
                    <span className="text-lg">{currentMetrics.iou}</span>
                  </div>
                  <div className="p-2 rounded bg-gray-100">
                    <span className="text-sm font-medium block">Runtime (ms)</span>
                    <span className="text-lg">{currentMetrics.runtime}</span>
                  </div>
                </div>
                
                {/* แสดงรายละเอียดเมทริกซ์เพิ่มเติม */}
                {showMetricsDetails && activeResult.ocrData.metrics && (
                  <div className="mt-3 border rounded p-3 bg-blue-50">
                    <h5 className="font-medium mb-2">รายละเอียดเมทริกซ์แต่ละโมเดล</h5>
                    <div className="space-y-2 text-sm">
                      {selectedModels.map(modelId => {
                        const metrics = activeResult.ocrData?.metrics?.[modelId] || {};
                        return (
                          <div key={modelId} className="grid grid-cols-4 gap-2">
                            <div className="font-medium">
                              {availableModels.find(m => m.id === modelId)?.name || modelId}:
                            </div>
                            <div className={`${getBackgroundColorForCER(metrics.cer || 'N/A')} px-1 rounded`}>
                              CER: {metrics.cer || 'N/A'}
                            </div>
                            <div>WER: {metrics.wer || 'N/A'}</div>
                            <div>Runtime: {metrics.runtime || 'N/A'} ms</div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
                
                {/* แสดงสถานะ Ground Truth */}
                {activeResult.hasGroundTruth ? (
                  <div className="mt-2 p-2 bg-green-100 text-green-800 rounded text-sm">
                    ✅ มี Ground Truth - สามารถคำนวณ CER/WER ได้
                  </div>
                ) : (
                  <div className="mt-2 p-2 bg-gray-100 text-gray-600 rounded text-sm">
                    ⚠️ ไม่มี Ground Truth - ไม่สามารถคำนวณ CER/WER ได้
                  </div>
                )}
              </div>
              
              {/* แสดงผลลัพธ์ข้อความ */}
              <div>
                {/* ถ้าอยู่ในโหมดแก้ไขและเป็นผลลัพธ์ที่กำลังแก้ไข */}
                {editMode ? (
                  <div className="mb-4">
                    <label className="block text-sm font-medium mb-1">แก้ไขข้อความ</label>
                    <textarea
                      className="w-full h-32 p-2 border rounded focus:ring-2 focus:ring-blue-500"
                      value={editedText}
                      onChange={(e) => setEditedText(e.target.value)}
                    />
                    <div className="flex justify-end mt-2">
                      <button
                        onClick={() => setEditMode(false)}
                        className="px-3 py-1 mr-2 rounded border"
                      >
                        ยกเลิก
                      </button>
                      <button
                        onClick={saveEditedText}
                        className="px-3 py-1 rounded bg-blue-600 text-white hover:bg-blue-700 flex items-center"
                      >
                        <FaSave className="mr-1" /> บันทึก
                      </button>
                    </div>
                  </div>
                ) : (
                  <div>
                    {/* แสดงข้อความที่แก้ไข (หรือข้อความต้นฉบับหากยังไม่ได้แก้ไข) */}
                    <div className="mb-4">
                      <h5 className="font-medium mb-1">ข้อความที่ได้ (โมเดล: {availableModels.find(m => m.id === activeModelTab)?.name})</h5>
                      <div className="p-3 bg-blue-50 rounded min-h-[80px] whitespace-pre-wrap">
                        {activeResult.modelResults[activeModelTab]?.text || activeResult.editedText || 'ไม่พบข้อความ'}
                      </div>
                    </div>
                    
                    {/* แสดง Ground Truth ถ้ามี */}
                    {activeResult.hasGroundTruth && activeResult.groundTruth && (
                      <div className="mb-4">
                        <h5 className="font-medium mb-1">Ground Truth</h5>
                        <div className="p-3 bg-green-50 rounded min-h-[80px] whitespace-pre-wrap">
                          {activeResult.groundTruth || 'ไม่มี Ground Truth'}
                        </div>
                      </div>
                    )}
                  </div>
                )}
                
                {/* แสดงผลลัพธ์จากแต่ละโมเดล - แท็บสำหรับเลือกโมเดล */}
                <div className="mt-4">
                  <h5 className="font-medium mb-2">ผลลัพธ์จากแต่ละโมเดล</h5>
                  
                  {/* แท็บสำหรับเลือกโมเดล */}
                  <div className="flex border-b mb-3">
                    {selectedModels.map(modelId => (
                      <button
                        key={modelId}
                        onClick={() => selectModelTab(modelId)}
                        className={`px-3 py-2 focus:outline-none ${
                          activeModelTab === modelId
                            ? 'border-b-2 border-blue-500 text-blue-600 font-medium'
                            : 'text-gray-500 hover:text-gray-700'
                        }`}
                      >
                        {availableModels.find(m => m.id === modelId)?.name || modelId}
                      </button>
                    ))}
                  </div>
                  
                  {/* แสดงผลลัพธ์ตามโมเดลที่เลือก */}
                  {selectedModels.map(modelId => (
                    <div
                      key={modelId}
                      className={`p-3 border rounded ${
                        activeModelTab === modelId ? 'block' : 'hidden'
                      }`}
                    >
                      <div className="flex justify-between mb-2">
                        <span className="font-medium">
                          {availableModels.find(m => m.id === modelId)?.name || modelId}
                        </span>
                        <div className="text-sm text-gray-500">
                          <span className="mr-3">
                            Runtime: {activeResult.modelResults[modelId]?.runtime || 'N/A'} ms
                          </span>
                          {activeResult.hasGroundTruth && activeResult.ocrData.metrics?.[modelId] && (
                            <>
                              <span className="mr-3">
                                CER: {activeResult.ocrData.metrics[modelId].cer || 'N/A'}
                              </span>
                              <span>
                                WER: {activeResult.ocrData.metrics[modelId].wer || 'N/A'}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="mt-1 whitespace-pre-wrap bg-gray-50 p-2 rounded">
                        {activeResult.modelResults[modelId]?.text || 'ไม่พบข้อความ'}
                      </div>
                      
                      {/* แสดงข้อมูล Bounding Boxes ถ้ามี */}
                      {activeResult.modelResults[modelId]?.boxes && (
                        <div className="mt-3">
                          <details>
                            <summary className="text-sm font-medium cursor-pointer">
                              แสดงพิกัด Bounding Boxes ({activeResult.modelResults[modelId].boxes.length} boxes)
                            </summary>
                            <div className="mt-2 text-sm bg-gray-50 p-2 rounded overflow-x-auto max-h-32 overflow-y-auto">
                              <pre>{JSON.stringify(activeResult.modelResults[modelId].boxes, null, 2)}</pre>
                            </div>
                          </details>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  };
  
  return (
    <div className="container mx-auto px-4 py-8">
      <h2 className="text-2xl font-bold mb-6">OCR Run</h2>
      
      {/* แสดงข้อความแจ้งเตือน */}
      {message && (
        <div className={`mb-4 p-3 rounded ${
          message.type === 'success' ? 'bg-green-100 text-green-800' : 
          message.type === 'info' ? 'bg-blue-100 text-blue-800' :
          message.type === 'warning' ? 'bg-yellow-100 text-yellow-800' :
          'bg-red-100 text-red-800'
        }`}>
          {message.text}
        </div>
      )}
      
      <div className="bg-white p-6 rounded-lg shadow-md">
        <div className="mb-6">
          <h3 className="text-lg font-bold mb-3">1. เลือกโมเดล OCR</h3>
          <div className="flex flex-wrap gap-2">
            {availableModels.map(model => (
              <button
                key={model.id}
                onClick={() => toggleModelSelection(model.id)}
                className={`px-3 py-2 rounded-md ${
                  selectedModels.includes(model.id)
                    ? 'bg-blue-600 text-white'
                    : 'bg-gray-200 text-gray-800'
                }`}
              >
                {model.name}
              </button>
            ))}
          </div>
          <p className="mt-2 text-sm text-gray-600">
            เลือกโมเดลที่ต้องการใช้ในการประมวลผล OCR (สามารถเลือกได้มากกว่า 1 โมเดล)
          </p>
        </div>
        
        <div className="mb-6">
          <h3 className="text-lg font-bold mb-3">2. อัพโหลดรูปภาพ</h3>
          <div className="flex items-center">
            <button
              onClick={handleFileSelect}
              className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 flex items-center"
              disabled={processing}
            >
              <FaUpload className="mr-2" /> เลือกรูปภาพ
            </button>
            
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFilesChange}
              accept="image/*"
              multiple
              className="hidden"
            />
            
            {/* ตัวเลือกใช้ Ground Truth */}
            <div className="ml-4">
              <label className="inline-flex items-center">
                <input
                  type="checkbox"
                  checked={showGroundTruth}
                  onChange={() => setShowGroundTruth(!showGroundTruth)}
                  className="form-checkbox h-5 w-5 text-blue-600"
                />
                <span className="ml-2">ใช้ Ground Truth</span>
              </label>
            </div>
            
            {/* ปุ่มอัพโหลด Ground Truth */}
            {showGroundTruth && (
              <button
                onClick={handleGroundTruthSelect}
                className="ml-4 px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700 flex items-center"
                disabled={processing}
              >
                <FaUpload className="mr-2" /> Ground Truth (.txt)
              </button>
            )}
            
            <input
              type="file"
              ref={groundTruthInputRef}
              onChange={handleGroundTruthFilesChange}
              accept=".txt"
              multiple
              className="hidden"
            />
          </div>
          
          {/* คำอธิบายเกี่ยวกับ Ground Truth */}
          {showGroundTruth && (
            <div className="mt-2">
              <p className="text-sm text-gray-600 mb-1">
                อัพโหลดไฟล์ .txt ที่มีชื่อไฟล์ตรงกับรูปภาพ (ไม่รวมนามสกุล) เพื่อใช้เป็น Ground Truth
              </p>
              <p className="text-sm text-gray-600 mb-1">
                <span className="font-medium">รูปแบบ Ground Truth:</span> ข้อความธรรมดาในไฟล์ .txt (ไม่ควรมี coordinates)
              </p>
              <p className="text-sm text-red-600">
                <span className="font-medium">หมายเหตุ:</span> หากไฟล์ Ground Truth มี coordinates และข้อความ เช่น "53,31,243,31,243,75,53,75,คอมพิวเตอร์" 
                ระบบจะแยกเฉพาะข้อความออกมาใช้ในการคำนวณ CER/WER
              </p>
            </div>
          )}
          
          {/* แสดงรายการไฟล์ที่เลือก */}
          {selectedFiles.length > 0 && (
            <div className="mt-4">
              <h4 className="font-medium mb-2">รูปภาพที่เลือก ({selectedFiles.length})</h4>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
                {selectedFiles.map((fileData, index) => (
                  <div key={index} className="border rounded-md p-2 flex flex-col">
                    <div className="relative mb-2">
                      <img
                        src={fileData.preview}
                        alt={fileData.name}
                        className="w-full h-20 object-contain"
                      />
                      <button
                        onClick={() => removeFile(index)}
                        className="absolute top-0 right-0 bg-red-500 text-white rounded-full w-5 h-5 flex items-center justify-center"
                        title="ลบรูปภาพ"
                      >
                        &times;
                      </button>
                    </div>
                    <div className="text-xs truncate" title={fileData.name}>{fileData.name}</div>
                    <div className="text-xs text-gray-500">
                      {(fileData.size / 1024).toFixed(1)} KB
                    </div>
                    
                    {/* แสดงว่ามี Ground Truth หรือไม่ */}
                    {showGroundTruth && (
                      <div className="mt-1">
                        {hasMatchingGroundTruth(fileData.name, groundTruthFiles) ? (
                          <span className="text-xs bg-green-100 text-green-800 px-1 py-0.5 rounded-full text-center block">
                            มี GT
                          </span>
                        ) : (
                          <span className="text-xs bg-gray-100 text-gray-800 px-1 py-0.5 rounded-full text-center block">
                            ไม่มี GT
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
          
          {/* แสดงรายการ Ground Truth ที่อัพโหลด */}
          {showGroundTruth && groundTruthFiles.length > 0 && (
            <div className="mt-4">
              <h4 className="font-medium mb-2">ไฟล์ Ground Truth ({groundTruthFiles.length})</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                {groundTruthFiles.map((gtFile, index) => (
                  <div key={index} className="border rounded-md p-2 bg-green-50">
                    <div className="text-sm font-medium truncate" title={gtFile.name}>
                      {gtFile.name}
                    </div>
                    <div className="text-xs text-gray-600 mt-1">
                      เนื้อหา: {gtFile.content.length > 50 ? 
                        `${gtFile.content.substring(0, 50)}...` : 
                        gtFile.content}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
        
        <div className="mb-4">
          <h3 className="text-lg font-bold mb-3">3. ประมวลผล OCR</h3>
          <button
            onClick={processOCR}
            disabled={processing || selectedFiles.length === 0 || selectedModels.length === 0}
            className={`px-4 py-2 rounded flex items-center ${
              processing || selectedFiles.length === 0 || selectedModels.length === 0
                ? 'bg-gray-300 cursor-not-allowed'
                : 'bg-green-600 hover:bg-green-700 text-white'
            }`}
          >
            {processing ? (
              <>
                <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div> กำลังประมวลผล...
              </>
            ) : (
              <>
                <FaPlay className="mr-2" /> เริ่มประมวลผล OCR
              </>
            )}
          </button>
        </div>
        
        {/* แสดงผลลัพธ์ OCR */}
        {renderOCRResults()}
      </div>
    </div>
  );
};

export default OCRRun;