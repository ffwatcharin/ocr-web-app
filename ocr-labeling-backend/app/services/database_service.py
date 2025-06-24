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