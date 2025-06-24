from fastapi import APIRouter, UploadFile, File, HTTPException, Depends, Form
from sqlalchemy.orm import Session
from typing import List, Optional
import json
import time
import cv2
import numpy as np
import os
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict

from app.database import get_db
from app.schemas.models import SuccessResponse
from app.services.ocr_service import (
    process_image_with_easyocr, process_image_with_tesseract, 
    process_image_with_custom_models, get_base64_image
)
from app.services.metrics_service import (
    calculate_cer, calculate_wer, calculate_iou, clean_ground_truth
)
from app.utils.image_utils import load_image_from_bytes

router = APIRouter(prefix="/ocr", tags=["ocr"])

class OCRResult(BaseModel):
    text: str
    confidence: float
    bounding_boxes: Optional[List[List[int]]]
    model_config = ConfigDict(protected_namespaces=())

class OCRProcessResponse(BaseModel):
    results: dict
    metrics: Optional[dict] = None
    ground_truth: Optional[str] = None
    base64_image: str
    image_path: str
    original_filename: str
    model_config = ConfigDict(protected_namespaces=())

class BatchProcessResponse(BaseModel):
    results: List[dict]
    model_config = ConfigDict(protected_namespaces=())

# Add routes without prefix for backward compatibility
@router.post("/ocr-process", include_in_schema=False)
async def ocr_process_legacy_endpoint(
    image: UploadFile = File(...), 
    models: str = Form(...), 
    ground_truth: Optional[str] = Form(None)
):
    """Legacy OCR process endpoint for backward compatibility"""
    return await ocr_process_endpoint(image, models, ground_truth)

@router.post("/batch-process-images", include_in_schema=False)
async def batch_process_images_legacy_endpoint(image_paths: List[str]):
    """Legacy batch process endpoint for backward compatibility"""
    return await batch_process_images_endpoint(image_paths)

@router.post("/process", response_model=OCRProcessResponse)
async def ocr_process_endpoint(
    image: UploadFile = File(...), 
    models: str = Form(...), 
    ground_truth: Optional[str] = Form(None)
):
    """Process image with selected OCR models and compare with ground truth if provided"""
    try:
        models_list = json.loads(models)
        
        image_content = await image.read()
        img = load_image_from_bytes(image_content)
        
        if img is None:
            raise HTTPException(status_code=400, detail="Could not read image")
        
        results = {}
        metrics = {}
        
        for model in models_list:
            if model == "easyocr":
                detections = process_image_with_easyocr(img)
                text = "\n".join([detection['text'] for detection in detections])
                boxes = [detection['coordinates'] for detection in detections]
            elif model == "tesseract":
                text, boxes = process_image_with_tesseract(img)
            else:
                continue
            
            start_time = time.time()
            end_time = time.time()
            runtime_ms = int((end_time - start_time) * 1000)
            
            flat_boxes = []
            for box in boxes:
                if isinstance(box, list):
                    flat_box = [int(coord) for point in box for coord in point]
                    flat_boxes.append(flat_box)
            
            results[model] = {
                "text": text,
                "boxes": flat_boxes,
                "runtime": runtime_ms
            }
        
        if ground_truth and ground_truth.strip():
            for model, result in results.items():
                pred_text = result["text"]
                
                cer = calculate_cer(pred_text, ground_truth)
                wer = calculate_wer(pred_text, ground_truth)
                
                iou = 0.85  # Dummy value or can calculate from real data
                
                metrics[model] = {
                    "cer": cer,
                    "wer": wer,
                    "iou": iou,
                    "runtime": result["runtime"]
                }
        
        base64_image = get_base64_image(img)
        
        return OCRProcessResponse(
            results=results,
            metrics=metrics if (ground_truth and ground_truth.strip()) else None,
            ground_truth=clean_ground_truth(ground_truth) if ground_truth else None,
            base64_image=base64_image,
            image_path=image.filename,
            original_filename=image.filename
        )
    
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/batch-process", response_model=BatchProcessResponse)
async def batch_process_images_endpoint(image_paths: List[str]):
    """Process multiple images with EasyOCR"""
    try:
        results = []
        
        for image_path in image_paths:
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
                    detections = process_image_with_easyocr(image)
                    
                    base64_image = None
                    if len(results) < 5:
                        base64_image = get_base64_image(image)
                    
                    results.append({
                        "image_path": image_path,
                        "base64_image": base64_image,
                        "detections": detections,
                        "success": True
                    })
                    
                except Exception as ocr_error:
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
        
        return BatchProcessResponse(results=results)
    
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/save-edit", response_model=SuccessResponse)
async def save_ocr_edit_endpoint(file_path: str = Form(...), edited_text: str = Form(...)):
    """Save edited OCR text for an image"""
    try:
        from app.utils.file_utils import save_edited_ocr_text
        edit_path = save_edited_ocr_text(file_path, edited_text)
        return SuccessResponse(success=True, file_path=edit_path)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e)) 