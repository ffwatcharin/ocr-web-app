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

class VGG16BN(nn.Module):
    """VGG16 backbone with BatchNorm for CRAFT"""
    def __init__(self, pretrained=True, freeze=True):
        super(VGG16BN, self).__init__()
        
        import torchvision.models as models
        from packaging import version
        import torchvision
        
        if version.parse(torchvision.__version__) >= version.parse('0.13'):
            vgg_pretrained_features = models.vgg16_bn(
                weights=models.VGG16_BN_Weights.DEFAULT if pretrained else None
            ).features
        else:
            models.vgg.model_urls['vgg16_bn'] = models.vgg.model_urls['vgg16_bn'].replace('https://', 'http://')
            vgg_pretrained_features = models.vgg16_bn(pretrained=pretrained).features
        
        self.slice1 = torch.nn.Sequential()
        self.slice2 = torch.nn.Sequential()
        self.slice3 = torch.nn.Sequential()
        self.slice4 = torch.nn.Sequential()
        self.slice5 = torch.nn.Sequential()
        
        for x in range(12):         # conv2_2
            self.slice1.add_module(str(x), vgg_pretrained_features[x])
        for x in range(12, 19):         # conv3_3
            self.slice2.add_module(str(x), vgg_pretrained_features[x])
        for x in range(19, 29):         # conv4_3
            self.slice3.add_module(str(x), vgg_pretrained_features[x])
        for x in range(29, 39):         # conv5_3
            self.slice4.add_module(str(x), vgg_pretrained_features[x])

        # fc6, fc7 without atrous conv
        self.slice5 = torch.nn.Sequential(
                nn.MaxPool2d(kernel_size=3, stride=1, padding=1),
                nn.Conv2d(512, 1024, kernel_size=3, padding=6, dilation=6),
                nn.Conv2d(1024, 1024, kernel_size=1)
        )

        if not pretrained:
            self._initialize_weights(self.slice1.modules())
            self._initialize_weights(self.slice2.modules())
            self._initialize_weights(self.slice3.modules())
            self._initialize_weights(self.slice4.modules())

        self._initialize_weights(self.slice5.modules())

        if freeze:
            for param in self.slice1.parameters():
                param.requires_grad = False

    def _initialize_weights(self, modules):
        for m in modules:
            if isinstance(m, nn.Conv2d):
                nn.init.xavier_uniform_(m.weight.data)
                if m.bias is not None:
                    m.bias.data.zero_()
            elif isinstance(m, nn.BatchNorm2d):
                m.weight.data.fill_(1)
                m.bias.data.zero_()
            elif isinstance(m, nn.Linear):
                m.weight.data.normal_(0, 0.01)
                m.bias.data.zero_()

    def forward(self, X):
        h = self.slice1(X)
        h_relu2_2 = h
        h = self.slice2(h)
        h_relu3_2 = h
        h = self.slice3(h)
        h_relu4_3 = h
        h = self.slice4(h)
        h_relu5_3 = h
        h = self.slice5(h)
        h_fc7 = h
        return h_fc7, h_relu5_3, h_relu4_3, h_relu3_2, h_relu2_2

class DoubleConv(nn.Module):
    def __init__(self, in_ch, mid_ch, out_ch):
        super(DoubleConv, self).__init__()
        self.conv = nn.Sequential(
            nn.Conv2d(in_ch + mid_ch, mid_ch, kernel_size=1),
            nn.BatchNorm2d(mid_ch),
            nn.ReLU(inplace=True),
            nn.Conv2d(mid_ch, out_ch, kernel_size=3, padding=1),
            nn.BatchNorm2d(out_ch),
            nn.ReLU(inplace=True)
        )

    def forward(self, x):
        x = self.conv(x)
        return x

class CRAFT(nn.Module):
    """Proper CRAFT Text Detection Network"""
    def __init__(self, pretrained=True, freeze=False, amp=False):
        super(CRAFT, self).__init__()
        
        self.amp = amp
        
        """ Base network """
        self.basenet = VGG16BN(pretrained, freeze)

        """ U network """
        self.upconv1 = DoubleConv(1024, 512, 256)
        self.upconv2 = DoubleConv(512, 256, 128)
        self.upconv3 = DoubleConv(256, 128, 64)
        self.upconv4 = DoubleConv(128, 64, 32)

        num_class = 2
        self.conv_cls = nn.Sequential(
            nn.Conv2d(32, 32, kernel_size=3, padding=1), nn.ReLU(inplace=True),
            nn.Conv2d(32, 32, kernel_size=3, padding=1), nn.ReLU(inplace=True),
            nn.Conv2d(32, 16, kernel_size=3, padding=1), nn.ReLU(inplace=True),
            nn.Conv2d(16, 16, kernel_size=1), nn.ReLU(inplace=True),
            nn.Conv2d(16, num_class, kernel_size=1),
        )

        self._initialize_weights(self.upconv1.modules())
        self._initialize_weights(self.upconv2.modules())
        self._initialize_weights(self.upconv3.modules())
        self._initialize_weights(self.upconv4.modules())
        self._initialize_weights(self.conv_cls.modules())
        
    def _initialize_weights(self, modules):
        for m in modules:
            if isinstance(m, nn.Conv2d):
                nn.init.xavier_uniform_(m.weight.data)
                if m.bias is not None:
                    m.bias.data.zero_()
            elif isinstance(m, nn.BatchNorm2d):
                m.weight.data.fill_(1)
                m.bias.data.zero_()
            elif isinstance(m, nn.Linear):
                m.weight.data.normal_(0, 0.01)
                m.bias.data.zero_()
        
    def forward(self, x):
        """ Base network """
        if self.amp:
            with torch.cuda.amp.autocast():
                sources = self.basenet(x)

                """ U network """
                y = torch.cat([sources[0], sources[1]], dim=1)
                y = self.upconv1(y)

                y = torch.nn.functional.interpolate(y, size=sources[2].size()[2:], mode='bilinear', align_corners=False)
                y = torch.cat([y, sources[2]], dim=1)
                y = self.upconv2(y)

                y = torch.nn.functional.interpolate(y, size=sources[3].size()[2:], mode='bilinear', align_corners=False)
                y = torch.cat([y, sources[3]], dim=1)
                y = self.upconv3(y)

                y = torch.nn.functional.interpolate(y, size=sources[4].size()[2:], mode='bilinear', align_corners=False)
                y = torch.cat([y, sources[4]], dim=1)
                feature = self.upconv4(y)

                y = self.conv_cls(feature)

                return y.permute(0,2,3,1), feature
        else:
            sources = self.basenet(x)

            """ U network """
            y = torch.cat([sources[0], sources[1]], dim=1)
            y = self.upconv1(y)

            y = torch.nn.functional.interpolate(y, size=sources[2].size()[2:], mode='bilinear', align_corners=False)
            y = torch.cat([y, sources[2]], dim=1)
            y = self.upconv2(y)

            y = torch.nn.functional.interpolate(y, size=sources[3].size()[2:], mode='bilinear', align_corners=False)
            y = torch.cat([y, sources[3]], dim=1)
            y = self.upconv3(y)

            y = torch.nn.functional.interpolate(y, size=sources[4].size()[2:], mode='bilinear', align_corners=False)
            y = torch.cat([y, sources[4]], dim=1)
            feature = self.upconv4(y)

            y = self.conv_cls(feature)

            return y.permute(0, 2, 3, 1), feature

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
        """Load custom CRAFT model with proper module prefix handling"""
        try:
            logger.info(f"Loading CRAFT model from: {model_path}")
            logger.info(f"Target device: {self.device} ({self.device_type})")
            
            # Check if model file exists
            if not os.path.exists(model_path):
                raise FileNotFoundError(f"Model file not found: {model_path}")
            
            # Load model weights
            if self.device_type == 'cpu':
                checkpoint = torch.load(model_path, map_location='cpu')
            else:
                checkpoint = torch.load(model_path, map_location=self.device)
            
            # Handle different checkpoint formats
            if isinstance(checkpoint, dict):
                if 'craft' in checkpoint:
                    # Standard CRAFT model from training
                    logger.info("Detected standard CRAFT model architecture from training")
                    state_dict = checkpoint['craft']
                    self.model_info = {
                        'epoch': checkpoint.get('iter', 'unknown'),
                        'model_architecture': 'Standard CRAFT (Trained)',
                        'checkpoint_keys': list(checkpoint.keys()),
                        'optimizer_available': 'optimizer' in checkpoint
                    }
                    
                    # Initialize proper CRAFT model
                    self.model = CRAFT(pretrained=False, freeze=False, amp=False)
                    
                    # *** FIX: Handle module prefix in state_dict ***
                    if any(key.startswith('module.') for key in state_dict.keys()):
                        logger.info("Removing 'module.' prefix from state_dict keys")
                        # Remove 'module.' prefix from all keys
                        new_state_dict = {}
                        for key, value in state_dict.items():
                            new_key = key.replace('module.', '') if key.startswith('module.') else key
                            new_state_dict[new_key] = value
                        state_dict = new_state_dict
                    
                    # Load the state dict
                    try:
                        self.model.load_state_dict(state_dict, strict=True)
                        logger.info("Standard CRAFT model loaded successfully with strict=True")
                    except Exception as e:
                        logger.warning(f"Strict loading failed: {e}")
                        # Try non-strict loading
                        self.model.load_state_dict(state_dict, strict=False)
                        logger.info("Standard CRAFT model loaded successfully with strict=False")
                        
                elif 'model_state_dict' in checkpoint:
                    # Custom CRAFT model
                    logger.info("Detected custom CRAFT model architecture")
                    state_dict = checkpoint['model_state_dict']
                    
                    # Handle module prefix here too
                    if any(key.startswith('module.') for key in state_dict.keys()):
                        logger.info("Removing 'module.' prefix from state_dict keys")
                        new_state_dict = {}
                        for key, value in state_dict.items():
                            new_key = key.replace('module.', '') if key.startswith('module.') else key
                            new_state_dict[new_key] = value
                        state_dict = new_state_dict
                    
                    self.model_info = {
                        'epoch': checkpoint.get('epoch', 'unknown'),
                        'loss': checkpoint.get('loss', 'unknown'),
                        'optimizer': checkpoint.get('optimizer_state_dict') is not None,
                        'model_architecture': 'Custom CRAFT'
                    }
                    # Initialize custom CRAFT model
                    self.model = CRAFT(pretrained=False, freeze=False)
                    self.model.load_state_dict(state_dict, strict=False)
                elif 'state_dict' in checkpoint:
                    state_dict = checkpoint['state_dict']
                    
                    # Handle module prefix
                    if any(key.startswith('module.') for key in state_dict.keys()):
                        logger.info("Removing 'module.' prefix from state_dict keys")
                        new_state_dict = {}
                        for key, value in state_dict.items():
                            new_key = key.replace('module.', '') if key.startswith('module.') else key
                            new_state_dict[new_key] = value
                        state_dict = new_state_dict
                        
                    self.model_info = {'model_architecture': 'CRAFT'}
                    # Initialize custom CRAFT model
                    self.model = CRAFT(pretrained=False, freeze=False)
                    self.model.load_state_dict(state_dict, strict=False)
                else:
                    state_dict = checkpoint
                    
                    # Handle module prefix
                    if any(key.startswith('module.') for key in state_dict.keys()):
                        logger.info("Removing 'module.' prefix from state_dict keys")
                        new_state_dict = {}
                        for key, value in state_dict.items():
                            new_key = key.replace('module.', '') if key.startswith('module.') else key
                            new_state_dict[new_key] = value
                        state_dict = new_state_dict
                        
                    self.model_info = {'model_architecture': 'CRAFT'}
                    # Initialize custom CRAFT model
                    self.model = CRAFT(pretrained=False, freeze=False)
                    self.model.load_state_dict(state_dict, strict=False)
            else:
                state_dict = checkpoint
                
                # Handle module prefix
                if any(key.startswith('module.') for key in state_dict.keys()):
                    logger.info("Removing 'module.' prefix from state_dict keys")
                    new_state_dict = {}
                    for key, value in state_dict.items():
                        new_key = key.replace('module.', '') if key.startswith('module.') else key
                        new_state_dict[new_key] = value
                    state_dict = new_state_dict
                    
                self.model_info = {'model_architecture': 'CRAFT'}
                # Initialize custom CRAFT model
                self.model = CRAFT(pretrained=False, freeze=False)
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
    
    def _get_detection_boxes(self, textmap, linkmap, text_threshold, link_threshold, low_text):
        """Get detection boxes using CRAFT postprocessing logic with debug info"""
        try:
            # Convert tensors to numpy
            text_score = textmap.cpu().numpy()[0, :, :, 0]
            link_score = linkmap.cpu().numpy()[0, :, :, 1]
            
            # *** ADD DEBUG INFO ***
            logger.info(f"Text score map shape: {text_score.shape}")
            logger.info(f"Text score range: [{text_score.min():.4f}, {text_score.max():.4f}]")
            logger.info(f"Link score range: [{link_score.min():.4f}, {link_score.max():.4f}]")
            logger.info(f"Thresholds - text: {text_threshold}, link: {link_threshold}, low: {low_text}")
            
            # Count pixels above threshold
            text_pixels_above_threshold = (text_score > text_threshold).sum()
            link_pixels_above_threshold = (link_score > link_threshold).sum()
            low_text_pixels = (text_score > low_text).sum()
            logger.info(f"Pixels above threshold - text: {text_pixels_above_threshold}, link: {link_pixels_above_threshold}, low_text: {low_text_pixels}")
            
            # Ensure both scores have the same shape
            if text_score.shape != link_score.shape:
                # Resize link_score to match text_score shape
                link_score = cv2.resize(link_score, (text_score.shape[1], text_score.shape[0]))
            
            # Apply thresholds
            ret, text_score_comb = cv2.threshold(text_score, low_text, 1, 0)
            ret, link_score_comb = cv2.threshold(link_score, link_threshold, 1, 0)
            
            text_score_comb = np.clip(text_score_comb + link_score_comb, 0, 1)
            nLabels, labels, stats, centroids = cv2.connectedComponentsWithStats(
                text_score_comb.astype(np.uint8), connectivity=4
            )
            
            logger.info(f"Found {nLabels-1} connected components after combining scores")
            
            detections = []
            for k in range(1, nLabels):
                # size filtering
                size = stats[k, cv2.CC_STAT_AREA]
                logger.info(f"Component {k}: size={size}")
                
                if size < 10: 
                    logger.info(f"Component {k} rejected: size too small ({size})")
                    continue

                # thresholding
                max_text_score = np.max(text_score[labels == k])
                logger.info(f"Component {k}: max_text_score={max_text_score:.4f}, threshold={text_threshold}")
                
                if max_text_score < text_threshold: 
                    logger.info(f"Component {k} rejected: max_text_score too low ({max_text_score:.4f})")
                    continue

                # make segmentation map
                segmap = np.zeros(text_score.shape, dtype=np.uint8)
                segmap[labels == k] = 255
                segmap[np.logical_and(link_score_comb == 1, text_score_comb == 0)] = 0
                
                x, y = stats[k, cv2.CC_STAT_LEFT], stats[k, cv2.CC_STAT_TOP]
                w, h = stats[k, cv2.CC_STAT_WIDTH], stats[k, cv2.CC_STAT_HEIGHT]
                
                # make box
                np_contours = np.roll(np.array(np.where(segmap != 0)), 1, axis=0).transpose().reshape(-1, 2)
                if len(np_contours) > 0:
                    rectangle = cv2.minAreaRect(np_contours)
                    box = cv2.boxPoints(rectangle)
                    
                    # align diamond-shape
                    w_box, h_box = np.linalg.norm(box[0] - box[1]), np.linalg.norm(box[1] - box[2])
                    box_ratio = max(w_box, h_box) / (min(w_box, h_box) + 1e-5)
                    if abs(1 - box_ratio) <= 0.1:
                        l, r = min(np_contours[:, 0]), max(np_contours[:, 0])
                        t, b = min(np_contours[:, 1]), max(np_contours[:, 1])
                        box = np.array([[l, t], [r, t], [r, b], [l, b]], dtype=np.float32)

                    # make clock-wise order
                    startidx = box.sum(axis=1).argmin()
                    box = np.roll(box, 4 - startidx, 0)
                    
                    # Calculate confidence as average text score in the region
                    mask = np.zeros(text_score.shape, dtype=np.uint8)
                    cv2.fillPoly(mask, [box.astype(np.int32)], 1)
                    confidence = float(np.mean(text_score[mask == 1]))
                    
                    # Convert box to flat coordinates
                    flat_box = []
                    for point in box:
                        flat_box.extend([int(point[0] * 2), int(point[1] * 2)])  # Scale back to original heatmap size
                    
                    logger.info(f"Component {k} ACCEPTED: confidence={confidence:.4f}, box={flat_box}")
                    
                    detections.append({
                        "id": k,
                        "bbox": flat_box,
                        "confidence": confidence,
                        "text_region": True,
                        "device_type": self.device_type
                    })
            
            logger.info(f"Final detections: {len(detections)}")
            return detections
            
        except Exception as e:
            logger.error(f"Error in postprocessing: {str(e)}")
            logger.error(traceback.format_exc())
            return []
    
    def detect_text(self, image: np.ndarray, config: Dict[str, Any]) -> Dict[str, Any]:
        """Run CRAFT text detection with loaded model"""
        if not self.is_loaded or self.model is None:
            return {
                "success": False,
                "message": "Custom CRAFT model not loaded",
                "detections": []
            }
        
        # Log which model is being used
        logger.info(f"Using CRAFT model: {self.model_path}")
        logger.info(f"Model info: {self.model_info}")
        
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
            detections = self._get_detection_boxes(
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
                "model_info": self.model_info,
                "model_path": self.model_path,
                "model_name": os.path.basename(self.model_path) if self.model_path else None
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