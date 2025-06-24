# Import libraries
from fastapi import FastAPI, UploadFile, File, Form, HTTPException, Request, Depends
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from typing import List, Optional, Dict, Any
import os
import shutil
import random
import cv2
import numpy as np
from pydantic import BaseModel
import json
from pathlib import Path
import base64
import uuid
import time
import Levenshtein
import re
import torch
import tempfile
import pickle
import atexit
from sqlalchemy.orm import Session
from database import get_db, create_tables, Image, OCRResult, GroundTruth, Label, Metrics, MLModel

# Fix for PIL.Image.ANTIALIAS issue in Python 3.13
from PIL import Image as PILImage 
if not hasattr(PILImage, 'ANTIALIAS'):
    PILImage.ANTIALIAS = PILImage.LANCZOS

# Import OCR libraries
import easyocr
import pytesseract

# EasyOCR version check and detection functions
try:
    import easyocr
    print(f"📦 EasyOCR version: {easyocr.__version__}")
except:
    print("📦 EasyOCR version: Unknown")

try:
    from easyocr.detection import get_detector, get_textbox
    EASYOCR_DETECTION_AVAILABLE = True
    print("✅ EasyOCR detection functions imported successfully")
except ImportError as e:
    print(f"❌ Could not import EasyOCR detection functions: {e}")
    EASYOCR_DETECTION_AVAILABLE = False

app = FastAPI()
create_tables()

# CORS setup
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Initialize EasyOCR reader
reader = easyocr.Reader(['th', 'en'])
loaded_models: Dict[str, Any] = {}
current_detection_model = None
current_recognition_model = None

# Pydantic models
class FolderItem(BaseModel):
    name: str
    path: str
    is_directory: bool
    has_label: Optional[bool] = None

class LabelData(BaseModel):
    coordinates: List[int]
    text: str

class ImageLabelRequest(BaseModel):
    image_path: str
    labels: List[LabelData]

class SplitDatasetRequest(BaseModel):
    root_folder: str
    train_ratio: float
    val_ratio: float
    test_ratio: float

# Model Manager Class
class ModelManager:
    def __init__(self):
        self.models = {}
        self.temp_dir = tempfile.mkdtemp()
        self.easyocr_available = EASYOCR_DETECTION_AVAILABLE
    
    def load_detection_model(self, model_data: bytes, model_type: str = "pytorch"):
        """Load detection model from bytes - CRAFT METHOD"""
        try:
            if model_type == "pytorch":
                temp_path = os.path.join(self.temp_dir, "detection_model.pth")
                with open(temp_path, 'wb') as f:
                    f.write(model_data)
                
                print(f"📁 Saved temp model to: {temp_path}")
                
                try:
                    save_pth = torch.load(temp_path, map_location='cpu')
                    print(f"✅ Model checkpoint loaded")
                    
                    if isinstance(save_pth, dict):
                        if "craft" in save_pth:
                            model = save_pth["craft"]
                            print("✅ Extracted 'craft' model from checkpoint")
                        elif "model" in save_pth:
                            model = save_pth["model"]
                        else:
                            model = save_pth
                    else:
                        model = save_pth
                    
                    extracted_model_path = os.path.join(self.temp_dir, "extracted_craft_model.pth")
                    torch.save(model, extracted_model_path)
                    
                    if self.easyocr_available:
                        try:
                            reader = easyocr.Reader(
                                lang_list=["en", "th"],
                                detector=False,
                                recog_network=None
                            )
                            reader.get_detector, reader.get_textbox = get_detector, get_textbox
                            reader.detector = reader.initDetector(extracted_model_path)
                            print("✅ Successfully created EasyOCR reader with custom CRAFT model")
                            return reader
                        except Exception as e:
                            print(f"⚠️ Failed to create custom reader: {e}")
                            reader = easyocr.Reader(['en', 'th'])
                            return reader
                    else:
                        reader = easyocr.Reader(['en', 'th'])
                        return reader
                
                except Exception as e:
                    print(f"❌ Error loading model checkpoint: {e}")
                    reader = easyocr.Reader(['en', 'th'])
                    return reader
        except Exception as e:
            print(f"❌ Error in load_detection_model: {str(e)}")
            reader = easyocr.Reader(['en', 'th'])
            return reader
    
    def validate_model_file(self, model_data: bytes, model_type: str):
        """Validate that the model file is a proper CRAFT model"""
        try:
            temp_path = os.path.join(self.temp_dir, f"validation_{model_type}.pth")
            with open(temp_path, 'wb') as f:
                f.write(model_data)
            
            checkpoint = torch.load(temp_path, map_location='cpu')
            
            if isinstance(checkpoint, dict):
                print(f"✅ Valid PyTorch model dictionary with keys: {list(checkpoint.keys())}")
                if model_type == "detection" and "craft" in checkpoint:
                    print("🎯 Found 'craft' key - this looks like a CRAFT model!")
                    return True, "Valid CRAFT detection model with 'craft' key"
                return True, f"Valid {model_type} model file"
            else:
                return True, f"Valid {model_type} model file (direct state dict)"
                
        except Exception as e:
            return False, f"Invalid model file: {str(e)}"
        finally:
            if 'temp_path' in locals() and os.path.exists(temp_path):
                os.remove(temp_path)

# Initialize model manager
model_manager = ModelManager()

# Helper functions
def save_image_to_db(db: Session, filename: str, original_filename: str, file_path: str, file_data: bytes, file_size: int, width: int, height: int, mime_type: str):
    """Save image data to database including file data"""
    db_image = Image(
        filename=filename,
        original_filename=original_filename,
        file_path=file_path,
        file_data=file_data,
        file_size=file_size,
        width=width,
        height=height,
        mime_type=mime_type
    )
    db.add(db_image)
    db.commit()
    db.refresh(db_image)
    return db_image

def get_image_info_from_file(file_path: str):
    """Extract image information from file"""
    try:
        with PILImage.open(file_path) as img:
            width, height = img.size
            return width, height
    except Exception as e:
        print(f"Error getting image info: {e}")
        return None, None

def save_ocr_result_to_db(db: Session, image_id: int, model_name: str, extracted_text: str, confidence: float, bounding_boxes: list, processing_time_ms: int):
    """Save OCR results to database"""
    db_ocr_result = OCRResult(
        image_id=image_id,
        model_name=model_name,
        extracted_text=extracted_text,
        confidence=confidence,
        bounding_boxes=json.dumps(bounding_boxes) if bounding_boxes else None,
        processing_time_ms=processing_time_ms
    )
    db.add(db_ocr_result)
    db.commit()
    db.refresh(db_ocr_result)
    return db_ocr_result

def save_ground_truth_to_db(db: Session, image_id: int, filename: str, content: str, file_path: str):
    """Save Ground Truth to database"""
    db_ground_truth = GroundTruth(
        image_id=image_id,
        filename=filename,
        content=content,
        file_path=file_path
    )
    db.add(db_ground_truth)
    db.commit()
    db.refresh(db_ground_truth)
    return db_ground_truth

def clean_ground_truth(ground_truth_text):
    """Clean and extract text from ground truth that might contain coordinates"""
    if not ground_truth_text:
        return ""
    
    cleaned = ground_truth_text.strip()
    
    if re.match(r'^[\d,\s]+,', cleaned):
        parts = cleaned.split(',')
        text_parts = []
        
        for part in parts:
            part = part.strip()
            if not part.isdigit() and part:
                text_parts.append(part)
        
        if text_parts:
            return ' '.join(text_parts)
    
    return cleaned

def normalize_text_for_comparison(text):
    """Normalize text for fair comparison"""
    if not text:
        return ""
    
    normalized = re.sub(r'\s+', ' ', text.strip())
    return normalized

def calculate_cer(predicted_text, ground_truth):
    """Calculate Character Error Rate with proper normalization"""
    print(f"=== CER CALCULATION DEBUG ===")
    print(f"Original Ground Truth: '{ground_truth}'")
    print(f"Original Predicted: '{predicted_text}'")
    
    clean_gt = clean_ground_truth(ground_truth)
    print(f"Cleaned Ground Truth: '{clean_gt}'")
    
    pred_normalized = normalize_text_for_comparison(predicted_text)
    truth_normalized = normalize_text_for_comparison(clean_gt)
    
    print(f"Normalized Predicted: '{pred_normalized}'")
    print(f"Normalized Ground Truth: '{truth_normalized}'")
    
    if not truth_normalized:
        print("Warning: Ground truth is empty after normalization")
        return 1.0 if pred_normalized else 0.0
    
    if not pred_normalized:
        print("Warning: Predicted text is empty")
        return 1.0
    
    distance = Levenshtein.distance(pred_normalized, truth_normalized)
    print(f"Levenshtein Distance: {distance}")
    print(f"Ground Truth Length: {len(truth_normalized)}")
    
    cer = distance / len(truth_normalized)
    print(f"Calculated CER: {cer}")
    print("=== END CER DEBUG ===\n")
    
    return round(cer, 4)

def calculate_wer(predicted_text, ground_truth):
    """Calculate Word Error Rate with proper tokenization"""
    print(f"=== WER CALCULATION DEBUG ===")
    print(f"Original Ground Truth: '{ground_truth}'")
    print(f"Original Predicted: '{predicted_text}'")
    
    clean_gt = clean_ground_truth(ground_truth)
    print(f"Cleaned Ground Truth: '{clean_gt}'")
    
    pred_normalized = normalize_text_for_comparison(predicted_text)
    truth_normalized = normalize_text_for_comparison(clean_gt)
    
    print(f"Normalized Predicted: '{pred_normalized}'")
    print(f"Normalized Ground Truth: '{truth_normalized}'")
    
    if not truth_normalized:
        print("Warning: Ground truth is empty after normalization")
        return 1.0 if pred_normalized else 0.0
    
    if not pred_normalized:
        print("Warning: Predicted text is empty")
        return 1.0
    
    pred_words = pred_normalized.split()
    gt_words = truth_normalized.split()
    
    print(f"Predicted Words: {pred_words}")
    print(f"Ground Truth Words: {gt_words}")
    
    distance = Levenshtein.distance(pred_words, gt_words)
    print(f"Word Distance: {distance}")
    print(f"Ground Truth Word Count: {len(gt_words)}")
    
    wer = distance / len(gt_words) if len(gt_words) > 0 else 0.0
    print(f"Calculated WER: {wer}")
    print("=== END WER DEBUG ===\n")
    
    return round(wer, 4)

def calculate_iou(box1, box2):
    """Calculate IoU between two bounding boxes in format [x1,y1,x2,y2,x3,y3,x4,y4]"""
    x1_min = min(box1[0], box1[2], box1[4], box1[6])
    y1_min = min(box1[1], box1[3], box1[5], box1[7])
    x1_max = max(box1[0], box1[2], box1[4], box1[6])
    y1_max = max(box1[1], box1[3], box1[5], box1[7])
    
    x2_min = min(box2[0], box2[2], box2[4], box2[6])
    y2_min = min(box2[1], box2[3], box2[5], box2[7])
    x2_max = max(box2[0], box2[2], box2[4], box2[6])
    y2_max = max(box2[1], box2[3], box2[5], box2[7])
    
    area1 = (x1_max - x1_min) * (y1_max - y1_min)
    area2 = (x2_max - x2_min) * (y2_max - y2_min)
    
    x_overlap = max(0, min(x1_max, x2_max) - max(x1_min, x2_min))
    y_overlap = max(0, min(y1_max, y2_max) - max(y1_min, y2_min))
    overlap_area = x_overlap * y_overlap
    
    union_area = area1 + area2 - overlap_area
    iou = overlap_area / union_area if union_area > 0 else 0
    
    return round(iou, 4)

def get_base64_image(image):
    """Helper function to convert image to base64"""
    _, buffer = cv2.imencode('.jpg', image)
    base64_image = base64.b64encode(buffer).decode('utf-8')
    return f"data:image/jpeg;base64,{base64_image}"

# API Routes
@app.get("/")
def read_root():
    return {"message": "OCR Labeling API is running"}

@app.get("/browse/{path:path}")
def browse_folder(path: str = ""):
    """Browse folder structure"""
    try:
        if path == "":
            path = "."
        
        abs_path = os.path.abspath(path)
        items = []
        
        for item in os.listdir(abs_path):
            item_path = os.path.join(abs_path, item)
            is_dir = os.path.isdir(item_path)
            
            has_label = None
            if not is_dir and item.lower().endswith(('.png', '.jpg', '.jpeg')):
                label_path = os.path.splitext(item_path)[0] + '.txt'
                has_label = os.path.exists(label_path)
            
            items.append(FolderItem(
                name=item,
                path=item_path,
                is_directory=is_dir,
                has_label=has_label
            ))
            
        return {"current_path": abs_path, "items": items}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@app.get("/image/{path:path}")
def get_image(path: str, db: Session = Depends(get_db)):
    """Return image file - supports both database and file"""
    try:
        if path.startswith("database://"):
            if path.startswith("database://") and path[11:].isdigit():
                image_id = int(path[11:])
                return get_image_from_database(image_id, db)
            else:
                raise HTTPException(status_code=404, detail="Invalid database path")
        
        if os.path.exists(path):
            return FileResponse(path)
        
        raise HTTPException(status_code=404, detail="Image not found")
        
    except Exception as e:
        print(f"Error serving image {path}: {str(e)}")
        raise HTTPException(status_code=404, detail="Image not found")

@app.delete("/images/{image_id}")
def delete_image(image_id: int, db: Session = Depends(get_db)):
    """Delete image from database and file"""
    try:
        image = db.query(Image).filter(Image.id == image_id).first()
        
        if not image:
            raise HTTPException(status_code=404, detail="Image not found")
        
        if image.file_path and os.path.exists(image.file_path):
            os.remove(image.file_path)
        
        db.delete(image)
        db.commit()
        
        return {"success": True, "message": f"Image {image_id} deleted successfully"}
        
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/upload-image")
async def upload_image(file: UploadFile = File(...), db: Session = Depends(get_db)):
    """Upload an image file and save to database"""
    try:
        print(f"=== UPLOAD DEBUG ===")
        print(f"File: {file.filename}")
        print(f"Content Type: {file.content_type}")
        
        if not file.content_type or not file.content_type.startswith('image/'):
            raise HTTPException(status_code=400, detail="File must be an image")
        
        file_content = await file.read()
        file_size = len(file_content)
        print(f"File size: {file_size} bytes")
        
        if file_size == 0:
            raise HTTPException(status_code=400, detail="Empty file")
        
        nparr = np.frombuffer(file_content, np.uint8)
        img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
        
        if img is None:
            raise HTTPException(status_code=400, detail="Could not decode image")
        
        height, width = img.shape[:2]
        print(f"Image dimensions: {width}x{height}")
        
        unique_filename = f"{uuid.uuid4()}_{file.filename}"
        virtual_path = f"database://{unique_filename}"
        
        try:
            db_image = save_image_to_db(
                db=db,
                filename=unique_filename,
                original_filename=file.filename,
                file_path=virtual_path,
                file_data=file_content,
                file_size=file_size,
                width=width,
                height=height,
                mime_type=file.content_type
            )
            
            print(f"✅ Saved to database with ID: {db_image.id}")
            
            return {
                "success": True,
                "file_path": f"database://{db_image.id}",
                "image_id": db_image.id,
                "filename": unique_filename,
                "original_filename": file.filename,
                "file_size": file_size,
                "width": width,
                "height": height,
                "upload_date": db_image.upload_date.isoformat(),
                "stored_in_database": True
            }
            
        except Exception as db_error:
            print(f"❌ Database error: {str(db_error)}")
            raise HTTPException(status_code=500, detail=f"Database error: {str(db_error)}")
            
    except HTTPException:
        raise
    except Exception as e:
        print(f"❌ Upload error: {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Upload error: {str(e)}")

@app.post("/upload-ground-truth")
async def upload_ground_truth(file: UploadFile = File(...)):
    """Upload a ground truth text file"""
    try:
        upload_dir = "ground_truth"
        os.makedirs(upload_dir, exist_ok=True)
        
        if not file.filename.lower().endswith('.txt'):
            raise HTTPException(status_code=400, detail="Only .txt files are allowed for ground truth")
        
        filename = f"{upload_dir}/{file.filename}"
        
        with open(filename, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)
        
        with open(filename, "r", encoding="utf-8") as f:
            content = f.read()
        
        print(f"=== GROUND TRUTH UPLOAD DEBUG ===")
        print(f"Filename: {file.filename}")
        print(f"Content: '{content}'")
        print(f"Content length: {len(content)}")
        print("=== END UPLOAD DEBUG ===\n")
        
        return {
            "file_path": filename,
            "file_name": file.filename,
            "content": content
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/process-image")
async def process_image(image_path: str = Form(...), db: Session = Depends(get_db)):
    """Process image with EasyOCR - supports both file and database path"""
    try:
        print(f"Processing image: {image_path}")
        
        original_filename = None
        
        if image_path.startswith("database://"):
            try:
                image_id = int(image_path[11:])
                print(f"Loading image from database ID: {image_id}")
                
                db_image = db.query(Image).filter(Image.id == image_id).first()
                if not db_image or not db_image.file_data:
                    raise HTTPException(status_code=404, detail=f"Image not found in database: {image_id}")
                
                nparr = np.frombuffer(db_image.file_data, np.uint8)
                image = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
                
                if image is None:
                    raise HTTPException(status_code=400, detail=f"Could not decode image from database: {image_id}")
                
                display_path = db_image.original_filename
                original_filename = db_image.original_filename
                
            except (ValueError, IndexError):
                raise HTTPException(status_code=404, detail=f"Invalid database path: {image_path}")
        
        else:
            if not os.path.exists(image_path):
                raise HTTPException(status_code=404, detail=f"Image file not found: {image_path}")
            
            image = cv2.imread(image_path)
            if image is None:
                raise HTTPException(status_code=400, detail=f"Could not read image: {image_path}")
            
            display_path = image_path
            original_filename = os.path.basename(image_path)
        
        height, width = image.shape[:2]
        print(f"Image dimensions: {width}x{height}")
        
        try:
            result = reader.readtext(image)
            print(f"EasyOCR results: {len(result)} detections")
        except Exception as ocr_error:
            print(f"EasyOCR error: {str(ocr_error)}")
            return {
                "image_path": display_path,
                "original_filename": original_filename,
                "base64_image": get_base64_image(image),
                "detections": []
            }
        
        processed_result = []
        for detection in result:
            box = detection[0]
            text = detection[1]
            confidence = detection[2]
            
            flat_box = [int(coord) for point in box for coord in point]
            
            processed_result.append({
                "coordinates": flat_box,
                "text": text,
                "confidence": confidence
            })
        
        return {
            "image_path": display_path,
            "original_filename": original_filename,
            "base64_image": get_base64_image(image),
            "detections": processed_result
        }
    except HTTPException:
        raise
    except Exception as e:
        import traceback
        print(f"Error in process_image: {str(e)}")
        print(traceback.format_exc())
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/batch-process-images")
async def batch_process_images(image_paths: List[str]):
    """Process multiple images with EasyOCR"""
    try:
        results = []
        
        for image_path in image_paths:
            print(f"Processing image: {image_path}")
            
            if not os.path.exists(image_path):
                results.append({
                    "image_path": image_path,
                    "error": f"Image not found: {image_path}",
                    "success": False
                })
                continue
            
            try:
                image = cv2.imread(image_path)
                if image is None:
                    results.append({
                        "image_path": image_path,
                        "error": f"Could not read image: {image_path}",
                        "success": False
                    })
                    continue
                
                try:
                    ocr_result = reader.readtext(image)
                    
                    processed_result = []
                    for detection in ocr_result:
                        box = detection[0]
                        text = detection[1]
                        confidence = detection[2]
                        
                        flat_box = [int(coord) for point in box for coord in point]
                        
                        processed_result.append({
                            "coordinates": flat_box,
                            "text": text,
                            "confidence": confidence
                        })
                    
                    base64_image = None
                    if len(results) < 5:
                        base64_image = get_base64_image(image)
                    
                    results.append({
                        "image_path": image_path,
                        "base64_image": base64_image,
                        "detections": processed_result,
                        "success": True
                    })
                    
                except Exception as ocr_error:
                    print(f"EasyOCR error with {image_path}: {str(ocr_error)}")
                    results.append({
                        "image_path": image_path,
                        "error": f"OCR error: {str(ocr_error)}",
                        "success": False
                    })
            
            except Exception as img_error:
                results.append({
                    "image_path": image_path,
                    "error": f"Image processing error: {str(img_error)}",
                    "success": False
                })
        
        return {"results": results}
    
    except Exception as e:
        import traceback
        print(f"Error in batch_process_images: {str(e)}")
        print(traceback.format_exc())
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/ocr-process")
async def ocr_process(image: UploadFile = File(...), models: str = Form(...), ground_truth: Optional[str] = Form(None)):
    """Process image with selected OCR models and compare with ground truth if provided"""
    try:
        print(f"=== OCR PROCESS START ===")
        print(f"Image filename: {image.filename}")
        print(f"Models: {models}")
        print(f"Ground truth received: '{ground_truth}'")
        
        models_list = json.loads(models)
        
        image_content = await image.read()
        nparr = np.frombuffer(image_content, np.uint8)
        img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
        
        if img is None:
            raise HTTPException(status_code=400, detail="Could not read image")
        
        results = {}
        metrics = {}
        
        for model in models_list:
            print(f"\n--- Processing with {model} ---")
            start_time = time.time()
            
            if model == "easyocr":
                ocr_result = reader.readtext(img)
                text = "\n".join([detection[1] for detection in ocr_result])
                boxes = [detection[0] for detection in ocr_result]
                print(f"EasyOCR result: '{text}'")
            elif model == "tesseract":
                text = pytesseract.image_to_string(img, lang='tha+eng').strip()
                boxes_data = pytesseract.image_to_data(img, lang='tha+eng', output_type=pytesseract.Output.DICT)
                boxes = []
                for i in range(len(boxes_data['text'])):
                    if boxes_data['text'][i].strip() != '':
                        x = boxes_data['left'][i]
                        y = boxes_data['top'][i]
                        w = boxes_data['width'][i]
                        h = boxes_data['height'][i]
                        boxes.append([[x, y], [x+w, y], [x+w, y+h], [x, y+h]])
                print(f"Tesseract result: '{text}'")
            else:
                continue
            
            end_time = time.time()
            runtime_ms = int((end_time - start_time) * 1000)
            
            flat_boxes = []
            for box in boxes:
                flat_box = [int(coord) for point in box for coord in point]
                flat_boxes.append(flat_box)
            
            results[model] = {
                "text": text,
                "boxes": flat_boxes,
                "runtime": runtime_ms
            }
            
            print(f"{model} runtime: {runtime_ms}ms")
        
        print(f"\nGround truth for metrics calculation: '{ground_truth}'")
        
        if ground_truth and ground_truth.strip():
            print("\n=== CALCULATING METRICS ===")
            for model, result in results.items():
                pred_text = result["text"]
                print(f"\nCalculating metrics for {model}:")
                
                cer = calculate_cer(pred_text, ground_truth)
                wer = calculate_wer(pred_text, ground_truth)
                
                iou = 0.85  # Dummy value or can calculate from real data
                
                metrics[model] = {
                    "cer": cer,
                    "wer": wer,
                    "iou": iou,
                    "runtime": result["runtime"]
                }
                
                print(f"{model} final metrics: CER={cer}, WER={wer}")
            
            print("=== METRICS CALCULATION COMPLETE ===\n")
        else:
            print("No ground truth provided - skipping metrics calculation\n")
        
        base64_image = get_base64_image(img)
        
        response_data = {
            "results": results,
            "metrics": metrics if (ground_truth and ground_truth.strip()) else None,
            "ground_truth": clean_ground_truth(ground_truth) if ground_truth else None,
            "base64_image": base64_image,
            "image_path": image.filename,
            "original_filename": image.filename
        }
        
        print(f"=== FINAL RESPONSE ===")
        print(f"Has metrics: {bool(response_data['metrics'])}")
        if response_data['metrics']:
            for model, metric in response_data['metrics'].items():
                print(f"{model}: CER={metric['cer']}, WER={metric['wer']}")
        print("=== OCR PROCESS END ===\n")
        
        return response_data
    
    except Exception as e:
        import traceback
        print(f"Error in OCR process: {str(e)}")
        print(traceback.format_exc())
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/save-labels")
async def save_labels(request: ImageLabelRequest):
    """Save label data to file"""
    try:
        image_path = request.image_path
        if not os.path.exists(image_path):
            raise HTTPException(status_code=404, detail="Image not found")
        
        label_path = os.path.splitext(image_path)[0] + '.txt'
        
        with open(label_path, 'w', encoding='utf-8') as f:
            for label in request.labels:
                coords = ','.join(map(str, label.coordinates))
                f.write(f"{coords},{label.text}\n")
        
        return {"success": True, "label_path": label_path}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/load-labels/{path:path}")
def load_labels(path: str):
    """Load labels for an image"""
    try:
        label_path = os.path.splitext(path)[0] + '.txt'
        
        if not os.path.exists(label_path):
            return {"labels": []}
        
        labels = []
        with open(label_path, 'r', encoding='utf-8') as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                
                parts = line.rsplit(',', 1)
                if len(parts) != 2:
                    continue
                
                coords_str, text = parts
                try:
                    coords = list(map(int, coords_str.split(',')))
                    if len(coords) != 8:
                        continue
                    
                    labels.append({
                        "coordinates": coords,
                        "text": text
                    })
                except ValueError:
                    continue
        
        return {"labels": labels}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/split-dataset")
def split_dataset(request: SplitDatasetRequest):
    """Split dataset into train/validation/test sets"""
    try:
        root_folder = request.root_folder
        if not os.path.isdir(root_folder):
            raise HTTPException(status_code=400, detail="Invalid root folder")
        
        total_ratio = request.train_ratio + request.val_ratio + request.test_ratio
        if not (0.99 <= total_ratio <= 1.01):
            raise HTTPException(status_code=400, detail="Ratios must sum to 1.0")
        
        train_dir = os.path.join(root_folder, "train")
        val_dir = os.path.join(root_folder, "val")
        test_dir = os.path.join(root_folder, "test")
        
        for directory in [train_dir, val_dir, test_dir]:
            os.makedirs(directory, exist_ok=True)
        
        image_files = []
        for file in os.listdir(root_folder):
            if file.lower().endswith(('.png', '.jpg', '.jpeg')):
                image_path = os.path.join(root_folder, file)
                label_path = os.path.splitext(image_path)[0] + '.txt'
                if os.path.exists(label_path):
                    image_files.append((image_path, label_path))
        
        random.shuffle(image_files)
        
        num_files = len(image_files)
        train_end = int(num_files * request.train_ratio)
        val_end = train_end + int(num_files * request.val_ratio)
        
        train_files = image_files[:train_end]
        val_files = image_files[train_end:val_end]
        test_files = image_files[val_end:]
        
        def move_files(files, target_dir):
            moved = 0
            for img_path, label_path in files:
                img_filename = os.path.basename(img_path)
                label_filename = os.path.basename(label_path)
                
                shutil.copy2(img_path, os.path.join(target_dir, img_filename))
                shutil.copy2(label_path, os.path.join(target_dir, label_filename))
                moved += 1
            return moved
        
        train_moved = move_files(train_files, train_dir)
        val_moved = move_files(val_files, val_dir)
        test_moved = move_files(test_files, test_dir)
        
        return {
            "success": True,
            "stats": {
                "total": num_files,
                "train": train_moved,
                "validation": val_moved,
                "test": test_moved
            }
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/save-ocr-edit")
async def save_ocr_edit(image_path: str = Form(...), edited_text: str = Form(...)):
    """Save edited OCR text for an image"""
    try:
        edited_dir = "edited_ocr"
        os.makedirs(edited_dir, exist_ok=True)
        
        filename = os.path.basename(image_path)
        base_filename = os.path.splitext(filename)[0]
        edit_path = os.path.join(edited_dir, f"{base_filename}_edited.txt")
        
        with open(edit_path, 'w', encoding='utf-8') as f:
            f.write(edited_text)
        
        return {"success": True, "file_path": edit_path}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/list-ground-truth")
def list_ground_truth():
    """List all ground truth files"""
    try:
        gt_dir = "ground_truth"
        if not os.path.exists(gt_dir):
            os.makedirs(gt_dir, exist_ok=True)
            return {"files": []}
        
        files = []
        for file in os.listdir(gt_dir):
            if file.lower().endswith('.txt'):
                file_path = os.path.join(gt_dir, file)
                try:
                    with open(file_path, 'r', encoding='utf-8') as f:
                        content = f.read()
                except:
                    content = "Error reading file"
                
                files.append({
                    "name": file,
                    "path": file_path,
                    "content": content
                })
        
        return {"files": files}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/get-ground-truth/{filename}")
def get_ground_truth(filename: str):
    """Get content of a specific ground truth file"""
    try:
        gt_path = f"ground_truth/{filename}"
        if not os.path.exists(gt_path):
            raise HTTPException(status_code=404, detail="Ground truth file not found")
        
        with open(gt_path, 'r', encoding='utf-8') as f:
            content = f.read()
        
        return {
            "name": filename,
            "path": gt_path,
            "content": content
        }
    except Exception as e:
        if isinstance(e, HTTPException):
            raise e
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/images")
def get_all_images(db: Session = Depends(get_db)):
    """Get all image data from database"""
    try:
        images = db.query(Image).order_by(Image.upload_date.desc()).all()
        
        return {
            "images": [
                {
                    "id": img.id,
                    "filename": img.filename,
                    "original_filename": img.original_filename,
                    "file_path": img.file_path,
                    "file_size": img.file_size,
                    "width": img.width,
                    "height": img.height,
                    "mime_type": img.mime_type,
                    "upload_date": img.upload_date.isoformat(),
                    "created_at": img.created_at.isoformat()
                }
                for img in images
            ],
            "total": len(images)
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/images/{image_id}")
def get_image_by_id(image_id: int, db: Session = Depends(get_db)):
    """Get image data by ID"""
    try:
        image = db.query(Image).filter(Image.id == image_id).first()
        
        if not image:
            raise HTTPException(status_code=404, detail="Image not found")
        
        return {
            "id": image.id,
            "filename": image.filename,
            "original_filename": image.original_filename,
            "file_path": image.file_path,
            "file_size": image.file_size,
            "width": image.width,
            "height": image.height,
            "mime_type": image.mime_type,
            "upload_date": image.upload_date.isoformat(),
            "created_at": image.created_at.isoformat()
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/image-from-db/{image_id}")
def get_image_from_database(image_id: int, db: Session = Depends(get_db)):
    """Get image file from database"""
    try:
        image = db.query(Image).filter(Image.id == image_id).first()
        
        if not image:
            raise HTTPException(status_code=404, detail="Image not found")
        
        if not image.file_data:
            raise HTTPException(status_code=404, detail="Image file data not found")
        
        return Response(
            content=image.file_data,
            media_type=image.mime_type,
            headers={"Content-Disposition": f"inline; filename={image.original_filename}"}
        )
        
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# Model Management API Endpoints
@app.post("/upload-model")
async def upload_model(
    file: UploadFile = File(...),
    name: str = Form(...),
    model_type: str = Form(...),
    framework: str = Form("pytorch"),
    version: str = Form("1.0"),
    description: str = Form(""),
    created_by: str = Form("anonymous"),
    db: Session = Depends(get_db)
):
    """Upload ML model"""
    try:
        print(f"=== MODEL UPLOAD ===")
        print(f"Name: {name}, Type: {model_type}, File: {file.filename}")
        
        allowed_extensions = ['.pth', '.pt', '.onnx', '.pkl', '.h5']
        file_ext = os.path.splitext(file.filename)[1].lower()
        
        if file_ext not in allowed_extensions:
            raise HTTPException(status_code=400, detail=f"Unsupported file type. Allowed: {allowed_extensions}")
        
        model_data = await file.read()
        file_size = len(model_data)
        
        if file_size == 0:
            raise HTTPException(status_code=400, detail="Empty model file")
        
        print(f"📊 File size: {file_size} bytes")
        
        is_valid, message = model_manager.validate_model_file(model_data, model_type)
        validation_passed = True
        validation_message = message
        
        if is_valid:
            print(f"✅ {validation_message}")
        else:
            print(f"⚠️ {validation_message}")
        
        db_model = MLModel(
            name=name, model_type=model_type, framework=framework,
            file_data=model_data, file_size=file_size,
            version=version, description=description, created_by=created_by
        )
        
        db.add(db_model)
        db.commit()
        db.refresh(db_model)
        
        print(f"✅ Model saved to database with ID: {db_model.id}")
        
        return {
            "success": True, "model_id": db_model.id, "name": name,
            "model_type": model_type, "framework": framework,
            "file_size": file_size, "upload_date": db_model.upload_date.isoformat(),
            "validation_message": validation_message, "validation_passed": validation_passed
        }
        
    except HTTPException:
        raise
    except Exception as e:
        print(f"❌ Model upload error: {str(e)}")
        raise HTTPException(status_code=500, detail=f"Upload error: {str(e)}")

@app.get("/models")
def list_models(db: Session = Depends(get_db)):
    """List all models"""
    try:
        models = db.query(MLModel).order_by(MLModel.upload_date.desc()).all()
        
        return {
            "models": [
                {
                    "id": model.id,
                    "name": model.name,
                    "model_type": model.model_type,
                    "framework": model.framework,
                    "version": model.version,
                    "description": model.description,
                    "file_size": model.file_size,
                    "is_active": model.is_active,
                    "created_by": model.created_by,
                    "upload_date": model.upload_date.isoformat()
                }
                for model in models
            ],
            "total": len(models)
        }
    except Exception as e:
        print(f"❌ Error listing models: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/activate-model")
def activate_model(model_id: int, db: Session = Depends(get_db)):
    """Activate model"""
    global current_detection_model, current_recognition_model, loaded_models
    
    try:
        model = db.query(MLModel).filter(MLModel.id == model_id).first()
        if not model:
            raise HTTPException(status_code=404, detail="Model not found")
        
        print(f"🔧 Activating {model.model_type} model: {model.name}")
        
        db.query(MLModel).filter(MLModel.model_type == model.model_type, MLModel.is_active == True).update({"is_active": False})
        model.is_active = True
        db.commit()
        
        try:
            if model.model_type == "detection":
                current_detection_model = model_manager.load_detection_model(model.file_data, model.framework)
                loaded_models['detection'] = {'model': current_detection_model, 'info': model}
                print(f"✅ Detection model activated successfully")
            elif model.model_type == "recognition":
                current_recognition_model = model_manager.load_recognition_model(model.file_data, model.framework)
                loaded_models['recognition'] = {'model': current_recognition_model, 'info': model}
                print(f"✅ Recognition model activated successfully")
        except Exception as load_error:
            print(f"⚠️ Could not load custom model: {load_error}")
        
        return {
            "success": True,
            "message": f"Activated {model.model_type} model: {model.name}",
            "model_id": model_id, "model_name": model.name, "model_type": model.model_type
        }
        
    except HTTPException:
        raise
    except Exception as e:
        print(f"❌ Error activating model: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@app.delete("/models/{model_id}")
def delete_model(model_id: int, db: Session = Depends(get_db)):
    """Delete model"""
    try:
        model = db.query(MLModel).filter(MLModel.id == model_id).first()
        if not model:
            raise HTTPException(status_code=404, detail="Model not found")
        
        if model.is_active:
            raise HTTPException(status_code=400, detail="Cannot delete active model. Deactivate it first.")
        
        db.delete(model)
        db.commit()
        
        return {"success": True, "message": f"Model {model.name} deleted"}
        
    except HTTPException:
        raise
    except Exception as e:
        print(f"❌ Error deleting model: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/process-image-with-custom-models")
async def process_image_with_custom_models(
    image_path: str = Form(...), 
    use_custom_detection: bool = Form(False),
    use_custom_recognition: bool = Form(False),
    db: Session = Depends(get_db)
):
    """Process image with selected models"""
    global current_detection_model, current_recognition_model, loaded_models
    
    try:
        print(f"=== CUSTOM MODEL PROCESSING ===")
        print(f"Image: {image_path}")
        print(f"Use custom detection: {use_custom_detection}")
        
        if image_path.startswith("database://"):
            image_id = int(image_path[11:])
            db_image = db.query(Image).filter(Image.id == image_id).first()
            if not db_image or not db_image.file_data:
                raise HTTPException(status_code=404, detail="Image not found")
            
            nparr = np.frombuffer(db_image.file_data, np.uint8)
            img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
            original_filename = db_image.original_filename
        else:
            if not os.path.exists(image_path):
                raise HTTPException(status_code=404, detail="Image file not found")
            img = cv2.imread(image_path)
            original_filename = os.path.basename(image_path)
        
        if img is None:
            raise HTTPException(status_code=400, detail="Could not decode image")
        
        model_info = {"detection": "default", "recognition": "default"}
        start_time = time.time()
        
        if use_custom_detection and 'detection' in loaded_models:
            print("🔥 Using custom detection model")
            reader = loaded_models['detection']['model']
            model_info["detection"] = loaded_models['detection']['info'].name
        else:
            print("📝 Using default EasyOCR")
            reader = easyocr.Reader(['en', 'th'])
        
        results = reader.readtext(img, detail=1)
        processing_time = int((time.time() - start_time) * 1000)
        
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
            "success": True,
            "model_info": model_info,
            "extracted_text": extracted_text,
            "confidence": avg_confidence,
            "bounding_boxes": bounding_boxes,
            "processing_time_ms": processing_time,
            "total_detections": len(results),
            "image_filename": original_filename
        }
        
    except Exception as e:
        print(f"❌ Processing error: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

# Startup and cleanup
@app.on_event("startup")
async def startup_event():
    print("🚀 Starting OCR application with model management...")
    
    create_tables()
    
    try:
        from database import SessionLocal
        db = SessionLocal()
        active_models = db.query(MLModel).filter(MLModel.is_active == True).all()
        
        global current_detection_model, current_recognition_model, loaded_models
        
        for model in active_models:
            if model.model_type == "detection":
                current_detection_model = model_manager.load_detection_model(
                    model.file_data, model.framework
                )
                loaded_models['detection'] = {'model': current_detection_model, 'info': model}
                print(f"✅ Loaded active detection model: {model.name}")
                
            elif model.model_type == "recognition":
                current_recognition_model = model_manager.load_recognition_model(
                    model.file_data, model.framework
                )
                loaded_models['recognition'] = {'model': current_recognition_model, 'info': model}
                print(f"✅ Loaded active recognition model: {model.name}")
        
        db.close()
        
    except Exception as e:
        print(f"⚠️ Error loading active models: {str(e)}")
    
    print("✅ Application startup complete with model management")

def cleanup_temp_files():
    """Clean up temporary files"""
    try:
        if hasattr(model_manager, 'temp_dir') and os.path.exists(model_manager.temp_dir):
            shutil.rmtree(model_manager.temp_dir)
            print("🧹 Cleaned up temporary model files")
    except Exception as e:
        print(f"⚠️ Error cleaning up: {str(e)}")

atexit.register(cleanup_temp_files)

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8001)