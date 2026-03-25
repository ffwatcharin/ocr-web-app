import cv2
import numpy as np
import easyocr
import pytesseract
import time
import base64
from typing import List, Dict, Any

# Initialize EasyOCR reader (use CPU to avoid GPU memory issues)
reader = easyocr.Reader(['th', 'en'], gpu=False)

def get_base64_image(image):
    """Helper function to convert image to base64"""
    _, buffer = cv2.imencode('.jpg', image)
    base64_image = base64.b64encode(buffer).decode('utf-8')
    return f"data:image/jpeg;base64,{base64_image}"

def process_image_with_easyocr(image):
    """Process image with EasyOCR"""
    try:
        result = reader.readtext(image)
        processed_result = []

        for detection in result:
            box = detection[0]
            text = detection[1]
            confidence = detection[2]

            # Handle both nested and flat coordinate formats
            flat_box = []
            for point in box:
                if isinstance(point, (list, tuple)):
                    flat_box.extend([int(coord) for coord in point])
                else:
                    flat_box.append(int(point))

            processed_result.append({
                "coordinates": flat_box,
                "text": text,
                "confidence": confidence
            })

        return processed_result
    except Exception as e:
        print(f"EasyOCR processing error: {e}")
        import traceback
        traceback.print_exc()
        return []

def process_image_with_tesseract(image):
    """Process image with Tesseract"""
    try:
        text = pytesseract.image_to_string(image, lang='tha+eng').strip()
        boxes_data = pytesseract.image_to_data(image, lang='tha+eng', output_type=pytesseract.Output.DICT)
        boxes = []
        
        for i in range(len(boxes_data['text'])):
            if boxes_data['text'][i].strip() != '':
                x = boxes_data['left'][i]
                y = boxes_data['top'][i]
                w = boxes_data['width'][i]
                h = boxes_data['height'][i]
                boxes.append([[x, y], [x+w, y], [x+w, y+h], [x, y+h]])
        
        return text, boxes
    except Exception as e:
        return "", []

def process_image_with_custom_models(image, custom_reader=None):
    """Process image with custom models"""
    try:
        if custom_reader:
            results = custom_reader.readtext(image, detail=1)
        else:
            results = reader.readtext(image, detail=1)
        
        text_results = []
        bounding_boxes = []
        total_confidence = 0
        
        for result in results:
            bbox, text, confidence = result
            text_results.append(text)
            bounding_boxes.append({
                "bbox": bbox,
                "text": text,
                "confidence": confidence
            })
            total_confidence += confidence
        
        extracted_text = "\n".join(text_results)
        avg_confidence = total_confidence / len(results) if results else 0
        
        return {
            "extracted_text": extracted_text,
            "confidence": avg_confidence,
            "bounding_boxes": bounding_boxes,
            "total_detections": len(results)
        }
    except Exception as e:
        return {
            "extracted_text": "",
            "confidence": 0,
            "bounding_boxes": [],
            "total_detections": 0
        } 