from pydantic import BaseModel, ConfigDict
from typing import List, Optional

class FolderItem(BaseModel):
    name: str
    path: str
    is_directory: bool
    has_label: Optional[bool] = None
    
    model_config = ConfigDict(protected_namespaces=())

class LabelData(BaseModel):
    coordinates: List[int]
    text: str
    
    model_config = ConfigDict(protected_namespaces=())

class ImageLabelRequest(BaseModel):
    image_path: str
    labels: List[LabelData]
    
    model_config = ConfigDict(protected_namespaces=())

class SplitDatasetRequest(BaseModel):
    root_folder: str
    train_ratio: float
    val_ratio: float
    test_ratio: float
    
    model_config = ConfigDict(protected_namespaces=())

class SuccessResponse(BaseModel):
    success: bool
    message: str
    
    model_config = ConfigDict(protected_namespaces=()) 