from fastapi import APIRouter, UploadFile, File, HTTPException, Depends, Form
from fastapi.responses import FileResponse, Response
from sqlalchemy.orm import Session
from typing import List, Optional
import uuid
import cv2
import numpy as np
import os

from app.database import get_db
from app.schemas.models import ImageLabelRequest, SuccessResponse
from app.services.database_service import (
    save_image_to_db, get_image_by_id, get_all_images, 
    delete_image_from_db
)
from app.services.ocr_service import process_image_with_easyocr, get_base64_image
from app.utils.image_utils import load_image_from_bytes
from app.utils.file_utils import save_labels_to_file, load_labels_from_file
from pydantic import BaseModel, ConfigDict

router = APIRouter(tags=["images"])
legacy_router = APIRouter(tags=["legacy"])

# Legacy routes without prefix for backward compatibility
@legacy_router.post("/upload-image")
async def upload_image_legacy_endpoint(file: UploadFile = File(...), db: Session = Depends(get_db)):
    """Legacy upload endpoint for backward compatibility"""
    return await upload_image_endpoint(file, db)

@legacy_router.post("/process-image")
async def process_image_legacy_endpoint(image_path: str = Form(...), db: Session = Depends(get_db)):
    """Legacy process image endpoint for backward compatibility"""
    return await process_image_endpoint(image_path, db)

@legacy_router.get("/load-labels/{path:path}")
def load_labels_legacy_endpoint(path: str):
    """Legacy load labels endpoint for backward compatibility"""
    return load_labels_endpoint(path)

@legacy_router.post("/save-labels")
async def save_labels_legacy_endpoint(request: ImageLabelRequest):
    """Legacy save labels endpoint for backward compatibility"""
    return await save_labels_endpoint(request)

class ImageInfo(BaseModel):
    id: int
    filename: str
    original_filename: str
    file_path: str
    file_size: int
    width: int
    height: int
    mime_type: str
    upload_date: str
    created_at: str
    model_config = ConfigDict(protected_namespaces=())

class ImageListResponse(BaseModel):
    images: List[ImageInfo]
    total: int
    model_config = ConfigDict(protected_namespaces=())

class UploadImageResponse(BaseModel):
    success: bool
    file_path: str
    image_id: int
    filename: str
    original_filename: str
    file_size: int
    width: int
    height: int
    upload_date: str
    stored_in_database: bool
    model_config = ConfigDict(protected_namespaces=())

class ProcessImageResponse(BaseModel):
    image_path: str
    original_filename: str
    base64_image: str
    detections: List[dict]
    model_config = ConfigDict(protected_namespaces=())

class SaveLabelsResponse(BaseModel):
    success: bool
    label_path: str
    model_config = ConfigDict(protected_namespaces=())

class LoadLabelsResponse(BaseModel):
    labels: List[dict]
    model_config = ConfigDict(protected_namespaces=())

@router.get("/", response_model=ImageListResponse)
def get_all_images_endpoint(db: Session = Depends(get_db)):
    """Get all image data from database"""
    try:
        images = get_all_images(db)
        image_list = [
            ImageInfo(
                id=img.id,
                filename=img.filename,
                original_filename=img.original_filename,
                file_path=img.file_path,
                file_size=img.file_size,
                width=img.width,
                height=img.height,
                mime_type=img.mime_type,
                upload_date=img.upload_date.isoformat(),
                created_at=img.created_at.isoformat()
            ) for img in images
        ]
        return ImageListResponse(images=image_list, total=len(images))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/list/all")
def list_all_images_endpoint(db: Session = Depends(get_db)):
    """List all images"""
    try:
        images = get_all_images(db)
        
        image_list = []
        for img in images:
            image_list.append({
                "id": img.id,
                "filename": img.filename,
                "original_filename": img.original_filename,
                "file_path": img.file_path,
                "file_size": img.file_size,
                "has_file_data": bool(img.file_data),
                "file_data_size": len(img.file_data) if img.file_data else 0,
                "width": img.width,
                "height": img.height,
                "mime_type": img.mime_type,
                "upload_date": img.upload_date.isoformat() if img.upload_date else None
            })
        
        return {
            "success": True,
            "total_images": len(image_list),
            "images": image_list
        }
        
    except Exception as e:
        return {
            "success": False,
            "error": str(e),
            "total_images": 0,
            "images": []
        }


@router.get("/file/{image_id}")
def get_image_from_database_endpoint(image_id: int, db: Session = Depends(get_db)):
    """Get image file from database"""
    try:
        image = get_image_by_id(db, image_id)
        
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

@router.get("/{image_id}/data")
def get_image_data_endpoint(image_id: int, db: Session = Depends(get_db)):
    """Get image data (base64) by ID for CRAFT detection"""
    try:
        db_image = get_image_by_id(db, image_id)
        if not db_image:
            raise HTTPException(status_code=404, detail=f"Image not found in database: {image_id}")
        
        if not db_image.file_data:
            raise HTTPException(status_code=404, detail=f"Image file data not found for ID: {image_id}")
        
        # Convert binary data to base64
        import base64
        base64_data = base64.b64encode(db_image.file_data).decode('utf-8')
        
        return {
            "success": True,
            "mime_type": db_image.mime_type,
            "base64_data": base64_data,
            "filename": db_image.filename,
            "original_filename": db_image.original_filename,
            "image_id": image_id,
            "file_size": db_image.file_size,
            "dimensions": {
                "width": db_image.width,
                "height": db_image.height
            }
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/{image_id}", response_model=ImageInfo)
def get_image_by_id_endpoint(image_id: int, db: Session = Depends(get_db)):
    """Get image data by ID"""
    try:
        image = get_image_by_id(db, image_id)
        if not image:
            raise HTTPException(status_code=404, detail="Image not found")
        return ImageInfo(
            id=image.id,
            filename=image.filename,
            original_filename=image.original_filename,
            file_path=image.file_path,
            file_size=image.file_size,
            width=image.width,
            height=image.height,
            mime_type=image.mime_type,
            upload_date=image.upload_date.isoformat(),
            created_at=image.created_at.isoformat()
        )
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.delete("/{image_id}", response_model=SuccessResponse)
def delete_image_endpoint(image_id: int, db: Session = Depends(get_db)):
    """Delete image from database and file"""
    try:
        image = get_image_by_id(db, image_id)
        if not image:
            raise HTTPException(status_code=404, detail="Image not found")
        if image.file_path and os.path.exists(image.file_path):
            os.remove(image.file_path)
        delete_image_from_db(db, image_id)
        return SuccessResponse(success=True, message=f"Image {image_id} deleted successfully")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/upload", response_model=UploadImageResponse)
async def upload_image_endpoint(file: UploadFile = File(...), db: Session = Depends(get_db)):
    """Upload an image file and save to database"""
    import traceback
    try:
        print(f"DEBUG: Received file: {file.filename}, content_type: {file.content_type}")
        if not file.content_type or not file.content_type.startswith('image/'):
            raise HTTPException(status_code=400, detail="File must be an image")
        file_content = await file.read()
        file_size = len(file_content)
        print(f"DEBUG: File size: {file_size}")
        if file_size == 0:
            raise HTTPException(status_code=400, detail="Empty file")
        img = load_image_from_bytes(file_content)
        if img is None:
            raise HTTPException(status_code=400, detail="Could not decode image")
        height, width = img.shape[:2]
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
            return UploadImageResponse(
                success=True,
                file_path=f"database://{db_image.id}",
                image_id=db_image.id,
                filename=unique_filename,
                original_filename=file.filename,
                file_size=file_size,
                width=width,
                height=height,
                upload_date=db_image.upload_date.isoformat(),
                stored_in_database=True
            )
        except Exception as db_error:
            print(f"DEBUG: Database error: {str(db_error)}")
            traceback.print_exc()
            raise HTTPException(status_code=500, detail=f"Database error: {str(db_error)}")
    except HTTPException:
        raise
    except Exception as e:
        print(f"DEBUG: Upload error: {str(e)}")
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Upload error: {str(e)}")

@router.post("/process", response_model=ProcessImageResponse)
async def process_image_endpoint(image_path: str = Form(...), db: Session = Depends(get_db)):
    """Process image with EasyOCR - supports both file and database path with caching"""
    import time
    
    try:
        original_filename = None
        image_id = None
        start_time = time.time()
        
        # Get image ID for caching
        from app.services.database_service import (
            get_image_id_by_path, get_ocr_result_by_image_and_model, 
            save_ocr_result_to_db_enhanced, get_image_by_id
        )
        image_id = get_image_id_by_path(db, image_path)
        
        # Check if we already have OCR results for this image
        if image_id:
            existing_result = get_ocr_result_by_image_and_model(db, image_id, "easyocr")
            if existing_result:
                # Return cached result
                db_image = get_image_by_id(db, image_id)
                if db_image and db_image.file_data:
                    image = load_image_from_bytes(db_image.file_data)
                    if image is not None:
                        # Parse bounding boxes from JSON
                        import json
                        bounding_boxes = json.loads(existing_result.bounding_boxes) if existing_result.bounding_boxes else []
                        
                        # Convert back to detections format
                        detections = []
                        text_lines = existing_result.extracted_text.split('\n') if existing_result.extracted_text else []
                        
                        for i, bbox in enumerate(bounding_boxes):
                            # Convert flat coordinates back to polygon format
                            if len(bbox) >= 8:
                                coordinates = [
                                    [bbox[0], bbox[1]], [bbox[2], bbox[3]], 
                                    [bbox[4], bbox[5]], [bbox[6], bbox[7]]
                                ]
                                text = text_lines[i] if i < len(text_lines) else ""
                                detections.append({
                                    'text': text,
                                    'confidence': existing_result.confidence,
                                    'coordinates': coordinates
                                })
                        
                        return ProcessImageResponse(
                            image_path=db_image.original_filename,
                            original_filename=db_image.original_filename,
                            base64_image=get_base64_image(image),
                            detections=detections
                        )
        
        # If no cached result, process the image
        if image_path.startswith("database://"):
            try:
                image_id = int(image_path[11:])
                
                db_image = get_image_by_id(db, image_id)
                if not db_image or not db_image.file_data:
                    raise HTTPException(status_code=404, detail=f"Image not found in database: {image_id}")
                
                image = load_image_from_bytes(db_image.file_data)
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
        
        # Process with EasyOCR
        detections = process_image_with_easyocr(image)
        processing_time = int((time.time() - start_time) * 1000)
        
        # Save results to database if we have an image_id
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
        
        return ProcessImageResponse(
            image_path=display_path,
            original_filename=original_filename,
            base64_image=get_base64_image(image),
            detections=detections
        )
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/save-labels", response_model=SaveLabelsResponse)
async def save_labels_endpoint(request: ImageLabelRequest):
    """Save label data to file"""
    try:
        label_path = save_labels_to_file(request.image_path, request.labels)
        return SaveLabelsResponse(success=True, label_path=label_path)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/load-labels/{path:path}", response_model=LoadLabelsResponse)
def load_labels_endpoint(path: str):
    """Load labels for an image"""
    try:
        labels = load_labels_from_file(path)
        return LoadLabelsResponse(labels=labels)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
