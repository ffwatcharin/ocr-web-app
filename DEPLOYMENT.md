# 🚀 OCR Web App - Deployment Guide

คู่มือการ Upload ไป GitHub และ Deploy บนเครื่องอื่น

---

## 📦 ขั้นตอนที่ 1: Upload ไป GitHub

### 1.1 ตรวจสอบไฟล์ที่จะ Commit

```bash
# ดูสถานะไฟล์ (ไม่รวม venv)
git status --ignored

# ถ้ามี venv ถูก track อยู่ ให้ลบออกจาก git cache
git rm -r --cached ocr-labeling-backend/venv
git rm -r --cached ocr-labeling-frontend/node_modules
```

### 1.2 Commit Changes

```bash
# เพิ่มไฟล์ที่แก้ไข (ไม่รวม venv และ node_modules)
git add ocr-labeling-backend/app/
git add ocr-labeling-backend/main.py
git add ocr-labeling-frontend/src/

# หรือเพิ่มทั้งหมด (gitignore จะกรองให้)
git add .

# Commit พร้อม message
git commit -m "feat: add bounding boxes visualization, fix runtime metrics, implement IOU calculation

- Add bounding boxes display on OCR Run page (canvas)
- Add bounding boxes display on Label OCR page (SVG)
- Fix runtime measurement for OCR processing
- Implement real IOU calculation from ground truth boxes
- Add ground truth parser for format: x1,y1,x2,y2,x3,y3,x4,y4,text
- Fix coordinates normalization for label display

🤖 Generated with Claude Code
Co-Authored-By: Claude <noreply@anthropic.com>"
```

### 1.3 Push ไป GitHub

```bash
# ตรวจสอบ remote URL
git remote -v

# Push ไป GitHub
git push origin master

# หรือถ้ายังไม่มี remote
git remote add origin https://github.com/YOUR_USERNAME/ocr-web-app.git
git push -u origin master
```

---

## 💻 ขั้นตอนที่ 2: Clone และ Setup บนเครื่องใหม่

### 2.1 Clone Repository

```bash
git clone https://github.com/YOUR_USERNAME/ocr-web-app.git
cd ocr-web-app
```

---

## 🔧 ขั้นตอนที่ 3: Setup Backend (Python)

### 3.1 สร้าง Virtual Environment

```bash
cd ocr-labeling-backend

# สร้าง venv
python3 -m venv venv

# Activate venv
# สำหรับ macOS/Linux:
source venv/bin/activate

# สำหรับ Windows:
venv\Scripts\activate
```

### 3.2 ติดตั้ง Dependencies

```bash
# อัพเกรด pip
pip install --upgrade pip

# ติดตั้ง packages
pip install -r requirements.txt
```

**หมายเหตุ**: ถ้าไม่มี `requirements.txt` ให้สร้างโดย:

```bash
pip freeze > requirements.txt
```

**สำหรับเครื่องที่มี GPU (CUDA)**:
```bash
pip install torch torchvision --index-url https://download.pytorch.org/whl/cu118
```

**สำหรับเครื่องที่ไม่มี GPU**:
```bash
pip install torch torchvision
```

### 3.3 ติดตั้ง Tesseract OCR

**macOS**:
```bash
brew install tesseract
brew install tesseract-lang  # สำหรับภาษาไทย
```

**Ubuntu/Debian**:
```bash
sudo apt-get update
sudo apt-get install tesseract-ocr
sudo apt-get install tesseract-ocr-tha  # ภาษาไทย
```

**Windows**:
1. ดาวน์โหลดจาก: https://github.com/UB-Mannheim/tesseract/wiki
2. ติดตั้งและเพิ่ม path ใน Environment Variables

### 3.4 Setup Database

```bash
# สร้าง database (SQLite จะสร้างอัตโนมัติ)
# หรือถ้าใช้ PostgreSQL/MySQL ให้แก้ไขใน app/database.py
```

### 3.5 รัน Backend

```bash
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

ตรวจสอบที่: http://localhost:8000/docs

---

## 🌐 ขั้นตอนที่ 4: Setup Frontend (React)

### 4.1 ติดตั้ง Dependencies

```bash
cd ../ocr-labeling-frontend

# ติดตั้ง Node.js packages
npm install
```

### 4.2 ตั้งค่า Environment (ถ้าจำเป็น)

สร้างไฟล์ `.env`:
```bash
REACT_APP_API_URL=http://localhost:8000
```

### 4.3 รัน Frontend

```bash
npm start
```

เปิดเบราว์เซอร์ที่: http://localhost:3008

---

## 📋 Requirements ที่ต้องติดตั้งบนเครื่องใหม่

### ซอฟต์แวร์พื้นฐาน:
- ✅ **Python 3.8+** (แนะนำ 3.10+)
- ✅ **Node.js 16+** และ npm
- ✅ **Git**
- ✅ **Tesseract OCR** (สำหรับ OCR engine)

### Python Packages สำคัญ:
```txt
fastapi==0.104.1
uvicorn[standard]
python-multipart
pillow
opencv-python
easyocr
pytesseract
torch
torchvision
sqlalchemy
python-Levenshtein
pydantic
```

### Node.js Packages สำคัญ:
```json
{
  "react": "^18.x",
  "react-dom": "^18.x",
  "react-router-dom": "^6.x",
  "axios": "^1.x",
  "tailwindcss": "^3.x"
}
```

---

## 🎯 โครงสร้างโปรเจค

```
ocr-web-app/
├── ocr-labeling-backend/      # FastAPI Backend
│   ├── app/
│   │   ├── api/              # API Routes
│   │   ├── services/         # Business Logic
│   │   ├── schemas/          # Data Models
│   │   └── database.py       # Database Config
│   ├── main.py              # Entry Point
│   ├── requirements.txt     # Python Dependencies
│   └── venv/               # Virtual Environment (ไม่ commit)
│
├── ocr-labeling-frontend/    # React Frontend
│   ├── src/
│   │   ├── components/      # React Components
│   │   ├── pages/          # Page Components
│   │   ├── hooks/          # Custom Hooks
│   │   └── utils/          # Utilities
│   ├── package.json        # Node Dependencies
│   └── node_modules/       # Node Packages (ไม่ commit)
│
├── .gitignore
└── README.md
```

---

## ⚙️ Configuration Files ที่ต้องสร้าง

### 1. `ocr-labeling-backend/requirements.txt`
สร้างโดย:
```bash
cd ocr-labeling-backend
source venv/bin/activate
pip freeze > requirements.txt
```

### 2. `.gitignore` (ตรวจสอบว่ามีแล้ว)
```
# Python
__pycache__/
*.pyc
venv/
*.sqlite3

# Node.js
node_modules/
build/

# System
.DS_Store
.env
```

---

## 🐛 การแก้ปัญหา

### ปัญหา: Backend ไม่ start
```bash
# ตรวจสอบ Python version
python --version

# ตรวจสอบ venv activate หรือยัง
which python

# ติดตั้ง dependencies ใหม่
pip install -r requirements.txt
```

### ปัญหา: Frontend ไม่ start
```bash
# ลบ node_modules และติดตั้งใหม่
rm -rf node_modules package-lock.json
npm install

# Clear cache
npm cache clean --force
```

### ปัญหา: Tesseract ไม่ทำงาน
```bash
# ตรวจสอบว่าติดตั้งแล้ว
tesseract --version

# ตรวจสอบภาษาไทย
tesseract --list-langs
```

---

## 🚀 Production Deployment

### Using Docker (แนะนำ)

สร้างไฟล์ `docker-compose.yml`:
```yaml
version: '3.8'

services:
  backend:
    build: ./ocr-labeling-backend
    ports:
      - "8000:8000"
    volumes:
      - ./data:/app/data
    environment:
      - DATABASE_URL=sqlite:///./data/ocr.db

  frontend:
    build: ./ocr-labeling-frontend
    ports:
      - "3008:3000"
    depends_on:
      - backend
```

รันด้วย:
```bash
docker-compose up -d
```

---

## 📝 สิ่งสำคัญที่ต้องจำ

1. **ไม่ commit**: `venv/`, `node_modules/`, `*.db`, `.env`
2. **ต้องติดตั้ง**: Tesseract OCR บนเครื่องที่ deploy
3. **CRAFT Model**: จะ download อัตโนมัติเมื่อใช้งานครั้งแรก (~40MB)
4. **Database**: SQLite จะสร้างอัตโนมัติ หรือใช้ PostgreSQL สำหรับ production

---

## 📞 Support

หากมีปัญหา ติดต่อได้ที่:
- GitHub Issues: [Your Repository URL]
- Email: [Your Email]

---

**สร้างโดย**: Claude Code
**วันที่**: 2025-12-29
