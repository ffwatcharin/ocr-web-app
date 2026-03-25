from fastapi import APIRouter, UploadFile, File, HTTPException, Depends
from fastapi.responses import FileResponse, JSONResponse
from sqlalchemy.orm import Session
import os
from typing import List
from pydantic import BaseModel, ConfigDict

from app.database import get_db
from app.schemas.models import SplitDatasetRequest, FolderItem, SuccessResponse
from app.utils.file_utils import (
    browse_folder, save_ground_truth_file, list_ground_truth_files,
    get_ground_truth_content, split_dataset, list_files_in_folder
)

router = APIRouter(prefix="/files", tags=["files"])
legacy_router = APIRouter(tags=["legacy"])

class FileListResponse(BaseModel):
    current_path: str
    items: List[FolderItem]
    model_config = ConfigDict(protected_namespaces=())

class GroundTruthUploadResponse(BaseModel):
    file_path: str
    file_name: str
    content: str
    model_config = ConfigDict(protected_namespaces=())

class SplitDatasetResponse(BaseModel):
    success: bool
    stats: dict
    model_config = ConfigDict(protected_namespaces=())

class GroundTruthListResponse(BaseModel):
    files: List[dict]
    model_config = ConfigDict(protected_namespaces=())

class GroundTruthContentResponse(BaseModel):
    name: str
    path: str
    content: str
    model_config = ConfigDict(protected_namespaces=())

# Add routes without prefix for backward compatibility
@router.get("/browse/{path:path}", include_in_schema=False)
def browse_folder_legacy_endpoint(path: str = ""):
    """Legacy browse endpoint for backward compatibility"""
    return browse_folder_endpoint(path)

@router.get("/image/{path:path}", include_in_schema=False)
def get_image_legacy_endpoint(path: str, db: Session = Depends(get_db)):
    """Legacy image endpoint for backward compatibility"""
    return get_image_endpoint(path, db)

@router.get("/browse/{path:path}", response_model=FileListResponse)
def browse_folder_endpoint(path: str = ""):
    """Browse files and folders"""
    result = browse_folder(path)
    items = [FolderItem(**item) for item in result["items"]]
    return FileListResponse(current_path=result["current_path"], items=items)

@router.get("/image/{path:path}")
def get_image_endpoint(path: str, db: Session = Depends(get_db)):
    """Return image file - supports both database and file"""
    try:
        if path.startswith("database://"):
            if path.startswith("database://") and path[11:].isdigit():
                image_id = int(path[11:])
                from app.services.database_service import get_image_by_id
                image = get_image_by_id(db, image_id)
                
                if not image:
                    raise HTTPException(status_code=404, detail="Image not found")
                
                if not image.file_data:
                    raise HTTPException(status_code=404, detail="Image file data not found")
                
                from fastapi.responses import Response
                return Response(
                    content=image.file_data,
                    media_type=image.mime_type,
                    headers={"Content-Disposition": f"inline; filename={image.original_filename}"}
                )
            else:
                raise HTTPException(status_code=404, detail="Invalid database path")
        
        if os.path.exists(path):
            return FileResponse(path)
        
        raise HTTPException(status_code=404, detail="Image not found")
        
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=404, detail="Image not found")

# Legacy route for backward compatibility
@legacy_router.post("/upload-ground-truth", response_model=GroundTruthUploadResponse)
async def upload_ground_truth_legacy_endpoint(file: UploadFile = File(...)):
    """Legacy upload ground truth endpoint for backward compatibility"""
    return await upload_ground_truth_endpoint(file)

@router.post("/upload-ground-truth", response_model=GroundTruthUploadResponse)
async def upload_ground_truth_endpoint(file: UploadFile = File(...)):
    """Upload a ground truth text file"""
    try:
        file_content = await file.read()
        result = save_ground_truth_file(file_content, file.filename)

        return GroundTruthUploadResponse(**result)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/split-dataset", response_model=SplitDatasetResponse)
def split_dataset_endpoint(request: SplitDatasetRequest):
    """Split dataset into train/validation/test sets"""
    try:
        result = split_dataset(
            request.root_folder, 
            request.train_ratio, 
            request.val_ratio, 
            request.test_ratio
        )
        
        return SplitDatasetResponse(success=True, stats=result)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/ground-truth", response_model=GroundTruthListResponse)
def list_ground_truth_endpoint():
    """List all ground truth files"""
    try:
        files = list_ground_truth_files()
        return GroundTruthListResponse(files=files)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/ground-truth/{filename}", response_model=GroundTruthContentResponse)
def get_ground_truth_endpoint(filename: str):
    """Get content of a specific ground truth file"""
    try:
        result = get_ground_truth_content(filename)
        return GroundTruthContentResponse(**result)
    except Exception as e:
        if "not found" in str(e).lower():
            raise HTTPException(status_code=404, detail="Ground truth file not found")
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/list/{path:path}", response_model=FileListResponse)
def list_files_endpoint(path: str = ""):
    """List files in a folder"""
    result = list_files_in_folder(path)
    items = [FolderItem(**item) for item in result["items"]]
    return FileListResponse(current_path=result["current_path"], items=items) 