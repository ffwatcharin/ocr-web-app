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

router = APIRouter(tags=["craft"])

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

@router.get("/models")
def get_available_models():
    """Get list of available CRAFT models"""
    try:
        models_dir = "uploaded_models"
        if not os.path.exists(models_dir):
            return {
                "success": True,
                "models": [],
                "message": "No models directory found"
            }
        
        models = []
        for filename in os.listdir(models_dir):
            if filename.lower().endswith(('.pth', '.pt')):
                file_path = os.path.join(models_dir, filename)
                file_stat = os.stat(file_path)
                
                # Try to get model info from craft service if it's loaded
                model_info = {}
                craft_service = get_craft_service()
                if craft_service.is_loaded and craft_service.model_path == file_path:
                    model_info = craft_service.model_info
                
                models.append({
                    "name": filename,
                    "original_name": filename,
                    "custom_name": None,  # Will be populated if we store custom names
                    "path": file_path,
                    "size": file_stat.st_size,
                    "size_mb": round(file_stat.st_size / (1024 * 1024), 2),
                    "upload_date": file_stat.st_mtime,
                    "model_info": model_info,
                    "is_loaded": craft_service.is_loaded and craft_service.model_path == file_path
                })
        
        # Sort by upload date (newest first)
        models.sort(key=lambda x: x["upload_date"], reverse=True)
        
        return {
            "success": True,
            "models": models,
            "total_count": len(models)
        }
        
    except Exception as e:
        return {
            "success": False,
            "message": f"Error loading models: {str(e)}",
            "models": []
        }

class ModelLoadRequest(BaseModel):
    model_path: str

@router.post("/load-model")
def load_craft_model(request: ModelLoadRequest):
    """Load a specific CRAFT model by path"""
    craft_service = get_craft_service()
    
    try:
        if not os.path.exists(request.model_path):
            raise HTTPException(status_code=404, detail="Model file not found")
        
        # Unload current model if any
        if craft_service.is_loaded:
            craft_service.unload_model()
        
        # Load the selected model
        config = {
            "use_cuda": True,
            "file_size": os.path.getsize(request.model_path)
        }
        
        result = craft_service.load_model(request.model_path, config)
        
        if result["success"]:
            return {
                "success": True,
                "message": f"Model loaded successfully: {os.path.basename(request.model_path)}",
                "model_info": {
                    "name": os.path.basename(request.model_path),
                    "path": request.model_path,
                    "device": result["device"]
                }
            }
        else:
            raise HTTPException(status_code=500, detail=result["message"])
            
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error loading model: {str(e)}")

@router.post("/upload-model")
async def upload_craft_model(
    file: UploadFile = File(...),
    model_name: Optional[str] = Form(None)
):
    """Upload CRAFT model file with optional custom name"""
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
        
        # Generate filename with custom name if provided
        if model_name and model_name.strip():
            # Clean the custom name and add extension
            clean_name = "".join(c for c in model_name.strip() if c.isalnum() or c in (' ', '-', '_')).rstrip()
            clean_name = clean_name.replace(' ', '_')
            file_extension = os.path.splitext(file.filename)[1]
            filename = f"{clean_name}{file_extension}"
        else:
            filename = file.filename
        
        # Save the model file
        model_path = os.path.join(models_dir, filename)
        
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
                    "name": filename,
                    "original_name": file.filename,
                    "custom_name": model_name.strip() if model_name and model_name.strip() else None,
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

@router.get("/current-model")
def get_current_model():
    """Get information about the currently loaded CRAFT model"""
    craft_service = get_craft_service()
    
    if not craft_service.is_loaded:
        return {
            "success": False,
            "message": "No model currently loaded",
            "model_loaded": False
        }
    
    try:
        model_path = craft_service.model_path
        model_name = os.path.basename(model_path) if model_path else "Unknown"
        
        # Get file stats
        file_stat = os.stat(model_path) if model_path and os.path.exists(model_path) else None
        
        return {
            "success": True,
            "model_loaded": True,
            "model_info": {
                "name": model_name,
                "path": model_path,
                "size_bytes": file_stat.st_size if file_stat else None,
                "size_mb": round(file_stat.st_size / (1024 * 1024), 2) if file_stat else None,
                "upload_date": file_stat.st_mtime if file_stat else None,
                "model_details": craft_service.model_info,
                "device": str(craft_service.device),
                "device_type": craft_service.device_type
            }
        }
    except Exception as e:
        return {
            "success": False,
            "message": f"Error getting model info: {str(e)}",
            "model_loaded": False
        }

@router.get("/status")
def get_craft_status():
    """Get CRAFT service status and GPU information"""
    craft_service = get_craft_service()
    
    device_info = craft_service.get_device_info()
    
    return {
        "service_status": "running",
        "model_loaded": craft_service.is_loaded,
        "model_path": craft_service.model_path,
        "model_name": os.path.basename(craft_service.model_path) if craft_service.model_path else None,
        "model_info": craft_service.model_info,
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