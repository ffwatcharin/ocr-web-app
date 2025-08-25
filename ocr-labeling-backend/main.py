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

# Import routers
from app.api.craft_routes import router as craft_router
from app.api.file_routes import router as file_router
from app.api.image_routes import router as image_router, legacy_router as image_legacy_router
from app.api.ocr_routes import router as ocr_router
from app.api.thai_routes import router as thai_router

# Debug: Print router information
print("🔍 Registering routers...")
print(f"📁 Image router has {len(image_router.routes)} routes")
print(f"🏷️  Legacy router has {len(image_legacy_router.routes)} routes")

# Print specific routes for debugging
print("\n📋 Image router paths:")
for i, route in enumerate(image_router.routes):
    if hasattr(route, 'path') and hasattr(route, 'methods'):
        print(f"  {i+1}. {list(route.methods)} {route.path}")

# Include routers with debug
app.include_router(craft_router, prefix="/craft", tags=["craft"])
app.include_router(file_router, prefix="/files", tags=["files"])
app.include_router(image_router, prefix="/images", tags=["images"])
app.include_router(ocr_router, prefix="/ocr", tags=["ocr"])
app.include_router(thai_router, prefix="/thai", tags=["thai"])

# Include legacy router for backward compatibility
app.include_router(image_legacy_router, tags=["legacy"])

print("✅ All routers registered successfully!")

# Debug endpoint to list all routes
@app.get("/debug/routes")
def list_all_routes():
    """List all available routes for debugging"""
    routes = []
    for route in app.routes:
        if hasattr(route, 'methods') and hasattr(route, 'path'):
            routes.append({
                "path": route.path,
                "methods": list(route.methods),
                "name": route.name if hasattr(route, 'name') else None
            })
    return {"total_routes": len(routes), "routes": routes}

@app.get("/")
async def root():
    """Root endpoint"""
    return {"message": "OCR Labeling Backend API", "status": "running"}

@app.get("/health")
async def health_check():
    """Health check endpoint"""
    return {"status": "healthy"}

if __name__ == "__main__":
    print("🚀 Starting OCR Labeling Backend...")
    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=8001,
        reload=True,
        log_level="info"
    )