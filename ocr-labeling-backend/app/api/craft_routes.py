# แก้ไขไฟล์ ocr-labeling-backend/app/api/craft_routes.py
from fastapi import APIRouter, UploadFile, File, HTTPException, Form, Request
from fastapi.responses import JSONResponse
from typing import List, Optional
import os
import json
import time
import cv2
import numpy as np
import shutil
import asyncio
from pydantic import BaseModel, ConfigDict

# Import CRAFT service
from app.services.craft_service import get_craft_service
from app.utils.image_utils import load_image_from_bytes

router = APIRouter(prefix="/craft", tags=["craft"])

class CraftConfig(BaseModel):
    text_threshold: float = 0.7
    link_threshold: float = 0.4
    low_text: float = 0.4
    cuda: bool = False
    canvas_size: int = 1280
    mag_ratio: float = 1.5
    model_config = ConfigDict(protected_namespaces=())

@router.get("/device-info")
def get_device_info():
    """Get GPU/CPU device information"""
    craft_service = get_craft_service()
    return craft_service.get_device_info()

@router.post("/upload-model")
async def upload_craft_model(request: Request, file: UploadFile = File(...)):
    """Upload custom CRAFT model file - supports large files up to 1GB"""
    craft_service = get_craft_service()
    
    try:
        # Validate file type
        if not file.filename.lower().endswith(('.pth', '.pt')):
            raise HTTPException(
                status_code=400, 
                detail="Invalid file type. Please upload .pth or .pt files only"
            )
        
        # Check content length from headers
        content_length = request.headers.get('content-length')
        if content_length:
            content_length = int(content_length)
            # Set limit to 1GB (1024 * 1024 * 1024 bytes)
            max_size = 1024 * 1024 * 1024  # 1GB
            if content_length > max_size:
                raise HTTPException(
                    status_code=413,
                    detail=f"File too large. Maximum size is 1GB, received {content_length / (1024*1024):.1f}MB"
                )
        
        # Create models directory if it doesn't exist
        models_dir = "uploaded_models"
        os.makedirs(models_dir, exist_ok=True)
        
        # Remove old models to save space
        for old_file in os.listdir(models_dir):
            if old_file.endswith(('.pth', '.pt')):
                old_path = os.path.join(models_dir, old_file)
                try:
                    os.remove(old_path)
                    print(f"Removed old model: {old_file}")
                except Exception as e:
                    print(f"Warning: Could not remove old model {old_file}: {e}")
        
        # Save the new model file with progress tracking
        model_path = os.path.join(models_dir, file.filename)
        total_size = 0
        
        print(f"Starting upload of {file.filename}...")
        
        try:
            with open(model_path, "wb") as buffer:
                while True:
                    # Read in 8MB chunks for large files
                    chunk = await file.read(8 * 1024 * 1024)  # 8MB chunks
                    if not chunk:
                        break
                    buffer.write(chunk)
                    total_size += len(chunk)
                    
                    # Log progress for very large files
                    if total_size % (50 * 1024 * 1024) == 0:  # Log every 50MB
                        print(f"Uploaded {total_size / (1024*1024):.1f}MB...")
                    
                    # Allow other tasks to run
                    await asyncio.sleep(0)
        
        except Exception as write_error:
            # Clean up partial file
            if os.path.exists(model_path):
                os.remove(model_path)
            raise HTTPException(
                status_code=500, 
                detail=f"Error writing model file: {str(write_error)}"
            )
        
        print(f"Upload completed. Total size: {total_size / (1024*1024):.1f}MB")
        
        # Load model with custom CRAFT implementation
        config = {
            "use_cuda": True,
            "file_size": total_size,
            "upload_time": time.time()
        }
        
        print("Loading model into memory...")
        result = craft_service.load_model(model_path, config)
        
        if result["success"]:
            return {
                "success": True,
                "message": f"Custom CRAFT model uploaded and loaded successfully ({total_size / (1024*1024):.1f}MB)",
                "model_info": {
                    "name": file.filename,
                    "path": model_path,
                    "size": total_size,
                    "size_mb": round(total_size / (1024*1024), 1),
                    "upload_date": time.time(),
                    "device": result["device"],
                    "model_details": result.get("model_info", {})
                },
                "device_info": craft_service.get_device_info()
            }
        else:
            # Clean up file if loading failed
            if os.path.exists(model_path):
                os.remove(model_path)
            raise HTTPException(status_code=500, detail=result["message"])
        
    except HTTPException:
        raise
    except Exception as e:
        print(f"Unexpected error in model upload: {str(e)}")
        raise HTTPException(status_code=500, detail=f"Error uploading model: {str(e)}")

@router.delete("/model")
def remove_model():
    """Remove uploaded model and free GPU memory"""
    craft_service = get_craft_service()
    
    result = craft_service.unload_model()
    
    # Also remove model files from disk to free up space
    models_dir = "uploaded_models"
    removed_files = []
    if os.path.exists(models_dir):
        try:
            for filename in os.listdir(models_dir):
                if filename.endswith(('.pth', '.pt')):
                    file_path = os.path.join(models_dir, filename)
                    file_size = os.path.getsize(file_path)
                    os.remove(file_path)
                    removed_files.append({
                        "name": filename,
                        "size_mb": round(file_size / (1024*1024), 1)
                    })
        except Exception as e:
            print(f"Warning: Could not clean model directory: {e}")
    
    return {
        "success": result["success"],
        "message": result["message"] + f" (Freed {sum(f['size_mb'] for f in removed_files):.1f}MB from disk)",
        "removed_files": removed_files,
        "device_info": craft_service.get_device_info()
    }

@router.get("/models/list")
def list_uploaded_models():
    """List all uploaded models with size information"""
    models_dir = "uploaded_models"
    models = []
    
    if os.path.exists(models_dir):
        for filename in os.listdir(models_dir):
            if filename.endswith(('.pth', '.pt')):
                file_path = os.path.join(models_dir, filename)
                try:
                    stat = os.stat(file_path)
                    models.append({
                        "name": filename,
                        "path": file_path,
                        "size": stat.st_size,
                        "size_mb": round(stat.st_size / (1024*1024), 1),
                        "size_gb": round(stat.st_size / (1024*1024*1024), 2),
                        "modified": stat.st_mtime,
                        "extension": os.path.splitext(filename)[1]
                    })
                except Exception as e:
                    print(f"Error reading file {filename}: {e}")
    
    total_size_mb = sum(model["size_mb"] for model in models)
    
    return {
        "models": models,
        "count": len(models),
        "total_size_mb": round(total_size_mb, 1),
        "total_size_gb": round(total_size_mb / 1024, 2)
    }

@router.post("/detect-single")
async def craft_single_detection(
    image: UploadFile = File(...),
    text_threshold: float = Form(0.7),
    link_threshold: float = Form(0.4),
    canvas_size: int = Form(1280),
    mag_ratio: float = Form(1.5),
    low_text: float = Form(0.4)
):
    """Run CRAFT detection on a single image using uploaded model"""
    craft_service = get_craft_service()
    
    if not craft_service.is_loaded:
        raise HTTPException(
            status_code=400, 
            detail="No CRAFT model loaded. Please upload a model first."
        )
    
    try:
        # Validate image
        if not image.content_type.startswith('image/'):
            raise HTTPException(status_code=400, detail="Invalid file type. Please upload an image.")
        
        # Read and decode image
        image_content = await image.read()
        img = load_image_from_bytes(image_content)
        
        if img is None:
            raise HTTPException(status_code=400, detail="Could not decode image")
        
        # Prepare config for CRAFT detection
        config = {
            "text_threshold": text_threshold,
            "link_threshold": link_threshold,
            "canvas_size": canvas_size,
            "mag_ratio": mag_ratio,
            "low_text": low_text,
        }
        
        # Run CRAFT detection with uploaded model
        result = craft_service.detect_text(img, config)
        
        if result["success"]:
            return {
                "image_name": image.filename,
                "detections": result["detections"],
                "processing_time": result["processing_time"],
                "device_used": result["device_used"],
                "image_size": result["image_size"],
                "model_info": result.get("model_info", {}),
                "config": config,
                "status": "success"
            }
        else:
            raise HTTPException(status_code=500, detail=result["message"])
        
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error processing image: {str(e)}")

@router.post("/detect-batch")
async def craft_batch_detection(
    images: List[UploadFile] = File(...),
    config: str = Form(...)
):
    """Run CRAFT detection on multiple images using uploaded model"""
    craft_service = get_craft_service()
    
    if not craft_service.is_loaded:
        raise HTTPException(
            status_code=400, 
            detail="No CRAFT model loaded. Please upload a model first."
        )
    
    try:
        # Parse configuration
        detection_config = json.loads(config)
        
        # Process images
        image_arrays = []
        image_names = []
        
        for image_file in images:
            if not image_file.content_type.startswith('image/'):
                continue
            
            image_content = await image_file.read()
            img = load_image_from_bytes(image_content)
            
            if img is not None:
                image_arrays.append(img)
                image_names.append(image_file.filename)
        
        if not image_arrays:
            raise HTTPException(status_code=400, detail="No valid images found")
        
        # Run batch detection with uploaded model
        results = craft_service.process_batch(image_arrays, detection_config)
        
        # Format results
        formatted_results = []
        for i, result in enumerate(results):
            formatted_result = {
                "image_name": image_names[i] if i < len(image_names) else f"image_{i}",
                "detections": result.get("detections", []),
                "processing_time": result.get("processing_time", 0),
                "device_used": result.get("device_used", "unknown"),
                "model_info": result.get("model_info", {}),
                "status": "success" if result.get("success", False) else "error"
            }
            
            if not result.get("success", False):
                formatted_result["error"] = result.get("message", "Unknown error")
            
            formatted_results.append(formatted_result)
        
        return {
            "results": formatted_results,
            "total_processed": len(image_arrays),
            "success_count": sum(1 for r in results if r.get("success", False)),
            "device_info": craft_service.get_device_info()
        }
        
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error processing batch: {str(e)}")

# New endpoint for integration with Label OCR page
@router.post("/detect-for-labeling")
async def craft_detection_for_labeling(
    image_path: str = Form(...),
    text_threshold: float = Form(0.7),
    link_threshold: float = Form(0.4),
    canvas_size: int = Form(1280),
    mag_ratio: float = Form(1.5),
    low_text: float = Form(0.4)
):
    """Run CRAFT detection for Label OCR page integration"""
    craft_service = get_craft_service()
    
    if not craft_service.is_loaded:
        return {
            "success": False,
            "message": "No CRAFT model loaded. Using fallback detection.",
            "detections": [],
            "use_fallback": True
        }
    
    try:
        # Load image from path (supports both file paths and database paths)
        if image_path.startswith("database://"):
            # Handle database image loading
            from app.database import get_db
            from app.services.database_service import get_image_by_id
            from sqlalchemy.orm import Session
            
            try:
                image_id = int(image_path[11:])
                # This is a simplified approach - in real implementation, 
                # you'd need proper dependency injection
                db = next(get_db())
                db_image = get_image_by_id(db, image_id)
                if not db_image or not db_image.file_data:
                    raise Exception("Image not found in database")
                
                img = load_image_from_bytes(db_image.file_data)
            except Exception as e:
                raise Exception(f"Could not load database image: {str(e)}")
        else:
            # Handle file path
            if not os.path.exists(image_path):
                raise Exception(f"Image file not found: {image_path}")
            
            img = cv2.imread(image_path)
            if img is None:
                raise Exception(f"Could not read image: {image_path}")
        
        # Prepare config
        config = {
            "text_threshold": text_threshold,
            "link_threshold": link_threshold,
            "canvas_size": canvas_size,
            "mag_ratio": mag_ratio,
            "low_text": low_text,
        }
        
        # Run CRAFT detection
        result = craft_service.detect_text(img, config)
        
        if result["success"]:
            # Convert CRAFT detections to Label OCR format
            ocr_detections = []
            for detection in result["detections"]:
                ocr_detection = {
                    "coordinates": detection["bbox"],  # Already in [x1,y1,x2,y2,x3,y3,x4,y4] format
                    "text": f"text_{detection['id']+1}",  # Placeholder text
                    "confidence": detection["confidence"]
                }
                ocr_detections.append(ocr_detection)
            
            return {
                "success": True,
                "detections": ocr_detections,
                "processing_time": result["processing_time"],
                "device_used": result["device_used"],
                "model_info": result.get("model_info", {}),
                "original_path": image_path,
                "use_fallback": False
            }
        else:
            return {
                "success": False,
                "message": result["message"],
                "detections": [],
                "use_fallback": True
            }
            
    except Exception as e:
        return {
            "success": False,
            "message": f"CRAFT detection error: {str(e)}",
            "detections": [],
            "use_fallback": True
        }

@router.get("/status")
def get_craft_status():
    """Get CRAFT service status and model information"""
    craft_service = get_craft_service()
    
    device_info = craft_service.get_device_info()
    
    # Check for uploaded models
    models_dir = "uploaded_models"
    uploaded_models = []
    if os.path.exists(models_dir):
        for filename in os.listdir(models_dir):
            if filename.endswith(('.pth', '.pt')):
                file_path = os.path.join(models_dir, filename)
                try:
                    stat = os.stat(file_path)
                    uploaded_models.append({
                        "name": filename,
                        "size": stat.st_size,
                        "size_mb": round(stat.st_size / (1024*1024), 1),
                        "modified": stat.st_mtime
                    })
                except Exception as e:
                    print(f"Error reading model file {filename}: {e}")
    
    return {
        "service_status": "running",
        "model_loaded": craft_service.is_loaded,
        "model_path": craft_service.model_path,
        "model_info": craft_service.model_info,
        "uploaded_models": uploaded_models,
        "device_info": device_info,
        "memory_info": {
            "gpu_memory_allocated": f"{device_info.get('gpu_memory_allocated', 0):.2f} GB",
            "gpu_memory_cached": f"{device_info.get('gpu_memory_cached', 0):.2f} GB"
        } if device_info.get("cuda_available") else None,
        "max_upload_size": "1GB"
    }

@router.post("/clear-cache")
def clear_gpu_cache():
    """Clear GPU cache manually"""
    try:
        import torch
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
            return {
                "success": True,
                "message": "GPU cache cleared successfully"
            }
        elif hasattr(torch.backends, 'mps') and torch.backends.mps.is_available():
            if hasattr(torch.mps, 'empty_cache'):
                torch.mps.empty_cache()
            return {
                "success": True,
                "message": "MPS cache cleared successfully"
            }
        else:
            return {
                "success": False,
                "message": "No GPU acceleration available"
            }
    except Exception as e:
        return {
            "success": False,
            "message": f"Error clearing cache: {str(e)}"
        }