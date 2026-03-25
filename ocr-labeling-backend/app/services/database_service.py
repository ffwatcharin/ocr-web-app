import json
from sqlalchemy.orm import Session
from app.models.database_models import Image, OCRResult, GroundTruth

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

def get_image_by_id(db: Session, image_id: int):
    """Get image by ID"""
    return db.query(Image).filter(Image.id == image_id).first()

def get_all_images(db: Session):
    """Get all images from database"""
    return db.query(Image).order_by(Image.upload_date.desc()).all()

def delete_image_from_db(db: Session, image_id: int):
    """Delete image from database"""
    image = db.query(Image).filter(Image.id == image_id).first()
    if image:
        db.delete(image)
        db.commit()
        return True
    return False

def get_ocr_result_by_image_and_model(db: Session, image_id: int, model_name: str):
    """Get existing OCR result by image ID and model name"""
    return db.query(OCRResult).filter(
        OCRResult.image_id == image_id,
        OCRResult.model_name == model_name
    ).first()

def get_ocr_results_by_image(db: Session, image_id: int):
    """Get all OCR results for a specific image"""
    return db.query(OCRResult).filter(OCRResult.image_id == image_id).all()

def get_image_id_by_path(db: Session, image_path: str):
    """Get image ID from image path (handles both file paths and database paths)"""
    if image_path.startswith("database://"):
        try:
            return int(image_path[11:])
        except (ValueError, IndexError):
            return None
    else:
        # For file paths, find by file_path or original_filename
        try:
            image = db.query(Image).filter(
                Image.file_path == image_path
            ).first()
            if image:
                return image.id
            
            # Try by filename
            filename = image_path.split('/')[-1]
            image = db.query(Image).filter(
                Image.original_filename == filename
            ).first()
            return image.id if image else None
        except Exception:
            return None

def save_ocr_result_to_db_enhanced(db: Session, image_id: int, model_name: str, detections: list, processing_time_ms: int = 0):
    """Save OCR results to database with enhanced data structure"""
    # Extract text and confidence from detections
    extracted_text = "\n".join([detection.get('text', '') for detection in detections])
    avg_confidence = sum([detection.get('confidence', 0) for detection in detections]) / len(detections) if detections else 0
    
    # Convert detections to bounding boxes format
    bounding_boxes = []
    for detection in detections:
        if 'coordinates' in detection:
            # Convert coordinates to flat list format
            flat_coords = []
            for point in detection['coordinates']:
                if isinstance(point, (list, tuple)):
                    flat_coords.extend([int(coord) for coord in point])
                else:
                    flat_coords.append(int(point))
            bounding_boxes.append(flat_coords)
    
    return save_ocr_result_to_db(
        db=db,
        image_id=image_id,
        model_name=model_name,
        extracted_text=extracted_text,
        confidence=avg_confidence,
        bounding_boxes=bounding_boxes,
        processing_time_ms=processing_time_ms
    ) 