import re
import Levenshtein
from typing import List

def clean_ground_truth(ground_truth_text):
    """Clean and extract text from ground truth that might contain coordinates"""
    if not ground_truth_text:
        return ""
    
    cleaned = ground_truth_text.strip()
    
    if re.match(r'^[\d,\s]+,', cleaned):
        parts = cleaned.split(',')
        text_parts = []
        
        for part in parts:
            part = part.strip()
            if not part.isdigit() and part:
                text_parts.append(part)
        
        if text_parts:
            return ' '.join(text_parts)
    
    return cleaned

def normalize_text_for_comparison(text):
    """Normalize text for fair comparison"""
    if not text:
        return ""
    
    normalized = re.sub(r'\s+', ' ', text.strip())
    return normalized

def calculate_cer(predicted_text: str, ground_truth: str) -> float:
    """
    Calculate Character Error Rate (CER)
    CER = (S + D + I) / N where:
    S = substitutions, D = deletions, I = insertions, N = total characters in ground truth
    """
    if not ground_truth:
        return 0.0
    
    # Clean and normalize texts
    pred_clean = clean_text_for_metrics(predicted_text)
    gt_clean = clean_text_for_ground_truth(ground_truth)
    
    if not gt_clean:
        return 0.0
    
    # Calculate Levenshtein distance
    distance = levenshtein_distance(pred_clean, gt_clean)
    
    # CER = distance / length of ground truth
    cer = distance / len(gt_clean)
    
    return round(cer, 4)

def calculate_wer(predicted_text: str, ground_truth: str) -> float:
    """
    Calculate Word Error Rate (WER)
    WER = (S + D + I) / N where:
    S = substitutions, D = deletions, I = insertions, N = total words in ground truth
    """
    if not ground_truth:
        return 0.0
    
    # Clean and normalize texts
    pred_clean = clean_text_for_metrics(predicted_text)
    gt_clean = clean_text_for_ground_truth(ground_truth)
    
    if not gt_clean:
        return 0.0
    
    # Split into words
    pred_words = pred_clean.split()
    gt_words = gt_clean.split()
    
    if not gt_words:
        return 0.0
    
    # Calculate Levenshtein distance between word sequences
    distance = levenshtein_distance_words(pred_words, gt_words)
    
    # WER = distance / number of words in ground truth
    wer = distance / len(gt_words)
    
    return round(wer, 4)

def calculate_iou(box1, box2):
    """Calculate IoU between two bounding boxes in format [x1,y1,x2,y2,x3,y3,x4,y4]"""
    x1_min = min(box1[0], box1[2], box1[4], box1[6])
    y1_min = min(box1[1], box1[3], box1[5], box1[7])
    x1_max = max(box1[0], box1[2], box1[4], box1[6])
    y1_max = max(box1[1], box1[3], box1[5], box1[7])
    
    x2_min = min(box2[0], box2[2], box2[4], box2[6])
    y2_min = min(box2[1], box2[3], box2[5], box2[7])
    x2_max = max(box2[0], box2[2], box2[4], box2[6])
    y2_max = max(box2[1], box2[3], box2[5], box2[7])
    
    area1 = (x1_max - x1_min) * (y1_max - y1_min)
    area2 = (x2_max - x2_min) * (y2_max - y2_min)
    
    x_overlap = max(0, min(x1_max, x2_max) - max(x1_min, x2_min))
    y_overlap = max(0, min(y1_max, y2_max) - max(y1_min, y2_min))
    overlap_area = x_overlap * y_overlap
    
    union_area = area1 + area2 - overlap_area
    iou = overlap_area / union_area if union_area > 0 else 0
    
    return round(iou, 4) 