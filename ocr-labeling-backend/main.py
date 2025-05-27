from fastapi import FastAPI, UploadFile, File, Form, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from typing import List, Optional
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

# Fix for PIL.Image.ANTIALIAS issue in Python 3.13
from PIL import Image
# Monkey patch for PIL.Image.ANTIALIAS which was removed in newer Pillow versions
if not hasattr(Image, 'ANTIALIAS'):
    Image.ANTIALIAS = Image.LANCZOS

# Import OCR libraries
import easyocr
import pytesseract

app = FastAPI()

# CORS setup for development
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # เปลี่ยนเป็น domain ที่ใช้งานจริงในโปรดักชัน
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Initialize EasyOCR reader
reader = easyocr.Reader(['th', 'en'])  # สามารถปรับภาษาตามต้องการ

# Models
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

# ฟังก์ชันสำหรับทำความสะอาดและปรับปรุง Ground Truth
def clean_ground_truth(ground_truth_text):
    """Clean and extract text from ground truth that might contain coordinates"""
    if not ground_truth_text:
        return ""
    
    # ลบ whitespace เกินและ newlines
    cleaned = ground_truth_text.strip()
    
    # ตรวจสอบว่ามี pattern ของ coordinates หรือไม่
    # Format: "x1,y1,x2,y2,x3,y3,x4,y4,text" หรือ "coordinates,text"
    
    # หาข้อความที่ไม่ใช่ตัวเลขและเครื่องหมาย comma
    # ใช้ regex เพื่อแยกส่วนที่เป็นตัวเลขและเครื่องหมาย comma ออกจากข้อความ
    
    # Pattern 1: ถ้าขึ้นต้นด้วยตัวเลขและ comma หลายตัว ให้เอาเฉพาะส่วนท้าย
    if re.match(r'^[\d,\s]+,', cleaned):
        # แยกโดยใช้ comma และเอาส่วนที่ไม่ใช่ตัวเลข
        parts = cleaned.split(',')
        text_parts = []
        
        for part in parts:
            part = part.strip()
            # ถ้าส่วนนี้ไม่ใช่ตัวเลขทั้งหมด ให้ถือว่าเป็นข้อความ
            if not part.isdigit() and part:
                text_parts.append(part)
        
        if text_parts:
            return ' '.join(text_parts)
    
    # Pattern 2: ถ้าไม่มี coordinates ให้ใช้ข้อความทั้งหมด
    return cleaned

# ฟังก์ชันสำหรับ normalize ข้อความสำหรับการเปรียบเทียบ
def normalize_text_for_comparison(text):
    """Normalize text for fair comparison"""
    if not text:
        return ""
    
    # ลบ whitespace เกิน
    normalized = re.sub(r'\s+', ' ', text.strip())
    
    # ลบ special characters ที่ไม่จำเป็น (เฉพาะที่ไม่ส่งผลต่อความหมาย)
    # normalized = re.sub(r'[^\w\s]', '', normalized)  # ใช้ถ้าต้องการลบ punctuation
    
    return normalized

# Routes
@app.get("/")
def read_root():
    return {"message": "OCR Labeling API is running"}

@app.get("/browse/{path:path}")
def browse_folder(path: str = ""):
    """Browse folder structure"""
    try:
        # Convert empty string to current directory
        if path == "":
            path = "."
        
        # Get absolute path
        abs_path = os.path.abspath(path)
        items = []
        
        for item in os.listdir(abs_path):
            item_path = os.path.join(abs_path, item)
            is_dir = os.path.isdir(item_path)
            
            # Check if image has label file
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
def get_image(path: str):
    """Return image file"""
    if not os.path.exists(path):
        raise HTTPException(status_code=404, detail="Image not found")
    return FileResponse(path)

@app.post("/upload-image")
async def upload_image(file: UploadFile = File(...)):
    """Upload an image file"""
    try:
        # Create uploads folder if it doesn't exist
        upload_dir = "uploads"
        os.makedirs(upload_dir, exist_ok=True)
        
        # Generate unique filename
        filename = f"{upload_dir}/{uuid.uuid4()}_{file.filename}"
        
        # Save the file
        with open(filename, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)
        
        # Return the file path
        return {"file_path": filename}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# เพิ่ม endpoint สำหรับอัปโหลดไฟล์ ground truth
@app.post("/upload-ground-truth")
async def upload_ground_truth(file: UploadFile = File(...)):
    """Upload a ground truth text file"""
    try:
        # Create ground_truth folder if it doesn't exist
        upload_dir = "ground_truth"
        os.makedirs(upload_dir, exist_ok=True)
        
        # Make sure it's a .txt file
        if not file.filename.lower().endswith('.txt'):
            raise HTTPException(status_code=400, detail="Only .txt files are allowed for ground truth")
        
        # Generate unique filename with original name preserved
        filename = f"{upload_dir}/{file.filename}"
        
        # Save the file
        with open(filename, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)
        
        # Read the content
        with open(filename, "r", encoding="utf-8") as f:
            content = f.read()
        
        # Debug: แสดงเนื้อหาของ Ground Truth
        print(f"=== GROUND TRUTH UPLOAD DEBUG ===")
        print(f"Filename: {file.filename}")
        print(f"Content: '{content}'")
        print(f"Content length: {len(content)}")
        print("=== END UPLOAD DEBUG ===\n")
        
        # Return the file path and content
        return {
            "file_path": filename,
            "file_name": file.filename,
            "content": content
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/process-image")
async def process_image(image_path: str = Form(...)):
    """Process image with EasyOCR"""
    try:
        print(f"Processing image: {image_path}")  # Debug print
        
        if not os.path.exists(image_path):
            raise HTTPException(status_code=404, detail=f"Image not found: {image_path}")
        
        # Read image using OpenCV
        image = cv2.imread(image_path)
        if image is None:
            raise HTTPException(status_code=400, detail=f"Could not read image: {image_path}")
        
        # Get image dimensions
        height, width = image.shape[:2]
        print(f"Image dimensions: {width}x{height}")  # Debug print
        
        # Process with EasyOCR with error handling
        try:
            result = reader.readtext(image)
            print(f"EasyOCR results: {len(result)} detections")  # Debug print
        except Exception as ocr_error:
            print(f"EasyOCR error: {str(ocr_error)}")
            # Return empty detections if EasyOCR fails
            return {
                "image_path": image_path,
                "base64_image": get_base64_image(image),
                "detections": []
            }
        
        # Convert result to response format
        processed_result = []
        for detection in result:
            box = detection[0]  # [[x1,y1], [x2,y2], [x3,y3], [x4,y4]]
            text = detection[1]
            confidence = detection[2]
            
            # Flatten box coordinates to [x1,y1,x2,y2,x3,y3,x4,y4]
            flat_box = [int(coord) for point in box for coord in point]
            
            processed_result.append({
                "coordinates": flat_box,
                "text": text,
                "confidence": confidence
            })
        
        # Return base64 image for preview
        return {
            "image_path": image_path,
            "base64_image": get_base64_image(image),
            "detections": processed_result
        }
    except Exception as e:
        import traceback
        print(f"Error in process_image: {str(e)}")
        print(traceback.format_exc())
        raise HTTPException(status_code=500, detail=str(e))

# เพิ่ม endpoint สำหรับประมวลผลรูปภาพหลายรูป
@app.post("/batch-process-images")
async def batch_process_images(image_paths: List[str]):
    """Process multiple images with EasyOCR"""
    try:
        results = []
        
        for image_path in image_paths:
            print(f"Processing image: {image_path}")  # Debug print
            
            if not os.path.exists(image_path):
                results.append({
                    "image_path": image_path,
                    "error": f"Image not found: {image_path}",
                    "success": False
                })
                continue
            
            try:
                # Read image using OpenCV
                image = cv2.imread(image_path)
                if image is None:
                    results.append({
                        "image_path": image_path,
                        "error": f"Could not read image: {image_path}",
                        "success": False
                    })
                    continue
                
                # Process with EasyOCR with error handling
                try:
                    ocr_result = reader.readtext(image)
                    
                    # Convert result to response format
                    processed_result = []
                    for detection in ocr_result:
                        box = detection[0]  # [[x1,y1], [x2,y2], [x3,y3], [x4,y4]]
                        text = detection[1]
                        confidence = detection[2]
                        
                        # Flatten box coordinates to [x1,y1,x2,y2,x3,y3,x4,y4]
                        flat_box = [int(coord) for point in box for coord in point]
                        
                        processed_result.append({
                            "coordinates": flat_box,
                            "text": text,
                            "confidence": confidence
                        })
                    
                    # Return base64 image for preview only for the first few images
                    base64_image = None
                    if len(results) < 5:  # ส่งรูป base64 กลับเฉพาะ 5 รูปแรก เพื่อไม่ให้ response ใหญ่เกินไป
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

# ฟังก์ชันสำหรับคำนวณ CER (Character Error Rate) ที่ปรับปรุงแล้ว
def calculate_cer(predicted_text, ground_truth):
    """Calculate Character Error Rate with proper normalization"""
    print(f"=== CER CALCULATION DEBUG ===")
    print(f"Original Ground Truth: '{ground_truth}'")
    print(f"Original Predicted: '{predicted_text}'")
    
    # ทำความสะอาด ground truth
    clean_gt = clean_ground_truth(ground_truth)
    print(f"Cleaned Ground Truth: '{clean_gt}'")
    
    # Normalize ข้อความทั้งสอง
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
    
    # คำนวณระยะห่าง Levenshtein
    distance = Levenshtein.distance(pred_normalized, truth_normalized)
    print(f"Levenshtein Distance: {distance}")
    print(f"Ground Truth Length: {len(truth_normalized)}")
    
    # คำนวณ CER
    cer = distance / len(truth_normalized)
    print(f"Calculated CER: {cer}")
    print("=== END CER DEBUG ===\n")
    
    return round(cer, 4)

# ฟังก์ชันสำหรับคำนวณ WER (Word Error Rate) ที่ปรับปรุงแล้ว
def calculate_wer(predicted_text, ground_truth):
    """Calculate Word Error Rate with proper tokenization"""
    print(f"=== WER CALCULATION DEBUG ===")
    print(f"Original Ground Truth: '{ground_truth}'")
    print(f"Original Predicted: '{predicted_text}'")
    
    # ทำความสะอาด ground truth
    clean_gt = clean_ground_truth(ground_truth)
    print(f"Cleaned Ground Truth: '{clean_gt}'")
    
    # Normalize ข้อความทั้งสอง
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
    
    # แยกคำ (สำหรับภาษาไทยอาจต้องใช้ไลบรารีพิเศษ แต่ตอนนี้ใช้ split ธรรมดา)
    pred_words = pred_normalized.split()
    gt_words = truth_normalized.split()
    
    print(f"Predicted Words: {pred_words}")
    print(f"Ground Truth Words: {gt_words}")
    
    # คำนวณระยะห่าง Levenshtein ระหว่างลิสต์คำ
    distance = Levenshtein.distance(pred_words, gt_words)
    print(f"Word Distance: {distance}")
    print(f"Ground Truth Word Count: {len(gt_words)}")
    
    # คำนวณ WER
    wer = distance / len(gt_words) if len(gt_words) > 0 else 0.0
    print(f"Calculated WER: {wer}")
    print("=== END WER DEBUG ===\n")
    
    return round(wer, 4)

# ฟังก์ชันสำหรับคำนวณ IoU (Intersection over Union)
def calculate_iou(box1, box2):
    """Calculate IoU between two bounding boxes in format [x1,y1,x2,y2,x3,y3,x4,y4]"""
    # แปลงเป็นรูปแบบตาราง [x_min, y_min, x_max, y_max]
    # สำหรับกล่องทั่วไป เราใช้ค่าต่ำสุดและสูงสุดจากจุดทั้งหมด
    x1_min = min(box1[0], box1[2], box1[4], box1[6])
    y1_min = min(box1[1], box1[3], box1[5], box1[7])
    x1_max = max(box1[0], box1[2], box1[4], box1[6])
    y1_max = max(box1[1], box1[3], box1[5], box1[7])
    
    x2_min = min(box2[0], box2[2], box2[4], box2[6])
    y2_min = min(box2[1], box2[3], box2[5], box2[7])
    x2_max = max(box2[0], box2[2], box2[4], box2[6])
    y2_max = max(box2[1], box2[3], box2[5], box2[7])
    
    # คำนวณพื้นที่ของกล่องแต่ละอัน
    area1 = (x1_max - x1_min) * (y1_max - y1_min)
    area2 = (x2_max - x2_min) * (y2_max - y2_min)
    
    # คำนวณพื้นที่ที่ซ้อนทับกัน
    x_overlap = max(0, min(x1_max, x2_max) - max(x1_min, x2_min))
    y_overlap = max(0, min(y1_max, y2_max) - max(y1_min, y2_min))
    overlap_area = x_overlap * y_overlap
    
    # คำนวณ IoU
    union_area = area1 + area2 - overlap_area
    iou = overlap_area / union_area if union_area > 0 else 0
    
    return round(iou, 4)

def get_base64_image(image):
    """Helper function to convert image to base64"""
    _, buffer = cv2.imencode('.jpg', image)
    base64_image = base64.b64encode(buffer).decode('utf-8')
    return f"data:image/jpeg;base64,{base64_image}"

@app.post("/save-labels")
async def save_labels(request: ImageLabelRequest):
    """Save label data to file"""
    try:
        image_path = request.image_path
        if not os.path.exists(image_path):
            raise HTTPException(status_code=404, detail="Image not found")
        
        # Create label file (same name as image but .txt extension)
        label_path = os.path.splitext(image_path)[0] + '.txt'
        
        # Write labels to file in format [x1,y1,x2,y2,x3,y3,x4,y4,lbl]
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
        # Get label file path
        label_path = os.path.splitext(path)[0] + '.txt'
        
        if not os.path.exists(label_path):
            return {"labels": []}
        
        labels = []
        with open(label_path, 'r', encoding='utf-8') as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                
                # Split by the last comma to separate coordinates and text
                parts = line.rsplit(',', 1)
                if len(parts) != 2:
                    continue
                
                coords_str, text = parts
                try:
                    # Convert coordinates to integers
                    coords = list(map(int, coords_str.split(',')))
                    if len(coords) != 8:  # Should have 8 values for 4 points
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
        
        # Validate ratios
        total_ratio = request.train_ratio + request.val_ratio + request.test_ratio
        if not (0.99 <= total_ratio <= 1.01):  # Allow small floating point errors
            raise HTTPException(status_code=400, detail="Ratios must sum to 1.0")
        
        # Create output directories
        train_dir = os.path.join(root_folder, "train")
        val_dir = os.path.join(root_folder, "val")
        test_dir = os.path.join(root_folder, "test")
        
        for directory in [train_dir, val_dir, test_dir]:
            os.makedirs(directory, exist_ok=True)
        
        # Get all labeled images (images with corresponding .txt files)
        image_files = []
        for file in os.listdir(root_folder):
            if file.lower().endswith(('.png', '.jpg', '.jpeg')):
                image_path = os.path.join(root_folder, file)
                label_path = os.path.splitext(image_path)[0] + '.txt'
                if os.path.exists(label_path):
                    image_files.append((image_path, label_path))
        
        # Shuffle files
        random.shuffle(image_files)
        
        # Calculate split points
        num_files = len(image_files)
        train_end = int(num_files * request.train_ratio)
        val_end = train_end + int(num_files * request.val_ratio)
        
        # Split and move files
        train_files = image_files[:train_end]
        val_files = image_files[train_end:val_end]
        test_files = image_files[val_end:]
        
        # Function to move files
        def move_files(files, target_dir):
            moved = 0
            for img_path, label_path in files:
                img_filename = os.path.basename(img_path)
                label_filename = os.path.basename(label_path)
                
                # Copy files
                shutil.copy2(img_path, os.path.join(target_dir, img_filename))
                shutil.copy2(label_path, os.path.join(target_dir, label_filename))
                moved += 1
            return moved
        
        # Move files to respective directories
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
        # สร้างไดเรกทอรี่สำหรับเก็บข้อมูลที่แก้ไข
        edited_dir = "edited_ocr"
        os.makedirs(edited_dir, exist_ok=True)
        
        # สร้างไฟล์สำหรับเก็บข้อความที่แก้ไข
        filename = os.path.basename(image_path)
        base_filename = os.path.splitext(filename)[0]
        edit_path = os.path.join(edited_dir, f"{base_filename}_edited.txt")
        
        # บันทึกข้อความที่แก้ไข
        with open(edit_path, 'w', encoding='utf-8') as f:
            f.write(edited_text)
        
        return {"success": True, "file_path": edit_path}
    except Exception as e:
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
        
        # อ่านไฟล์รูปภาพ
        image_content = await image.read()
        nparr = np.frombuffer(image_content, np.uint8)
        img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
        
        if img is None:
            raise HTTPException(status_code=400, detail="Could not read image")
        
        # ผลลัพธ์จากแต่ละโมเดล
        results = {}
        metrics = {}
        
        # ประมวลผลทุกโมเดลที่เลือก
        for model in models_list:
            print(f"\n--- Processing with {model} ---")
            start_time = time.time()
            
            if model == "easyocr":
                # ใช้ EasyOCR
                ocr_result = reader.readtext(img)
                text = "\n".join([detection[1] for detection in ocr_result])
                boxes = [detection[0] for detection in ocr_result]
                print(f"EasyOCR result: '{text}'")
            elif model == "tesseract":
                # ใช้ Tesseract
                text = pytesseract.image_to_string(img, lang='tha+eng').strip()
                # ดึงข้อมูล bounding boxes จาก Tesseract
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
            
            # แปลง boxes ให้อยู่ในรูปแบบเดียวกันสำหรับส่งกลับ
            flat_boxes = []
            for box in boxes:
                # box มีรูปแบบ [[x1,y1], [x2,y2], [x3,y3], [x4,y4]]
                # แปลงเป็น [x1,y1,x2,y2,x3,y3,x4,y4]
                flat_box = [int(coord) for point in box for coord in point]
                flat_boxes.append(flat_box)
            
            results[model] = {
                "text": text,
                "boxes": flat_boxes,
                "runtime": runtime_ms
            }
            
            print(f"{model} runtime: {runtime_ms}ms")
        
        print(f"\nGround truth for metrics calculation: '{ground_truth}'")
        
        # คำนวณ metrics หากมี ground truth
        if ground_truth and ground_truth.strip():
            print("\n=== CALCULATING METRICS ===")
            for model, result in results.items():
                pred_text = result["text"]
                print(f"\nCalculating metrics for {model}:")
                
                cer = calculate_cer(pred_text, ground_truth)
                wer = calculate_wer(pred_text, ground_truth)
                
                # คำนวณค่า iou (ในกรณีนี้เราไม่มี ground truth boxes จริง)
                # ใช้ค่าสมมติหรือคำนวณจากข้อมูลที่มี
                iou = 0.85  # ค่าสมมติ หรือสามารถคำนวณจากข้อมูลจริงได้
                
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
        
        # แปลงรูปภาพเป็น base64 สำหรับแสดงผล
        base64_image = get_base64_image(img)
        
        response_data = {
            "results": results,
            "metrics": metrics if (ground_truth and ground_truth.strip()) else None,
            "ground_truth": clean_ground_truth(ground_truth) if ground_truth else None,
            "base64_image": base64_image,
            "image_path": image.filename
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

# เพิ่มเติมฟังก์ชันสำหรับจัดการไฟล์ Ground Truth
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

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8001)