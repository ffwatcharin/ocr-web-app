# 📤 คู่มือการอัปโหลดโปรเจค OCR Web App ขึ้น GitHub

คู่มือฉบับละเอียด สำหรับผู้เริ่มต้น

---

## 🎯 สิ่งที่ต้องเตรียม

1. ✅ บัญชี GitHub (สมัครที่ https://github.com)
2. ✅ Git ติดตั้งบนเครื่อง (ตรวจสอบด้วย `git --version`)
3. ✅ โปรเจคอยู่ที่ `/Users/admin/coding/vscode/ocr-web-app`

---

## 📝 ขั้นตอนที่ 1: สร้าง Repository บน GitHub

### 1.1 เข้าสู่ GitHub
1. เปิดเบราว์เซอร์ไปที่ https://github.com
2. Login เข้าบัญชีของคุณ

### 1.2 สร้าง Repository ใหม่
1. คลิกปุ่ม **"+"** มุมบนขวา → เลือก **"New repository"**
2. กรอกข้อมูล:
   - **Repository name**: `ocr-web-app` (หรือชื่อที่ต้องการ)
   - **Description**: `OCR Web Application with Thai language support`
   - **Visibility**: เลือก **Public** หรือ **Private**
   - **❌ ไม่ต้องเลือก**:
     - Initialize with README ❌
     - Add .gitignore ❌
     - Choose a license ❌
3. คลิก **"Create repository"**

### 1.3 คัดลอก URL ของ Repository
หลังสร้างเสร็จจะเห็นหน้าคำแนะนำ ให้คัดลอก URL เช่น:
```
https://github.com/YOUR_USERNAME/ocr-web-app.git
```

---

## 🧹 ขั้นตอนที่ 2: ทำความสะอาดโปรเจค (ลบไฟล์ที่ไม่จำเป็น)

### 2.1 เปิด Terminal
```bash
cd /Users/admin/coding/vscode/ocr-web-app
```

### 2.2 ลบไฟล์ venv ออกจาก Git Tracking

**⚠️ สำคัญ**: Git อาจ track ไฟล์ `venv/` อยู่แล้ว ต้องลบออก

```bash
# ลบ venv ออกจาก git cache (ไม่ลบไฟล์จริง)
git rm -r --cached ocr-labeling-backend/venv

# ลบ node_modules ออกจาก git cache (ถ้ามี)
git rm -r --cached ocr-labeling-frontend/node_modules 2>/dev/null || true
```

**คำอธิบาย**:
- `git rm -r --cached` = ลบออกจาก git แต่ไม่ลบไฟล์จริง
- `2>/dev/null || true` = ถ้าไม่มีไฟล์ก็ไม่ error

### 2.3 ตรวจสอบไฟล์ที่จะ Commit

```bash
git status
```

**ผลลัพธ์ที่ควรเห็น**:
```
Changes not staged for commit:
  modified:   ocr-labeling-backend/app/api/ocr_routes.py
  modified:   ocr-labeling-backend/app/services/metrics_service.py
  modified:   ocr-labeling-frontend/src/pages/OCRRun.jsx
  modified:   ocr-labeling-frontend/src/hooks/useImageProcessing.js
  ...
```

**ไม่ควรเห็น**: `venv/`, `node_modules/`, `__pycache__/`

---

## 📦 ขั้นตอนที่ 3: Commit Changes

### 3.1 เพิ่มไฟล์ที่ต้องการ Commit

**วิธีที่ 1: เพิ่มทีละส่วน (แนะนำ)**
```bash
# เพิ่ม Backend files
git add ocr-labeling-backend/app/
git add ocr-labeling-backend/main.py
git add ocr-labeling-backend/requirements.txt

# เพิ่ม Frontend files
git add ocr-labeling-frontend/src/
git add ocr-labeling-frontend/public/
git add ocr-labeling-frontend/package.json
git add ocr-labeling-frontend/package-lock.json

# เพิ่มเอกสาร
git add README.md
git add DEPLOYMENT.md
git add GITHUB_UPLOAD_GUIDE.md
git add .gitignore
```

**วิธีที่ 2: เพิ่มทั้งหมด (ถ้า .gitignore ถูกต้อง)**
```bash
git add .
```

### 3.2 ตรวจสอบไฟล์ที่จะ Commit

```bash
git status
```

**ควรเห็น**:
```
Changes to be committed:
  (use "git restore --staged <file>..." to unstage)
        modified:   ocr-labeling-backend/app/api/ocr_routes.py
        modified:   ocr-labeling-backend/app/services/metrics_service.py
        ...
```

### 3.3 Commit พร้อม Message

```bash
git commit -m "feat: complete OCR web application with advanced features

Main Features:
- Bounding boxes visualization on OCR results
- Real-time runtime metrics measurement
- IOU calculation with ground truth support
- Ground truth parser (format: x1,y1,x2,y2,x3,y3,x4,y4,text)
- Coordinates normalization for accurate display
- Support for EasyOCR and Tesseract engines
- Thai language OCR support
- Image labeling interface with CRAFT detection
- Database caching for improved performance

Technical Stack:
- Backend: FastAPI + Python 3.13
- Frontend: React 18 + Tailwind CSS
- OCR Engines: EasyOCR, Tesseract
- Database: SQLite with SQLAlchemy
- ML: PyTorch with MPS support (Apple Silicon)

🤖 Generated with Claude Code
Co-Authored-By: Claude <noreply@anthropic.com>"
```

**ผลลัพธ์**:
```
[master xxxxx] feat: complete OCR web application...
 XX files changed, XXXX insertions(+), XXXX deletions(-)
```

---

## 🔗 ขั้นตอนที่ 4: เชื่อมต่อกับ GitHub Repository

### 4.1 ตรวจสอบ Remote ปัจจุบัน

```bash
git remote -v
```

**กรณีที่ 1: มี remote อยู่แล้ว**
```
origin  https://github.com/OLD_USERNAME/ocr-web-app.git (fetch)
origin  https://github.com/OLD_USERNAME/ocr-web-app.git (push)
```

ให้ลบและเพิ่มใหม่:
```bash
# ลบ remote เก่า
git remote remove origin

# เพิ่ม remote ใหม่
git remote add origin https://github.com/YOUR_USERNAME/ocr-web-app.git
```

**กรณีที่ 2: ยังไม่มี remote**
```bash
# เพิ่ม remote ใหม่
git remote add origin https://github.com/YOUR_USERNAME/ocr-web-app.git
```

**⚠️ สำคัญ**: แทน `YOUR_USERNAME` ด้วยชื่อ GitHub ของคุณ

### 4.2 ตรวจสอบ Branch

```bash
git branch
```

ควรเห็น:
```
* master
```

ถ้าเป็น `main` ให้เปลี่ยนเป็น `master` (หรือใช้ `main` ก็ได้):
```bash
git branch -M master
```

---

## 🚀 ขั้นตอนที่ 5: Push ขึ้น GitHub

### 5.1 Push ครั้งแรก

```bash
git push -u origin master
```

**คำอธิบาย**:
- `-u` = ตั้งค่า upstream (ครั้งต่อไปใช้ `git push` อย่างเดียว)
- `origin` = ชื่อ remote
- `master` = ชื่อ branch

### 5.2 ใส่ Username และ Password

**กรณีใช้ HTTPS**:
```
Username for 'https://github.com': YOUR_USERNAME
Password for 'https://YOUR_USERNAME@github.com': YOUR_TOKEN
```

**⚠️ สำคัญ**:
- ไม่ใช่รหัสผ่านธรรมดา!
- ต้องใช้ **Personal Access Token** (PAT)

### 5.3 สร้าง Personal Access Token (ถ้ายังไม่มี)

1. ไปที่ GitHub → คลิกรูปโปรไฟล์ → **Settings**
2. เลื่อนลงล่าง → **Developer settings** → **Personal access tokens** → **Tokens (classic)**
3. คลิก **"Generate new token"** → **"Generate new token (classic)"**
4. กรอกข้อมูล:
   - **Note**: `OCR Web App`
   - **Expiration**: เลือกตามต้องการ (แนะนำ 90 days)
   - **Select scopes**: ✅ เลือก **`repo`** (ทั้งหมด)
5. คลิก **"Generate token"**
6. **คัดลอกและเก็บไว้ให้ดี** (จะเห็นครั้งเดียว!)

ตัวอย่าง Token:
```
ghp_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
```

### 5.4 Push (ลองอีกครั้งพร้อม Token)

```bash
git push -u origin master
```

ใส่:
- **Username**: ชื่อ GitHub ของคุณ
- **Password**: Personal Access Token ที่คัดลอกมา

**ผลลัพธ์สำเร็จ**:
```
Enumerating objects: XXX, done.
Counting objects: 100% (XXX/XXX), done.
Delta compression using up to X threads
Compressing objects: 100% (XXX/XXX), done.
Writing objects: 100% (XXX/XXX), XX.XX MiB | XX.XX MiB/s, done.
Total XXX (delta XXX), reused XXX (delta XXX)
To https://github.com/YOUR_USERNAME/ocr-web-app.git
 * [new branch]      master -> master
Branch 'master' set up to track remote branch 'master' from 'origin'.
```

---

## ✅ ขั้นตอนที่ 6: ตรวจสอบบน GitHub

### 6.1 เปิดเบราว์เซอร์
ไปที่: `https://github.com/YOUR_USERNAME/ocr-web-app`

### 6.2 ตรวจสอบไฟล์
ควรเห็น:
- ✅ `ocr-labeling-backend/`
- ✅ `ocr-labeling-frontend/`
- ✅ `README.md`
- ✅ `DEPLOYMENT.md`
- ✅ `.gitignore`
- ❌ `venv/` (ไม่มี)
- ❌ `node_modules/` (ไม่มี)

### 6.3 ตรวจสอบ Commit
คลิกที่ commit message ดูว่าไฟล์ที่ commit ถูกต้องหรือไม่

---

## 🔄 การ Update ครั้งต่อไป (เมื่อแก้โค้ด)

### เมื่อมีการแก้ไขโค้ด

```bash
# 1. เช็คไฟล์ที่เปลี่ยน
git status

# 2. เพิ่มไฟล์
git add .

# 3. Commit
git commit -m "fix: แก้ไข bug XXX"

# 4. Push
git push
```

**ง่ายขึ้น!** ไม่ต้องใส่ `-u origin master` อีก

---

## 🆘 แก้ปัญหาที่พบบ่อย

### ❌ ปัญหา: "fatal: remote origin already exists"

**วิธีแก้**:
```bash
git remote remove origin
git remote add origin https://github.com/YOUR_USERNAME/ocr-web-app.git
```

### ❌ ปัญหา: "Authentication failed"

**วิธีแก้**:
1. ตรวจสอบว่าใช้ **Token** ไม่ใช่รหัสผ่าน
2. สร้าง Token ใหม่ (ตามขั้นตอน 5.3)
3. ลองใหม่

### ❌ ปัญหา: "venv/ ยังอยู่ใน commit"

**วิธีแก้**:
```bash
# ลบออกจาก git
git rm -r --cached ocr-labeling-backend/venv

# Commit
git commit -m "chore: remove venv from git tracking"

# Push
git push
```

### ❌ ปัญหา: "Commit ผิด ต้องการแก้"

**วิธีแก้** (ถ้ายัง**ไม่ได้ push**):
```bash
# แก้ commit message ล่าสุด
git commit --amend -m "ข้อความใหม่"
```

**ถ้า push ไปแล้ว**:
```bash
# แก้แล้ว force push (ระวัง!)
git commit --amend -m "ข้อความใหม่"
git push --force
```

---

## 🎓 Git Commands สำคัญที่ควรรู้

```bash
# ดูสถานะ
git status

# ดู log
git log --oneline

# ดูการเปลี่ยนแปลง
git diff

# ยกเลิกการ add
git restore --staged <file>

# ดู remote
git remote -v

# Pull (ดึงจาก GitHub)
git pull

# Clone (ดาวน์โหลดโปรเจค)
git clone https://github.com/USERNAME/REPO.git
```

---

## 📚 เอกสารเพิ่มเติม

- **Git Documentation**: https://git-scm.com/doc
- **GitHub Guides**: https://guides.github.com
- **Personal Access Tokens**: https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/creating-a-personal-access-token

---

## 📋 Checklist ก่อน Push

- [ ] ตรวจสอบ `.gitignore` มี `venv/` และ `node_modules/`
- [ ] ลบ `venv/` ออกจาก git tracking
- [ ] สร้าง `requirements.txt` สำหรับ backend
- [ ] มีไฟล์ `README.md` อธิบายโปรเจค
- [ ] ไม่มีไฟล์ sensitive (passwords, API keys, `.env`)
- [ ] Commit message ชัดเจน
- [ ] ทดสอบโค้ดก่อน push

---

## 🎉 เสร็จสิ้น!

ตอนนี้โปรเจคของคุณอยู่บน GitHub แล้ว! 🎊

**URL**: https://github.com/YOUR_USERNAME/ocr-web-app

**ขั้นตอนต่อไป**:
1. เพิ่ม README.md ที่สวยงาม
2. เพิ่ม Screenshots
3. เขียน Documentation
4. แชร์กับเพื่อนๆ!

---

**สร้างโดย**: Claude Code
**วันที่**: 2025-12-29
