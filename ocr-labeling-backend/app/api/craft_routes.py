from fastapi import APIRouter, UploadFile, File, HTTPException, Form
from fastapi.responses import JSONResponse
from typing import List, Optional
import os
import json
import time
import cv2
import numpy as np
from pydantic import BaseModel, ConfigDict

# Import CRAFT service
from app.services.craft_service import get_craft_service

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
async def upload_craft_model(file: UploadFile = File(...)):
    """Upload CRAFT model file"""
    craft_service = get_craft_service()
    
    try:
        # Validate file type
        if not file.filename.lower().endswith(('.pth', '.pt')):
            raise HTTPException(
                status_code=400, 
                detail="Invalid file type. Please upload .pth or .pt files only"
            )
        
        # Create models directory if it doesn't exist
        models_dir = "uploaded_models"
        os.makedirs(models_dir, exist_ok=True)
        
        # Save the model file
        model_path = os.path.join(models_dir, file.filename)
        
        with open(model_path, "wb") as buffer:
            content = await file.read()
            buffer.write(content)
        
        # Load model with CRAFT implementation
        config = {
            "use_cuda": True,
            "file_size": len(content)
        }
        
        result = craft_service.load_model(model_path, config)
        
        if result["success"]:
            return {
                "success": True,
                "message": "Model uploaded and loaded successfully",
                "model_info": {
                    "name": file.filename,
                    "path": model_path,
                    "size": len(content),
                    "upload_date": time.time(),
                    "device": result["device"]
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
        raise HTTPException(status_code=500, detail=f"Error uploading model: {str(e)}")

@router.delete("/model")
def remove_model():
    """Remove uploaded model and free GPU memory"""
    craft_service = get_craft_service()
    
    result = craft_service.unload_model()
    
    return {
        "success": result["success"],
        "message": result["message"],
        "device_info": craft_service.get_device_info()
    }

@router.post("/detect-single")
async def craft_single_detection(
    image: UploadFile = File(...),
    text_threshold: float = Form(0.7),
    link_threshold: float = Form(0.4),
    canvas_size: int = Form(1280),
    mag_ratio: float = Form(1.5),
    cuda: bool = Form(False)
):
    """Run CRAFT detection on a single image"""
    craft_service = get_craft_service()
    
    try:
        # Validate image
        if not image.content_type.startswith('image/'):
            raise HTTPException(status_code=400, detail="Invalid file type. Please upload an image.")
        
        # Read and decode image
        image_content = await image.read()
        nparr = np.frombuffer(image_content, np.uint8)
        img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
        
        if img is None:
            raise HTTPException(status_code=400, detail="Could not decode image")
        
        # Prepare config for CRAFT detection
        config = {
            "text_threshold": text_threshold,
            "link_threshold": link_threshold,
            "canvas_size": canvas_size,
            "mag_ratio": mag_ratio,
            "cuda": cuda,
            "low_text": 0.4,
            "detail": 1,
        }
        
        # Run CRAFT detection
        result = craft_service.detect_text(img, config)
        
        if result["success"]:
            return {
                "image_name": image.filename,
                "detections": result["detections"],
                "processing_time": result["processing_time"],
                "device_used": result["device_used"],
                "image_size": result["image_size"],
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
    """Run CRAFT detection on multiple images"""
    craft_service = get_craft_service()
    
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
            nparr = np.frombuffer(image_content, np.uint8)
            img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
            
            if img is not None:
                image_arrays.append(img)
                image_names.append(image_file.filename)
        
        if not image_arrays:
            raise HTTPException(status_code=400, detail="No valid images found")
        
        # Run batch detection
        results = craft_service.process_batch(image_arrays, detection_config)
        
        # Format results
        formatted_results = []
        for i, result in enumerate(results):
            formatted_result = {
                "image_name": image_names[i] if i < len(image_names) else f"image_{i}",
                "detections": result.get("detections", []),
                "processing_time": result.get("processing_time", 0),
                "device_used": result.get("device_used", "unknown"),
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

@router.get("/status")
def get_craft_status():
    """Get CRAFT service status and GPU information"""
    craft_service = get_craft_service()
    
    device_info = craft_service.get_device_info()
    
    return {
        "service_status": "running",
        "model_loaded": craft_service.is_loaded,
        "model_path": craft_service.model_path,
        "device_info": device_info,
        "memory_info": {
            "gpu_memory_allocated": f"{device_info.get('gpu_memory_allocated', 0):.2f} GB",
            "gpu_memory_cached": f"{device_info.get('gpu_memory_cached', 0):.2f} GB"
        } if device_info.get("cuda_available") else None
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
        else:
            return {
                "success": False,
                "message": "CUDA not available"
            }
    except Exception as e:
        return {
            "success": False,
            "message": f"Error clearing cache: {str(e)}"
        }