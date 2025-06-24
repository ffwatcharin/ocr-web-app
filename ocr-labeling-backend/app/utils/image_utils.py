import os
import cv2
import numpy as np
from PIL import Image as PILImage

# Fix for PIL.Image.ANTIALIAS issue in Python 3.13
if not hasattr(PILImage, 'ANTIALIAS'):
    PILImage.ANTIALIAS = PILImage.LANCZOS

def get_image_info_from_file(file_path: str):
    """Extract image information from file"""
    try:
        with PILImage.open(file_path) as img:
            width, height = img.size
            return width, height
    except Exception as e:
        return None, None

def load_image_from_path(image_path: str):
    """Load image from file path or database path"""
    if image_path.startswith("database://"):
        # This should be handled by the calling function
        return None, None
    else:
        if not os.path.exists(image_path):
            return None, None
        
        image = cv2.imread(image_path)
        if image is None:
            return None, None
        
        return image, os.path.basename(image_path)

def load_image_from_bytes(image_data: bytes):
    """Load image from bytes data"""
    try:
        nparr = np.frombuffer(image_data, np.uint8)
        image = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
        return image
    except Exception as e:
        return None 