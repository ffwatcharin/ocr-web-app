from sqlalchemy import Column, Integer, String, DateTime, Float, Text, Boolean, LargeBinary
from sqlalchemy.ext.declarative import declarative_base
from datetime import datetime

Base = declarative_base()

class Image(Base):
    __tablename__ = "images"
    
    id = Column(Integer, primary_key=True, index=True)
    filename = Column(String, unique=True, index=True)
    original_filename = Column(String)
    file_path = Column(String)
    file_data = Column(LargeBinary)
    file_size = Column(Integer)
    width = Column(Integer)
    height = Column(Integer)
    mime_type = Column(String)
    upload_date = Column(DateTime, default=datetime.utcnow)
    created_at = Column(DateTime, default=datetime.utcnow)

class OCRResult(Base):
    __tablename__ = "ocr_results"
    
    id = Column(Integer, primary_key=True, index=True)
    image_id = Column(Integer)
    model_name = Column(String)
    extracted_text = Column(Text)
    confidence = Column(Float)
    bounding_boxes = Column(Text)
    processing_time_ms = Column(Integer)
    created_at = Column(DateTime, default=datetime.utcnow)

class GroundTruth(Base):
    __tablename__ = "ground_truth"
    
    id = Column(Integer, primary_key=True, index=True)
    image_id = Column(Integer)
    filename = Column(String)
    content = Column(Text)
    file_path = Column(String)
    created_at = Column(DateTime, default=datetime.utcnow)

class Label(Base):
    __tablename__ = "labels"
    
    id = Column(Integer, primary_key=True, index=True)
    image_id = Column(Integer)
    coordinates = Column(Text)
    text = Column(String)
    created_at = Column(DateTime, default=datetime.utcnow)

class Metrics(Base):
    __tablename__ = "metrics"
    
    id = Column(Integer, primary_key=True, index=True)
    image_id = Column(Integer)
    model_name = Column(String)
    cer = Column(Float)
    wer = Column(Float)
    iou = Column(Float)
    created_at = Column(DateTime, default=datetime.utcnow) 