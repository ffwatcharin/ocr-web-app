#!/usr/bin/env python3
"""
OCR Labeling Backend Server
Main entry point for the FastAPI application
"""

import uvicorn
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

# Create FastAPI app
app = FastAPI(
    title="OCR Labeling Backend",
    description="Backend API for OCR text detection and labeling",
    version="1.0.0"
)

# Add CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # In production, specify your frontend domain
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Import database
from app.database import create_tables

# Import routers
from app.api.craft_routes import router as craft_router
from app.api.file_routes import router as file_router, legacy_router as file_legacy_router
from app.api.image_routes import router as image_router, legacy_router as image_legacy_router
from app.api.ocr_routes import router as ocr_router, legacy_router as ocr_legacy_router
from app.api.thai_routes import router as thai_router
from app.api.model_comparison_routes import router as model_comparison_router

# Create database tables on startup
create_tables()

# Include routers
app.include_router(craft_router, prefix="/craft", tags=["craft"])
app.include_router(file_router, prefix="/files", tags=["files"])
app.include_router(image_router, prefix="/images", tags=["images"])
app.include_router(ocr_router, prefix="/ocr", tags=["ocr"])
app.include_router(thai_router, prefix="/thai", tags=["thai"])
app.include_router(model_comparison_router, prefix="/model-comparison", tags=["model-comparison"])

# Include legacy routers for backward compatibility
app.include_router(file_legacy_router, tags=["legacy"])
app.include_router(image_legacy_router, tags=["legacy"])
app.include_router(ocr_legacy_router, tags=["legacy"])


@app.get("/")
async def root():
    """Root endpoint"""
    return {"message": "OCR Labeling Backend API", "status": "running"}

@app.get("/health")
async def health_check():
    """Health check endpoint"""
    return {"status": "healthy"}

if __name__ == "__main__":
    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=8001,
        reload=True,
        log_level="info"
    )