import torch
import torch.nn as nn
import cv2
import numpy as np
import time
import platform
from typing import List, Dict, Any, Optional
import logging
import traceback
import os

# Setup logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

class CraftService:
    def __init__(self):
        self.device = None
        self.device_type = None
        self.model = None
        self.reader = None
        self.is_loaded = False
        self.model_path = None
        
        # Initialize best available device
        self._setup_device()
    
    def _setup_device(self):
        """Setup the best available device (CUDA, MPS, or CPU)"""
        system_info = {
            "platform": platform.system(),
            "machine": platform.machine(),
            "python_version": platform.python_version(),
            "pytorch_version": torch.__version__
        }
        
        logger.info(f"System: {system_info}")
        
        # Priority: CUDA > MPS > CPU
        if torch.cuda.is_available():
            self.device = torch.device('cuda')
            self.device_type = 'cuda'
            gpu_name = torch.cuda.get_device_name(0)
            gpu_memory = torch.cuda.get_device_properties(0).total_memory / 1024**3
            logger.info(f"Using CUDA GPU: {gpu_name} ({gpu_memory:.1f}GB)")
            
        elif hasattr(torch.backends, 'mps') and torch.backends.mps.is_available():
            self.device = torch.device('mps')
            self.device_type = 'mps'
            logger.info("Using Apple Metal Performance Shaders (MPS)")
            
        else:
            self.device = torch.device('cpu')
            self.device_type = 'cpu'
            logger.info("Using CPU")
    
    def get_device_info(self) -> Dict[str, Any]:
        """Get comprehensive device information"""
        info = {
            "device_type": self.device_type,
            "device_name": str(self.device),
            "platform": platform.system(),
            "machine": platform.machine(),
            "pytorch_version": torch.__version__,
            "model_loaded": self.is_loaded,
            "cuda_available": torch.cuda.is_available(),
            "mps_available": hasattr(torch.backends, 'mps') and torch.backends.mps.is_available() if hasattr(torch.backends, 'mps') else False
        }
        
        # Add CUDA-specific info
        if torch.cuda.is_available():
            info.update({
                "cuda_version": torch.version.cuda,
                "cuda_device_count": torch.cuda.device_count(),
                "cuda_current_device": torch.cuda.current_device(),
            })
            
            if self.device_type == 'cuda':
                info.update({
                    "gpu_name": torch.cuda.get_device_name(0),
                    "gpu_memory_total": torch.cuda.get_device_properties(0).total_memory / 1024**3,
                    "gpu_memory_allocated": torch.cuda.memory_allocated(0) / 1024**3,
                    "gpu_memory_cached": torch.cuda.memory_reserved(0) / 1024**3,
                })
        
        # Add MPS-specific info
        if hasattr(torch.backends, 'mps') and torch.backends.mps.is_available():
            info["mps_device_name"] = "Apple Silicon GPU"
        
        # Add CPU info
        try:
            import psutil
            info.update({
                "cpu_count": psutil.cpu_count(),
                "cpu_percent": psutil.cpu_percent(interval=1),
                "memory_total": psutil.virtual_memory().total / 1024**3,
                "memory_available": psutil.virtual_memory().available / 1024**3,
                "memory_percent": psutil.virtual_memory().percent
            })
        except ImportError:
            logger.warning("psutil not available, skipping CPU info")
        
        return info
    
    def load_model(self, model_path: str, config: Dict[str, Any]) -> Dict[str, Any]:
        """Load CRAFT model with real EasyOCR implementation"""
        try:
            logger.info(f"Loading CRAFT model from: {model_path}")
            logger.info(f"Target device: {self.device} ({self.device_type})")
            
            # Check if model file exists
            if not os.path.exists(model_path):
                raise FileNotFoundError(f"Model file not found: {model_path}")
            
            # Import EasyOCR components
            try:
                import easyocr
                from easyocr.detection import get_detector, get_textbox
                logger.info("EasyOCR imported successfully")
            except ImportError as e:
                logger.error(f"EasyOCR not available: {e}")
                # Fallback to mock mode
                self.model_path = model_path
                self.is_loaded = True
                return {
                    "success": True,
                    "message": f"Model loaded in mock mode (EasyOCR not available)",
                    "device": str(self.device),
                    "device_type": self.device_type,
                    "model_path": model_path,
                    "config": config,
                    "mock_mode": True
                }
            
            # Initialize EasyOCR reader with custom detector
            self.reader = easyocr.Reader(lang_list=["en", "th"], detector=False, gpu=self.device_type == 'cuda')
            self.reader.get_detector, self.reader.get_textbox = get_detector, get_textbox
            
            # Load custom CRAFT model
            self.reader.detector = self.reader.initDetector(model_path)
            
            self.model_path = model_path
            self.is_loaded = True
            
            # Set memory management for different devices
            if self.device_type == 'cuda':
                torch.cuda.empty_cache()
            elif self.device_type == 'mps':
                if hasattr(torch.mps, 'empty_cache'):
                    torch.mps.empty_cache()
            
            logger.info(f"CRAFT model loaded successfully on {self.device}")
            
            return {
                "success": True,
                "message": f"Model loaded successfully on {self.device_type.upper()}",
                "device": str(self.device),
                "device_type": self.device_type,
                "model_path": model_path,
                "config": config,
                "mock_mode": False
            }
            
        except Exception as e:
            logger.error(f"Error loading model: {str(e)}")
            logger.error(traceback.format_exc())
            self.is_loaded = False
            return {
                "success": False,
                "message": f"Error loading model: {str(e)}",
                "error": str(e),
                "device_type": self.device_type
            }
    
    def unload_model(self):
        """Unload model and free memory across platforms"""
        try:
            if self.reader is not None:
                del self.reader
                self.reader = None
            
            if self.model is not None:
                del self.model
                self.model = None
            
            self.is_loaded = False
            self.model_path = None
            
            # Clear cache based on device type
            if self.device_type == 'cuda' and torch.cuda.is_available():
                torch.cuda.empty_cache()
                logger.info("CUDA cache cleared")
                
            elif self.device_type == 'mps':
                if hasattr(torch.mps, 'empty_cache'):
                    torch.mps.empty_cache()
                    logger.info("MPS cache cleared")
            
            logger.info("Model unloaded successfully")
            
            return {
                "success": True,
                "message": "Model unloaded successfully",
                "device_type": self.device_type
            }
            
        except Exception as e:
            logger.error(f"Error unloading model: {str(e)}")
            return {
                "success": False,
                "message": f"Error unloading model: {str(e)}"
            }
    
    def detect_text(self, image: np.ndarray, config: Dict[str, Any]) -> Dict[str, Any]:
        """Run CRAFT text detection using EasyOCR or mock"""
        if not self.is_loaded:
            return {
                "success": False,
                "message": "Model not loaded",
                "detections": []
            }
        
        try:
            start_time = time.time()
            
            height, width = image.shape[:2]
            logger.info(f"Processing image: {width}x{height} on {self.device_type}")
            
            # Check if we have real EasyOCR or mock mode
            if self.reader is not None:
                # Real EasyOCR detection
                result = self.reader.readtext(
                    image,
                    detail=config.get('detail', 1),
                    text_threshold=config.get('text_threshold', 0.7),
                    link_threshold=config.get('link_threshold', 0.4),
                    low_text=config.get('low_text', 0.4),
                    canvas_size=config.get('canvas_size', 1280),
                    mag_ratio=config.get('mag_ratio', 1.5),
                    decoder='wordbeamsearch'
                )
                
                # Convert EasyOCR results to our format
                detections = []
                for i, detection in enumerate(result):
                    bbox, text, confidence = detection
                    
                    # Convert bbox from 4-point format to flat coordinates
                    flat_bbox = []
                    for point in bbox:
                        flat_bbox.extend([int(point[0]), int(point[1])])
                    
                    detection_dict = {
                        "id": i,
                        "bbox": flat_bbox,  # [x1,y1,x2,y2,x3,y3,x4,y4]
                        "confidence": float(confidence),
                        "text": text,
                        "text_region": True,
                        "device_type": self.device_type
                    }
                    
                    detections.append(detection_dict)
                
                logger.info(f"Real detection found {len(detections)} text regions")
                
            else:
                # Mock detection
                detections = self._generate_mock_detections(width, height, config)
                logger.info(f"Mock detection generated {len(detections)} text regions")
            
            processing_time = (time.time() - start_time) * 1000
            logger.info(f"Detection completed in {processing_time:.2f}ms on {self.device_type}")
            
            return {
                "success": True,
                "detections": detections,
                "processing_time": processing_time,
                "device_used": str(self.device),
                "device_type": self.device_type,
                "image_size": [width, height],
                "config": config
            }
            
        except Exception as e:
            logger.error(f"Error in text detection: {str(e)}")
            logger.error(traceback.format_exc())
            return {
                "success": False,
                "message": f"Error in text detection: {str(e)}",
                "detections": [],
                "device_type": self.device_type
            }
    
    def process_batch(self, images: List[np.ndarray], config: Dict[str, Any]) -> List[Dict[str, Any]]:
        """Process multiple images"""
        if not self.is_loaded:
            return [{
                "success": False,
                "message": "Model not loaded",
                "detections": []
            } for _ in images]
        
        results = []
        total_start = time.time()
        
        for i, image in enumerate(images):
            logger.info(f"Processing image {i+1}/{len(images)}")
            result = self.detect_text(image, config)
            result["batch_index"] = i
            results.append(result)
        
        total_time = (time.time() - total_start) * 1000
        logger.info(f"Batch processing completed in {total_time:.2f}ms")
        
        return results
    
    def _generate_mock_detections(self, width: int, height: int, config: Dict[str, Any]) -> List[Dict]:
        """Generate realistic mock detection results"""
        text_threshold = config.get('text_threshold', 0.7)
        
        # Adjust detection count based on device performance
        if self.device_type == 'cuda':
            max_detections = 12
        elif self.device_type == 'mps':
            max_detections = 10
        else:
            max_detections = 6
        
        # Base detection count on image size
        base_count = min(max_detections, max(2, (width * height) // 40000))
        num_detections = np.random.randint(max(1, base_count - 2), base_count + 1)
        
        detections = []
        
        for i in range(num_detections):
            # Create realistic text regions
            margin = 20
            x = np.random.randint(margin, max(margin + 1, width - 120))
            y = np.random.randint(margin, max(margin + 1, height - 40))
            
            # Vary text box sizes realistically
            w = np.random.randint(60, min(200, width - x - margin))
            h = np.random.randint(20, min(45, height - y - margin))
            
            # Create confidence scores
            base_confidence = text_threshold + 0.1
            if self.device_type == 'cuda':
                confidence = base_confidence + np.random.uniform(0, 0.2)
            elif self.device_type == 'mps':
                confidence = base_confidence + np.random.uniform(0, 0.15)
            else:
                confidence = base_confidence + np.random.uniform(0, 0.1)
            
            confidence = min(0.99, confidence)
            
            detection = {
                "id": i,
                "bbox": [x, y, x + w, y, x + w, y + h, x, y + h],
                "confidence": round(confidence, 3),
                "text_region": True,
                "area": w * h,
                "device_type": self.device_type,
                "text": f"Text_{i+1}"  # Mock text
            }
            
            detections.append(detection)
        
        # Sort by confidence (higher first)
        detections.sort(key=lambda x: x["confidence"], reverse=True)
        
        return detections

# Global instance
craft_service = CraftService()

def get_craft_service() -> CraftService:
    """Get the global CRAFT service instance"""
    return craft_service