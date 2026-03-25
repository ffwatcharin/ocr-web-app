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
    calculate_cer, calculate_wer, calculate_iou, clean_ground_truth,
    parse_ground_truth_with_boxes, calculate_average_iou
)
from app.utils.image_utils import load_image_from_bytes

router = APIRouter(tags=["ocr"])
legacy_router = APIRouter(tags=["legacy"])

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

# Legacy routes without prefix for backward compatibility
@legacy_router.post("/ocr-process")
async def ocr_process_legacy_endpoint(
    image: UploadFile = File(...),
    models: str = Form(...),
    ground_truth: Optional[str] = Form(None)
):
    """Legacy OCR process endpoint for backward compatibility"""
    return await ocr_process_endpoint(image, models, ground_truth)

@legacy_router.post("/batch-process-images")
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
    import traceback
    try:
        print(f"DEBUG: OCR Process - image: {image.filename}, models: {models}")
        models_list = json.loads(models)
        
        image_content = await image.read()
        img = load_image_from_bytes(image_content)
        
        if img is None:
            raise HTTPException(status_code=400, detail="Could not read image")
        
        results = {}
        metrics = {}
        
        for model in models_list:
            start_time = time.time()

            if model == "easyocr":
                detections = process_image_with_easyocr(img)
                text = "\n".join([detection['text'] for detection in detections])
                boxes = [detection['coordinates'] for detection in detections]
            elif model == "tesseract":
                text, boxes = process_image_with_tesseract(img)
            else:
                continue

            end_time = time.time()
            runtime_ms = int((end_time - start_time) * 1000)
            
            flat_boxes = []
            for box in boxes:
                if isinstance(box, list):
                    flat_box = []
                    for point in box:
                        if isinstance(point, (list, tuple)):
                            flat_box.extend([int(coord) for coord in point])
                        else:
                            flat_box.append(int(point))
                    flat_boxes.append(flat_box)
            
            results[model] = {
                "text": text,
                "boxes": flat_boxes,
                "runtime": runtime_ms
            }
        
        if ground_truth and ground_truth.strip():
            # Parse ground truth to extract text and boxes
            gt_clean_text, gt_boxes = parse_ground_truth_with_boxes(ground_truth)

            for model, result in results.items():
                pred_text = result["text"]

                # Calculate CER and WER using cleaned text
                cer = calculate_cer(pred_text, gt_clean_text if gt_clean_text else ground_truth)
                wer = calculate_wer(pred_text, gt_clean_text if gt_clean_text else ground_truth)

                # Calculate average IOU if ground truth boxes are available
                pred_boxes = result.get("boxes", [])
                if gt_boxes and pred_boxes:
                    iou = calculate_average_iou(pred_boxes, gt_boxes)
                else:
                    iou = "N/A"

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
        print(f"DEBUG: OCR Process error: {str(e)}")
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/batch-process", response_model=BatchProcessResponse)
async def batch_process_images_endpoint(image_paths: List[str], db: Session = Depends(get_db)):
    """Process multiple images with EasyOCR with caching support"""
    import time
    from app.services.database_service import (
        get_image_id_by_path, get_ocr_result_by_image_and_model, 
        save_ocr_result_to_db_enhanced
    )
    
    try:
        results = []
        
        for image_path in image_paths:
            start_time = time.time()
            
            # Check if image exists (for file paths)
            if not image_path.startswith("database://") and not os.path.exists(image_path):
                results.append({
                    "image_path": image_path,
                    "error": f"Image not found: {image_path}",
                    "success": False
                })
                continue
            
            try:
                # Get image ID for caching
                image_id = get_image_id_by_path(db, image_path)
                
                # Check for cached result first
                cached_result = None
                if image_id:
                    cached_result = get_ocr_result_by_image_and_model(db, image_id, "easyocr")
                
                if cached_result:
                    # Use cached result
                    print(f"Using cached result for: {image_path}")
                    
                    # Load image for base64 encoding
                    if image_path.startswith("database://"):
                        from app.services.database_service import get_image_by_id
                        db_image = get_image_by_id(db, image_id)
                        if db_image and db_image.file_data:
                            image = load_image_from_bytes(db_image.file_data)
                        else:
                            image = None
                    else:
                        image = cv2.imread(image_path)
                    
                    base64_image = None
                    if image is not None and len(results) < 5:
                        base64_image = get_base64_image(image)
                    
                    # Parse cached detections
                    import json
                    bounding_boxes = json.loads(cached_result.bounding_boxes) if cached_result.bounding_boxes else []
                    text_lines = cached_result.extracted_text.split('\n') if cached_result.extracted_text else []
                    
                    detections = []
                    for i, bbox in enumerate(bounding_boxes):
                        if len(bbox) >= 8:
                            coordinates = [
                                [bbox[0], bbox[1]], [bbox[2], bbox[3]], 
                                [bbox[4], bbox[5]], [bbox[6], bbox[7]]
                            ]
                            text = text_lines[i] if i < len(text_lines) else ""
                            detections.append({
                                'text': text,
                                'confidence': cached_result.confidence,
                                'coordinates': coordinates
                            })
                    
                    results.append({
                        "image_path": image_path,
                        "base64_image": base64_image,
                        "detections": detections,
                        "success": True,
                        "cached": True
                    })
                    continue
                
                # Process image (no cache found)
                print(f"Processing image (not cached): {image_path}")
                
                if image_path.startswith("database://"):
                    from app.services.database_service import get_image_by_id
                    db_image = get_image_by_id(db, image_id)
                    if not db_image or not db_image.file_data:
                        results.append({
                            "image_path": image_path,
                            "error": f"Image not found in database: {image_id}",
                            "success": False
                        })
                        continue
                    
                    image = load_image_from_bytes(db_image.file_data)
                    if image is None:
                        results.append({
                            "image_path": image_path,
                            "error": f"Could not decode image from database: {image_id}",
                            "success": False
                        })
                        continue
                else:
                    image = cv2.imread(image_path)
                    if image is None:
                        results.append({
                            "image_path": image_path,
                            "error": f"Could not read image: {image_path}",
                            "success": False
                        })
                        continue
                
                # Process with EasyOCR
                detections = process_image_with_easyocr(image)
                processing_time = int((time.time() - start_time) * 1000)
                
                # Save to database if we have an image_id
                if image_id:
                    try:
                        save_ocr_result_to_db_enhanced(
                            db=db,
                            image_id=image_id,
                            model_name="easyocr",
                            detections=detections,
                            processing_time_ms=processing_time
                        )
                    except Exception as save_error:
                        print(f"Warning: Could not save OCR result to database: {save_error}")
                
                base64_image = None
                if len(results) < 5:
                    base64_image = get_base64_image(image)
                
                results.append({
                    "image_path": image_path,
                    "base64_image": base64_image,
                    "detections": detections,
                    "success": True,
                    "cached": False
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