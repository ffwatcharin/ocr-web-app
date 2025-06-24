from sqlalchemy import create_engine, Column, Integer, String, DateTime, Text, Boolean, Float, LargeBinary
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker
from datetime import datetime
import os

# Database URL - Use SQLite as default
DATABASE_URL = "sqlite:///./ocr_labeling.db"

# Create engine
engine = create_engine(
    DATABASE_URL, 
    connect_args={"check_same_thread": False}  # For SQLite only
)

# Create SessionLocal
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

# Base class for models
Base = declarative_base()

# Dependency for FastAPI
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

def create_tables():
    """Create all tables"""
    Base.metadata.create_all(bind=engine)

# Models
class Image(Base):
    __tablename__ = "images"
    
    id = Column(Integer, primary_key=True, index=True)
    filename = Column(String, nullable=False)
    original_filename = Column(String, nullable=False)
    file_path = Column(String)  # Optional because file might not exist
    file_data = Column(LargeBinary)  # Store file in database
    file_size = Column(Integer)  # bytes
    width = Column(Integer)
    height = Column(Integer)
    mime_type = Column(String)
    upload_date = Column(DateTime, default=datetime.utcnow)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class OCRResult(Base):
    __tablename__ = "ocr_results"
    
    id = Column(Integer, primary_key=True, index=True)
    image_id = Column(Integer, nullable=False)  # Foreign key to images
    model_name = Column(String, nullable=False)  # easyocr, tesseract
    extracted_text = Column(Text)
    confidence = Column(Float)
    bounding_boxes = Column(Text)  # JSON string
    processing_time_ms = Column(Integer)
    created_at = Column(DateTime, default=datetime.utcnow)

class GroundTruth(Base):
    __tablename__ = "ground_truths"
    
    id = Column(Integer, primary_key=True, index=True)
    image_id = Column(Integer, nullable=False)  # Foreign key to images
    filename = Column(String, nullable=False)
    content = Column(Text, nullable=False)
    file_path = Column(String)
    upload_date = Column(DateTime, default=datetime.utcnow)
    created_at = Column(DateTime, default=datetime.utcnow)

class Label(Base):
    __tablename__ = "labels"
    
    id = Column(Integer, primary_key=True, index=True)
    image_id = Column(Integer, nullable=False)  # Foreign key to images
    coordinates = Column(Text, nullable=False)  # JSON string [x1,y1,x2,y2,x3,y3,x4,y4]
    text = Column(Text, nullable=False)
    label_type = Column(String, default='rect')  # rect, polygon, etc.
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class Metrics(Base):
    __tablename__ = "metrics"
    
    id = Column(Integer, primary_key=True, index=True)
    image_id = Column(Integer, nullable=False)
    model_name = Column(String, nullable=False)
    ground_truth = Column(Text)
    predicted_text = Column(Text)
    character_accuracy = Column(Float)
    word_accuracy = Column(Float)
    edit_distance = Column(Integer)
    processing_time_ms = Column(Integer)
    created_at = Column(DateTime, default=datetime.utcnow)

# NEW: MLModel class for custom model management
class MLModel(Base):
    __tablename__ = "ml_models"
    
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=False)  # Model name
    model_type = Column(String, nullable=False)  # detection, recognition, combined
    framework = Column(String, nullable=False)  # pytorch, tensorflow, onnx
    file_data = Column(LargeBinary, nullable=False)  # Model file binary data
    config_data = Column(Text)  # Configuration or metadata (JSON)
    file_size = Column(Integer)
    version = Column(String, default="1.0")
    description = Column(Text)
    is_active = Column(Boolean, default=False)  # Currently active model
    created_by = Column(String)  # User who uploaded the model
    upload_date = Column(DateTime, default=datetime.utcnow)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)