import os
import shutil
import random
from typing import List, Tuple

def browse_folder(path: str = ""):
    """Browse folder structure"""
    try:
        if path == "":
            path = "."
        
        abs_path = os.path.abspath(path)
        items = []
        
        for item in os.listdir(abs_path):
            item_path = os.path.join(abs_path, item)
            is_dir = os.path.isdir(item_path)
            
            has_label = None
            if not is_dir and item.lower().endswith(('.png', '.jpg', '.jpeg')):
                label_path = os.path.splitext(item_path)[0] + '.txt'
                has_label = os.path.exists(label_path)
            
            items.append({
                "name": item,
                "path": item_path,
                "is_directory": is_dir,
                "has_label": has_label
            })
            
        return {"current_path": abs_path, "items": items}
    except Exception as e:
        raise Exception(f"Error browsing folder: {str(e)}")

def save_labels_to_file(image_path: str, labels: List[dict]):
    """Save label data to file"""
    try:
        if not os.path.exists(image_path):
            raise Exception("Image not found")
        
        label_path = os.path.splitext(image_path)[0] + '.txt'
        
        with open(label_path, 'w', encoding='utf-8') as f:
            for label in labels:
                coords = ','.join(map(str, label['coordinates']))
                f.write(f"{coords},{label['text']}\n")
        
        return label_path
    except Exception as e:
        raise Exception(f"Error saving labels: {str(e)}")

def load_labels_from_file(image_path: str):
    """Load labels for an image"""
    try:
        label_path = os.path.splitext(image_path)[0] + '.txt'
        
        if not os.path.exists(label_path):
            return []
        
        labels = []
        with open(label_path, 'r', encoding='utf-8') as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                
                parts = line.rsplit(',', 1)
                if len(parts) != 2:
                    continue
                
                coords_str, text = parts
                try:
                    coords = list(map(int, coords_str.split(',')))
                    if len(coords) != 8:
                        continue
                    
                    labels.append({
                        "coordinates": coords,
                        "text": text
                    })
                except ValueError:
                    continue
        
        return labels
    except Exception as e:
        raise Exception(f"Error loading labels: {str(e)}")

def split_dataset(root_folder: str, train_ratio: float, val_ratio: float, test_ratio: float):
    """Split dataset into train/validation/test sets"""
    try:
        if not os.path.isdir(root_folder):
            raise Exception("Invalid root folder")
        
        total_ratio = train_ratio + val_ratio + test_ratio
        if not (0.99 <= total_ratio <= 1.01):
            raise Exception("Ratios must sum to 1.0")
        
        train_dir = os.path.join(root_folder, "train")
        val_dir = os.path.join(root_folder, "val")
        test_dir = os.path.join(root_folder, "test")
        
        for directory in [train_dir, val_dir, test_dir]:
            os.makedirs(directory, exist_ok=True)
        
        image_files = []
        for file in os.listdir(root_folder):
            if file.lower().endswith(('.png', '.jpg', '.jpeg')):
                image_path = os.path.join(root_folder, file)
                label_path = os.path.splitext(image_path)[0] + '.txt'
                if os.path.exists(label_path):
                    image_files.append((image_path, label_path))
        
        random.shuffle(image_files)
        
        num_files = len(image_files)
        train_end = int(num_files * train_ratio)
        val_end = train_end + int(num_files * val_ratio)
        
        train_files = image_files[:train_end]
        val_files = image_files[train_end:val_end]
        test_files = image_files[val_end:]
        
        def move_files(files, target_dir):
            moved = 0
            for img_path, label_path in files:
                img_filename = os.path.basename(img_path)
                label_filename = os.path.basename(label_path)
                
                shutil.copy2(img_path, os.path.join(target_dir, img_filename))
                shutil.copy2(label_path, os.path.join(target_dir, label_filename))
                moved += 1
            return moved
        
        train_moved = move_files(train_files, train_dir)
        val_moved = move_files(val_files, val_dir)
        test_moved = move_files(test_files, test_dir)
        
        return {
            "total": num_files,
            "train": train_moved,
            "validation": val_moved,
            "test": test_moved
        }
    except Exception as e:
        raise Exception(f"Error splitting dataset: {str(e)}")

def save_ground_truth_file(file_content: bytes, filename: str):
    """Save ground truth file"""
    try:
        upload_dir = "ground_truth"
        os.makedirs(upload_dir, exist_ok=True)
        
        if not filename.lower().endswith('.txt'):
            raise Exception("Only .txt files are allowed for ground truth")
        
        file_path = os.path.join(upload_dir, filename)
        
        with open(file_path, "wb") as buffer:
            buffer.write(file_content)
        
        with open(file_path, "r", encoding="utf-8") as f:
            content = f.read()
        
        return {
            "file_path": file_path,
            "file_name": filename,
            "content": content
        }
    except Exception as e:
        raise Exception(f"Error saving ground truth: {str(e)}")

def list_ground_truth_files():
    """List all ground truth files"""
    try:
        gt_dir = "ground_truth"
        if not os.path.exists(gt_dir):
            os.makedirs(gt_dir, exist_ok=True)
            return []
        
        files = []
        for file in os.listdir(gt_dir):
            if file.lower().endswith('.txt'):
                file_path = os.path.join(gt_dir, file)
                try:
                    with open(file_path, 'r', encoding='utf-8') as f:
                        content = f.read()
                except:
                    content = "Error reading file"
                
                files.append({
                    "name": file,
                    "path": file_path,
                    "content": content
                })
        
        return files
    except Exception as e:
        raise Exception(f"Error listing ground truth files: {str(e)}")

def get_ground_truth_content(filename: str):
    """Get content of a specific ground truth file"""
    try:
        gt_path = f"ground_truth/{filename}"
        if not os.path.exists(gt_path):
            raise Exception("Ground truth file not found")
        
        with open(gt_path, 'r', encoding='utf-8') as f:
            content = f.read()
        
        return {
            "name": filename,
            "path": gt_path,
            "content": content
        }
    except Exception as e:
        raise Exception(f"Error reading ground truth: {str(e)}")

def save_edited_ocr_text(image_path: str, edited_text: str):
    """Save edited OCR text for an image"""
    try:
        edited_dir = "edited_ocr"
        os.makedirs(edited_dir, exist_ok=True)
        
        filename = os.path.basename(image_path)
        base_filename = os.path.splitext(filename)[0]
        edit_path = os.path.join(edited_dir, f"{base_filename}_edited.txt")
        
        with open(edit_path, 'w', encoding='utf-8') as f:
            f.write(edited_text)
        
        return edit_path
    except Exception as e:
        raise Exception(f"Error saving edited OCR text: {str(e)}")

def list_files_in_folder(path: str = ""):
    """List files in a folder (like browse_folder)"""
    return browse_folder(path) 