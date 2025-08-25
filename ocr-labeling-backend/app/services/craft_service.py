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
import json
from pathlib import Path

# Setup logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

class CRAFT(nn.Module):
    """CRAFT Text Detection Network"""
    def __init__(self, pretrained=False, freeze=False):
        super(CRAFT, self).__init__()
        
        # Import VGG16 backbone
        import torchvision.models as models
        vgg16 = models.vgg16(pretrained=pretrained)
        
        # Extract features
        self.features = vgg16.features
        
        # Feature pyramid network layers
        self.conv1 = nn.Conv2d(512, 512, kernel_size=3, padding=1)
        self.bn1 = nn.BatchNorm2d(512)
        
        self.conv2 = nn.Conv2d(512, 256, kernel_size=3, padding=1)
        self.bn2 = nn.BatchNorm2d(256)
        
        self.conv3 = nn.Conv2d(256, 128, kernel_size=3, padding=1)
        self.bn3 = nn.BatchNorm2d(128)
        
        self.conv4 = nn.Conv2d(128, 64, kernel_size=3, padding=1)
        self.bn4 = nn.BatchNorm2d(64)
        
        # Output layers
        self.conv5 = nn.Conv2d(64, 32, kernel_size=3, padding=1)
        self.text_conv = nn.Conv2d(32, 1, kernel_size=1)  # Text region map
        self.link_conv = nn.Conv2d(32, 1, kernel_size=1)  # Link map
        
        # Initialize weights
        self._initialize_weights()
        
        if freeze:
            self._freeze_backbone()
    
    def _initialize_weights(self):
        for m in self.modules():
            if isinstance(m, nn.Conv2d):
                nn.init.kaiming_normal_(m.weight, mode='fan_out', nonlinearity='relu')
                if m.bias is not None:
                    nn.init.constant_(m.bias, 0)
            elif isinstance(m, nn.BatchNorm2d):
                nn.init.constant_(m.weight, 1)
                nn.init.constant_(m.bias, 0)
    
    def _freeze_backbone(self):
        for param in self.features.parameters():
            param.requires_grad = False
    
    def forward(self, x):
        # Extract multi-scale features from VGG16
        features = []
        
        for i, layer in enumerate(self.features):
            x = layer(x)
            # Collect features at specific layers for FPN
            if i in [15, 22, 29]:  # After conv3_3, conv4_3, conv5_3
                features.append(x)
        
        # Feature pyramid network
        f = features[-1]  # Start from the deepest feature
        
        # Upsampling and concatenation
        f = torch.nn.functional.relu(self.bn1(self.conv1(f)))
        f = torch.nn.functional.interpolate(f, scale_factor=2, mode='bilinear', align_corners=False)
        
        if len(features) > 1:
            f = torch.cat([f, features[-2]], dim=1)
        
        f = torch.nn.functional.relu(self.bn2(self.conv2(f)))
        f = torch.nn.functional.interpolate(f, scale_factor=2, mode='bilinear', align_corners=False)
        
        if len(features) > 2:
            f = torch.cat([f, features[-3]], dim=1)
        
        f = torch.nn.functional.relu(self.bn3(self.conv3(f)))
        f = torch.nn.functional.interpolate(f, scale_factor=2, mode='bilinear', align_corners=False)
        
        f = torch.nn.functional.relu(self.bn4(self.conv4(f)))
        f = torch.nn.functional.relu(self.conv5(f))
        
        # Generate text and link maps
        text_map = torch.sigmoid(self.text_conv(f))
        link_map = torch.sigmoid(self.link_conv(f))
        
        return text_map, link_map

class CraftService:
    def __init__(self):
        self.device = None
        self.device_type = None
        self.model = None
        self.reader = None
        self.is_loaded = False
        self.model_path = None
        self.model_info = {}
        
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
            "model_info": self.model_info,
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
        
        return info
    
    def load_model(self, model_path: str, config: Dict[str, Any]) -> Dict[str, Any]:
        """Load custom CRAFT model"""
        try:
            logger.info(f"Loading CRAFT model from: {model_path}")
            logger.info(f"Target device: {self.device} ({self.device_type})")
            
            # Check if model file exists
            if not os.path.exists(model_path):
                raise FileNotFoundError(f"Model file not found: {model_path}")
            
            # Initialize CRAFT model
            self.model = CRAFT(pretrained=False, freeze=False)
            
            # Load model weights
            if self.device_type == 'cpu':
                checkpoint = torch.load(model_path, map_location='cpu')
            else:
                checkpoint = torch.load(model_path, map_location=self.device)
            
            # Handle different checkpoint formats
            if isinstance(checkpoint, dict):
                if 'model_state_dict' in checkpoint:
                    state_dict = checkpoint['model_state_dict']
                    # Store additional model info if available
                    self.model_info = {
                        'epoch': checkpoint.get('epoch', 'unknown'),
                        'loss': checkpoint.get('loss', 'unknown'),
                        'optimizer': checkpoint.get('optimizer_state_dict') is not None,
                        'model_architecture': 'CRAFT'
                    }
                elif 'state_dict' in checkpoint:
                    state_dict = checkpoint['state_dict']
                else:
                    state_dict = checkpoint
            else:
                state_dict = checkpoint
                self.model_info = {'model_architecture': 'CRAFT'}
            
            # Load state dict
            self.model.load_state_dict(state_dict, strict=False)
            
            # Move model to device
            self.model = self.model.to(self.device)
            self.model.eval()
            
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
                "message": f"Custom CRAFT model loaded successfully on {self.device_type.upper()}",
                "device": str(self.device),
                "device_type": self.device_type,
                "model_path": model_path,
                "model_info": self.model_info,
                "config": config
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
        """Unload model and free memory"""
        try:
            if self.model is not None:
                del self.model
                self.model = None
            
            if self.reader is not None:
                del self.reader
                self.reader = None
            
            self.is_loaded = False
            self.model_path = None
            self.model_info = {}
            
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
    
    def _preprocess_image(self, image: np.ndarray, canvas_size: int = 1280, mag_ratio: float = 1.5):
        """Preprocess image for CRAFT detection"""
        img_resized, target_ratio, size_heatmap = self._resize_aspect_ratio(
            image, canvas_size, interpolation=cv2.INTER_LINEAR, mag_ratio=mag_ratio
        )
        
        # Normalize
        img_resized = img_resized.astype(np.float32)
        img_resized /= 255.0
        img_resized -= np.array([0.485, 0.456, 0.406])
        img_resized /= np.array([0.229, 0.224, 0.225])
        
        # Convert to tensor
        img_tensor = torch.from_numpy(img_resized).permute(2, 0, 1).unsqueeze(0)
        
        return img_tensor, target_ratio, size_heatmap
    
    def _resize_aspect_ratio(self, img, square_size, interpolation, mag_ratio=1):
        """Resize image while maintaining aspect ratio"""
        height, width, channel = img.shape
        
        # magnify image size
        target_size = mag_ratio * max(height, width)
        
        # set original image size
        if target_size > square_size:
            target_size = square_size
        
        ratio = target_size / max(height, width)
        target_h, target_w = int(height * ratio), int(width * ratio)
        
        # make divisible by 32
        target_h = target_h // 32 * 32
        target_w = target_w // 32 * 32
        
        resized = cv2.resize(img, (target_w, target_h), interpolation=interpolation)
        
        # make canvas and paste image
        target_h32, target_w32 = target_h, target_w
        if target_h % 32 != 0:
            target_h32 = target_h + (32 - target_h % 32)
        if target_w % 32 != 0:
            target_w32 = target_w + (32 - target_w % 32)
            
        resized_32 = np.zeros((target_h32, target_w32, channel), dtype=np.uint8)
        resized_32[:target_h, :target_w, :] = resized
        
        size_heatmap = (int(target_w32 / 2), int(target_h32 / 2))
        
        return resized_32, ratio, size_heatmap
    
    def _postprocess_predictions(self, text_map, link_map, text_threshold, link_threshold, low_text):
        """Postprocess CRAFT predictions to get bounding boxes"""
        try:
            # Convert tensors to numpy
            text_score = text_map.cpu().numpy()[0, 0, :, :]
            link_score = link_map.cpu().numpy()[0, 0, :, :]
            
            # Apply thresholds
            text_score_comb = np.clip(text_score, 0, 1)
            link_score_comb = np.clip(link_score, 0, 1)
            
            # Get connected components
            text_score_comb = (text_score_comb > text_threshold).astype(np.uint8)
            
            # Find contours
            contours, _ = cv2.findContours(text_score_comb, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
            
            # Convert contours to bounding boxes
            detections = []
            for i, contour in enumerate(contours):
                # Get bounding rectangle
                rect = cv2.minAreaRect(contour)
                box = cv2.boxPoints(rect)
                box = np.int0(box)
                
                # Calculate confidence as average text score in the region
                mask = np.zeros(text_score.shape, dtype=np.uint8)
                cv2.fillPoly(mask, [box], 1)
                confidence = float(np.mean(text_score[mask == 1]))
                
                if confidence > text_threshold:
                    # Convert box to flat coordinates
                    flat_box = []
                    for point in box:
                        flat_box.extend([int(point[0] * 2), int(point[1] * 2)])  # Scale back to original heatmap size
                    
                    detections.append({
                        "id": i,
                        "bbox": flat_box,
                        "confidence": confidence,
                        "text_region": True,
                        "device_type": self.device_type
                    })
            
            return detections
            
        except Exception as e:
            logger.error(f"Error in postprocessing: {str(e)}")
            return []
    
    def detect_text(self, image: np.ndarray, config: Dict[str, Any]) -> Dict[str, Any]:
        """Run CRAFT text detection with loaded model"""
        if not self.is_loaded or self.model is None:
            return {
                "success": False,
                "message": "Custom CRAFT model not loaded",
                "detections": []
            }
        
        try:
            start_time = time.time()
            
            height, width = image.shape[:2]
            logger.info(f"Processing image: {width}x{height} on {self.device_type}")
            
            # Preprocess image
            img_tensor, target_ratio, size_heatmap = self._preprocess_image(
                image, 
                canvas_size=config.get('canvas_size', 1280),
                mag_ratio=config.get('mag_ratio', 1.5)
            )
            
            # Move to device
            img_tensor = img_tensor.to(self.device)
            
            # Run inference
            with torch.no_grad():
                text_map, link_map = self.model(img_tensor)
            
            # Postprocess to get detections
            detections = self._postprocess_predictions(
                text_map, 
                link_map,
                text_threshold=config.get('text_threshold', 0.7),
                link_threshold=config.get('link_threshold', 0.4),
                low_text=config.get('low_text', 0.4)
            )
            
            # Scale detections back to original image size
            for detection in detections:
                bbox = detection['bbox']
                for i in range(0, len(bbox), 2):
                    bbox[i] = int(bbox[i] / target_ratio)  # x coordinate
                    bbox[i + 1] = int(bbox[i + 1] / target_ratio)  # y coordinate
            
            processing_time = (time.time() - start_time) * 1000
            logger.info(f"CRAFT detection found {len(detections)} text regions in {processing_time:.2f}ms")
            
            return {
                "success": True,
                "detections": detections,
                "processing_time": processing_time,
                "device_used": str(self.device),
                "device_type": self.device_type,
                "image_size": [width, height],
                "config": config,
                "model_info": self.model_info
            }
            
        except Exception as e:
            logger.error(f"Error in CRAFT text detection: {str(e)}")
            logger.error(traceback.format_exc())
            return {
                "success": False,
                "message": f"Error in CRAFT text detection: {str(e)}",
                "detections": [],
                "device_type": self.device_type
            }
    
    def process_batch(self, images: List[np.ndarray], config: Dict[str, Any]) -> List[Dict[str, Any]]:
        """Process multiple images with custom CRAFT model"""
        if not self.is_loaded:
            return [{
                "success": False,
                "message": "Custom CRAFT model not loaded",
                "detections": []
            } for _ in images]
        
        results = []
        total_start = time.time()
        
        for i, image in enumerate(images):
            logger.info(f"Processing image {i+1}/{len(images)} with custom CRAFT")
            result = self.detect_text(image, config)
            result["batch_index"] = i
            results.append(result)
        
        total_time = (time.time() - total_start) * 1000
        logger.info(f"Batch processing completed in {total_time:.2f}ms")
        
        return results

# Global instance
craft_service = CraftService()

def get_craft_service() -> CraftService:
    """Get the global CRAFT service instance"""
    return craft_service