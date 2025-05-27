from sqlalchemy import create_engine, Column, Integer, String, DateTime, Text, Boolean, Float, LargeBinary
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker
from datetime import datetime
import os

# Database URL - ใช้ SQLite เป็นค่าเริ่มต้น
DATABASE_URL = "sqlite:///./ocr_labeling.db"

# สร้าง engine
engine = create_engine(
    DATABASE_URL, 
    connect_args={"check_same_thread": False}  # สำหรับ SQLite เท่านั้น
)

# สร้าง SessionLocal
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

# Base class สำหรับ models
Base = declarative_base()

# Dependency สำหรับ FastAPI
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

# Models
class Image(Base):
    __tablename__ = "images"
    
    id = Column(Integer, primary_key=True, index=True)
    filename = Column(String, nullable=False)
    original_filename = Column(String, nullable=False)
    file_path = Column(String)  # ทำให้เป็น optional เพราะอาจไม่มีไฟล์
    file_data = Column(LargeBinary)  # ✅ เพิ่มฟิลด์เก็บไฟล์ใน database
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
    image_id = Column(Integer, nullable=False)  # Foreign key to images
    ground_truth_id = Column(Integer)  # Foreign key to ground_truths
    model_name = Column(String, nullable=False)
    cer = Column(Float)  # Character Error Rate
    wer = Column(Float)  # Word Error Rate
    iou = Column(Float)  # Intersection over Union
    processing_time_ms = Column(Integer)
    calculated_at = Column(DateTime, default=datetime.utcnow)

# ฟังก์ชันสำหรับสร้างตาราง
def create_tables():
    Base.metadata.create_all(bind=engine)