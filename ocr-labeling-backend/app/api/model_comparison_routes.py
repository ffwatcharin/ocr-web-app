"""
Model Comparison API Routes
Provides endpoints for comparing multiple OCR models with custom parameters
"""

from fastapi import APIRouter, File, UploadFile, Form, HTTPException
from fastapi.responses import JSONResponse
import cv2
import numpy as np
import easyocr
import torch
import time
import base64
from typing import Optional, List, Dict, Any
import os
from pathlib import Path

# Import CRAFT model from craft_service
import sys
sys.path.append(str(Path(__file__).parent.parent))
from services.craft_service import CRAFT

router = APIRouter()

# Model paths
MODEL_DIR = Path("/Users/admin/coding/vscode/ocr-web-app/model")
BEST_MODEL_PATH = MODEL_DIR / "best.pth"
HORIZONTAL_MODEL_PATH = MODEL_DIR / "horizontal.pth"
VERTICAL_MODEL_PATH = MODEL_DIR / "vertical.pth"

# Cache for model readers
model_readers = {}

def get_detector(model_path):
    """Load detector from model file"""
    try:
        if not os.path.exists(model_path):
            raise FileNotFoundError(f"Model file not found: {model_path}")

        # Create CRAFT model
        craft_model = CRAFT(pretrained=False, freeze=False)
        craft_model.eval()

        # Load the weights
        save_pth = torch.load(model_path, map_location='cpu')

        # Extract the state_dict
        if isinstance(save_pth, dict):
            if "craft" in save_pth:
                # If wrapped in dict with "craft" key, it might be a state_dict or model
                state_dict = save_pth["craft"]
            elif "state_dict" in save_pth:
                # If wrapped with "state_dict" key
                state_dict = save_pth["state_dict"]
            else:
                # Assume the dict itself is the state_dict
                state_dict = save_pth
        else:
            # If it's already a state_dict or OrderedDict
            state_dict = save_pth

        # Remove 'module.' prefix if present (from DataParallel)
        from collections import OrderedDict
        new_state_dict = OrderedDict()
        for key, value in state_dict.items():
            if key.startswith('module.'):
                # Remove 'module.' prefix
                new_key = key[7:]
                new_state_dict[new_key] = value
            else:
                new_state_dict[key] = value

        # Load the state dict into the model
        craft_model.load_state_dict(new_state_dict)

        return craft_model
    except Exception as e:
        print(f"Error loading detector from {model_path}: {e}")
        import traceback
        traceback.print_exc()
        raise

def get_textbox(detector, image, canvas_size, mag_ratio, text_threshold, link_threshold, low_text, poly=False, device='cpu'):
    """Get text boxes from detector"""
    from easyocr.craft_utils import getDetBoxes, adjustResultCoordinates
    from easyocr.imgproc import resize_aspect_ratio, normalizeMeanVariance

    # Resize
    img_resized, target_ratio, size_heatmap = resize_aspect_ratio(
        image, canvas_size, interpolation=cv2.INTER_LINEAR, mag_ratio=mag_ratio
    )
    ratio_h = ratio_w = 1 / target_ratio

    # Preprocessing
    x = normalizeMeanVariance(img_resized)
    x = torch.from_numpy(x).permute(2, 0, 1)    # [h, w, c] to [c, h, w]
    x = x.unsqueeze(0)                           # [c, h, w] to [b, c, h, w]

    # Forward pass
    with torch.no_grad():
        y, feature = detector(x)

    # Get score maps
    score_text = y[0, :, :, 0].cpu().numpy()
    score_link = y[0, :, :, 1].cpu().numpy()

    # Post-processing
    boxes, polys, mapper = getDetBoxes(
        score_text, score_link, text_threshold, link_threshold, low_text, poly
    )

    # Coordinate adjustment
    boxes = adjustResultCoordinates(boxes, ratio_w, ratio_h)
    polys = adjustResultCoordinates(polys, ratio_w, ratio_h)

    for k in range(len(polys)):
        if polys[k] is None:
            polys[k] = boxes[k]

    return boxes, polys

def run_ocr_with_custom_model(image, model_path: str, params: dict):
    """Run OCR with custom CRAFT model and EasyOCR recognizer"""
    try:
        # Load custom detector
        custom_detector = get_detector(str(model_path))

        # Get text boxes using custom detector
        boxes, polys = get_textbox(
            custom_detector,
            image,
            params.get('canvas_size', 2560),
            params.get('mag_ratio', 1.8),
            params.get('text_threshold', 0.65),
            params.get('link_threshold', 0.2),
            params.get('low_text', 0.6)
        )

        # Initialize EasyOCR reader for recognition only
        reader = easyocr.Reader(
            lang_list=["th", "en"],
            gpu=False,
            detector=False
        )

        # Run recognition on detected boxes
        results = []
        for i, box in enumerate(boxes):
            try:
                # Convert to numpy array if needed
                if not isinstance(box, np.ndarray):
                    box = np.array(box)

                # Get coordinates
                if box.ndim == 2:
                    # Box is [[x1,y1], [x2,y2], [x3,y3], [x4,y4]]
                    x_min = int(np.min(box[:, 0]))
                    y_min = int(np.min(box[:, 1]))
                    x_max = int(np.max(box[:, 0]))
                    y_max = int(np.max(box[:, 1]))
                else:
                    # Box might be flat [x1,y1,x2,y2,x3,y3,x4,y4]
                    x_coords = [box[j] for j in range(0, len(box), 2)]
                    y_coords = [box[j] for j in range(1, len(box), 2)]
                    x_min = int(min(x_coords))
                    y_min = int(min(y_coords))
                    x_max = int(max(x_coords))
                    y_max = int(max(y_coords))

                # Add margin
                margin = params.get('add_margin', 0.4)
                height, width = image.shape[:2]
                x_margin = int((x_max - x_min) * margin / 2)
                y_margin = int((y_max - y_min) * margin / 2)

                x_min = max(0, x_min - x_margin)
                y_min = max(0, y_min - y_margin)
                x_max = min(width, x_max + x_margin)
                y_max = min(height, y_max + y_margin)

                # Crop region
                crop = image[y_min:y_max, x_min:x_max]

                if crop.size == 0:
                    continue

                # Recognize text
                try:
                    recognition_result = reader.recognize(
                        crop,
                        batch_size=1,
                        paragraph=False
                    )

                    if recognition_result and len(recognition_result) > 0:
                        text = recognition_result[0][1]
                        confidence = recognition_result[0][2]
                    else:
                        text = ""
                        confidence = 0.0

                    # Convert box to proper format for output
                    if box.ndim == 2:
                        box_list = box.tolist()
                    else:
                        box_list = box.tolist()

                    results.append([box_list, text, confidence])
                except Exception as recog_error:
                    print(f"Recognition error for box {i}: {recog_error}")
                    # If recognition fails, add empty result
                    if box.ndim == 2:
                        box_list = box.tolist()
                    else:
                        box_list = box.tolist()
                    results.append([box_list, "", 0.0])
            except Exception as box_error:
                print(f"Error processing box {i}: {box_error}")
                continue

        return results
    except Exception as e:
        print(f"Error in OCR with custom model: {e}")
        import traceback
        traceback.print_exc()
        raise

@router.post("/compare")
async def compare_models(
    image: UploadFile = File(...),
    use_best: bool = Form(True),
    use_horizontal: bool = Form(True),
    use_vertical: bool = Form(True),
    use_easyocr: bool = Form(False),
    use_tesseract: bool = Form(False),
    text_threshold: float = Form(0.65),
    link_threshold: float = Form(0.2),
    low_text: float = Form(0.6),
    canvas_size: int = Form(2560),
    mag_ratio: float = Form(1.8),
    add_margin: float = Form(0.4),
):
    """
    Compare multiple OCR models with custom parameters
    """
    try:
        # Read image
        contents = await image.read()
        nparr = np.frombuffer(contents, np.uint8)
        img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)

        if img is None:
            raise HTTPException(status_code=400, detail="Invalid image file")

        # Get image dimensions
        height, width = img.shape[:2]

        # Convert image to base64 for frontend display
        _, buffer = cv2.imencode('.jpg', img)
        base64_image = base64.b64encode(buffer).decode('utf-8')

        # Parameters for all models
        params = {
            'text_threshold': text_threshold,
            'link_threshold': link_threshold,
            'low_text': low_text,
            'canvas_size': canvas_size,
            'mag_ratio': mag_ratio,
            'add_margin': add_margin
        }

        results = {}

        # Model configurations
        models_to_test = []
        if use_best and BEST_MODEL_PATH.exists():
            models_to_test.append(('best', BEST_MODEL_PATH))
        if use_horizontal and HORIZONTAL_MODEL_PATH.exists():
            models_to_test.append(('horizontal', HORIZONTAL_MODEL_PATH))
        if use_vertical and VERTICAL_MODEL_PATH.exists():
            models_to_test.append(('vertical', VERTICAL_MODEL_PATH))

        # Process each CRAFT model
        for model_name, model_path in models_to_test:
            start_time = time.time()

            try:
                # Run OCR with custom model
                ocr_results = run_ocr_with_custom_model(img, model_path, params)

                processing_time = time.time() - start_time

                # Process results
                detections = []
                texts = []
                total_confidence = 0

                for detection in ocr_results:
                    bbox, text, confidence = detection

                    # Convert bbox to flat coordinates
                    flat_bbox = []
                    if isinstance(bbox, list):
                        # Check if it's 2D (list of points) or flat (already flattened)
                        if len(bbox) > 0 and isinstance(bbox[0], (list, tuple)):
                            # 2D: [[x1,y1], [x2,y2], ...]
                            for point in bbox:
                                if isinstance(point, (list, tuple)) and len(point) >= 2:
                                    flat_bbox.extend([int(point[0]), int(point[1])])
                        else:
                            # Flat or 1D
                            flat_bbox = [int(coord) for coord in bbox]
                    elif isinstance(bbox, np.ndarray):
                        # NumPy array
                        if bbox.ndim == 2:
                            # 2D array
                            for i in range(len(bbox)):
                                flat_bbox.extend([int(bbox[i][0]), int(bbox[i][1])])
                        else:
                            # 1D array
                            flat_bbox = [int(x) for x in bbox]
                    else:
                        # Fallback
                        flat_bbox = []

                    detections.append({
                        'bbox': flat_bbox,
                        'text': text,
                        'confidence': float(confidence)
                    })

                    texts.append(text)
                    total_confidence += confidence

                avg_confidence = total_confidence / len(ocr_results) if ocr_results else 0

                results[model_name] = {
                    'detections': detections,
                    'extracted_text': '\n'.join(texts),
                    'total_detections': len(detections),
                    'average_confidence': float(avg_confidence),
                    'processing_time': float(processing_time),
                    'status': 'success'
                }

            except Exception as e:
                print(f"Error processing {model_name} model: {e}")
                import traceback
                traceback.print_exc()

                results[model_name] = {
                    'detections': [],
                    'extracted_text': '',
                    'total_detections': 0,
                    'average_confidence': 0,
                    'processing_time': 0,
                    'status': 'error',
                    'error': str(e)
                }

        # Process EasyOCR if requested
        if use_easyocr:
            start_time = time.time()
            try:
                reader = easyocr.Reader(['th', 'en'], gpu=False)
                ocr_results = reader.readtext(img)
                processing_time = time.time() - start_time

                detections = []
                texts = []
                total_confidence = 0

                for detection in ocr_results:
                    bbox, text, confidence = detection

                    # Convert bbox to flat format [x1, y1, x2, y2, x3, y3, x4, y4]
                    flat_bbox = []
                    for point in bbox:
                        flat_bbox.extend([int(point[0]), int(point[1])])

                    detections.append({
                        'bbox': flat_bbox,
                        'text': text,
                        'confidence': float(confidence)
                    })

                    texts.append(text)
                    total_confidence += confidence

                avg_confidence = total_confidence / len(ocr_results) if ocr_results else 0

                results['easyocr'] = {
                    'detections': detections,
                    'extracted_text': '\n'.join(texts),
                    'total_detections': len(detections),
                    'average_confidence': float(avg_confidence),
                    'processing_time': float(processing_time),
                    'status': 'success'
                }

            except Exception as e:
                print(f"Error processing EasyOCR: {e}")
                import traceback
                traceback.print_exc()

                results['easyocr'] = {
                    'detections': [],
                    'extracted_text': '',
                    'total_detections': 0,
                    'average_confidence': 0,
                    'processing_time': 0,
                    'status': 'error',
                    'error': str(e)
                }

        # Process Tesseract if requested
        if use_tesseract:
            start_time = time.time()
            try:
                import pytesseract
                from PIL import Image
                import io

                # Convert cv2 image to PIL
                pil_image = Image.fromarray(cv2.cvtColor(img, cv2.COLOR_BGR2RGB))

                # Get detailed OCR data with bounding boxes
                ocr_data = pytesseract.image_to_data(
                    pil_image,
                    lang='tha+eng',
                    output_type=pytesseract.Output.DICT
                )

                processing_time = time.time() - start_time

                detections = []
                texts = []
                total_confidence = 0
                valid_count = 0

                # Process each detected word
                for i in range(len(ocr_data['text'])):
                    text = ocr_data['text'][i].strip()
                    conf = float(ocr_data['conf'][i])

                    if text and conf > 0:  # Only include valid detections
                        x, y, w, h = (
                            int(ocr_data['left'][i]),
                            int(ocr_data['top'][i]),
                            int(ocr_data['width'][i]),
                            int(ocr_data['height'][i])
                        )

                        # Convert to 4-point format
                        flat_bbox = [
                            x, y,           # top-left
                            x + w, y,       # top-right
                            x + w, y + h,   # bottom-right
                            x, y + h        # bottom-left
                        ]

                        # Normalize confidence to 0-1 range
                        normalized_conf = conf / 100.0

                        detections.append({
                            'bbox': flat_bbox,
                            'text': text,
                            'confidence': normalized_conf
                        })

                        texts.append(text)
                        total_confidence += normalized_conf
                        valid_count += 1

                avg_confidence = total_confidence / valid_count if valid_count > 0 else 0

                results['tesseract'] = {
                    'detections': detections,
                    'extracted_text': ' '.join(texts),
                    'total_detections': len(detections),
                    'average_confidence': float(avg_confidence),
                    'processing_time': float(processing_time),
                    'status': 'success'
                }

            except Exception as e:
                print(f"Error processing Tesseract: {e}")
                import traceback
                traceback.print_exc()

                results['tesseract'] = {
                    'detections': [],
                    'extracted_text': '',
                    'total_detections': 0,
                    'average_confidence': 0,
                    'processing_time': 0,
                    'status': 'error',
                    'error': str(e)
                }

        return JSONResponse({
            'success': True,
            'image': f"data:image/jpeg;base64,{base64_image}",
            'image_dimensions': {
                'width': width,
                'height': height
            },
            'parameters': params,
            'results': results
        })

    except Exception as e:
        print(f"Error in model comparison: {e}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/available-models")
async def get_available_models():
    """Get list of available models"""
    models = []

    if BEST_MODEL_PATH.exists():
        models.append({
            'name': 'best',
            'path': str(BEST_MODEL_PATH),
            'size': BEST_MODEL_PATH.stat().st_size
        })

    if HORIZONTAL_MODEL_PATH.exists():
        models.append({
            'name': 'horizontal',
            'path': str(HORIZONTAL_MODEL_PATH),
            'size': HORIZONTAL_MODEL_PATH.stat().st_size
        })

    if VERTICAL_MODEL_PATH.exists():
        models.append({
            'name': 'vertical',
            'path': str(VERTICAL_MODEL_PATH),
            'size': VERTICAL_MODEL_PATH.stat().st_size
        })

    return JSONResponse({
        'success': True,
        'models': models
    })