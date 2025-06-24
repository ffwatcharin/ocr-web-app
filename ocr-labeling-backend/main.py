from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
import atexit
import shutil
import os
import warnings
from contextlib import asynccontextmanager

from app.database import create_tables
from app.api import image_routes, ocr_routes, file_routes

# Filter out PyTorch MPS pin_memory warning (cosmetic only, doesn't affect functionality)
warnings.filterwarnings('ignore', message='.*pin_memory.*MPS.*')

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    print("Starting OCR application...")
    
    create_tables()
    
    print("Application startup complete")
    
    yield
    
    # Shutdown
    print("Shutting down OCR application")

# Initialize FastAPI app
app = FastAPI(title="OCR Labeling API", version="1.0.0", lifespan=lifespan)

# Create database tables
create_tables()

# CORS setup
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include routers
app.include_router(image_routes.router)
app.include_router(image_routes.legacy_router)
app.include_router(ocr_routes.router)
app.include_router(file_routes.router)

# Root endpoint
@app.get("/")
def read_root():
    return {"message": "OCR Labeling API is running"}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8001) 