import re
import Levenshtein
from typing import List

def parse_ground_truth_with_boxes(ground_truth_text):
    """
    Parse ground truth text that contains both boxes and text.
    Format: x1,y1,x2,y2,x3,y3,x4,y4,text
    Returns: (clean_text, boxes_list)
    """
    if not ground_truth_text or not ground_truth_text.strip():
        return "", []

    lines = ground_truth_text.strip().split('\n')
    clean_text_lines = []
    boxes = []

    for line in lines:
        line = line.strip()
        if not line:
            continue

        # Check if line contains coordinates (at least 8 numbers followed by comma)
        parts = line.split(',')
        if len(parts) >= 9:  # 8 coordinates + text
            try:
                # Extract 8 coordinate values
                coords = [int(parts[i]) for i in range(8)]
                # Rest is the text
                text = ','.join(parts[8:]).strip()

                boxes.append(coords)
                clean_text_lines.append(text)
            except (ValueError, IndexError):
                # If parsing fails, treat as plain text
                clean_text_lines.append(line)
        else:
            # Plain text line
            clean_text_lines.append(line)

    clean_text = '\n'.join(clean_text_lines)
    return clean_text, boxes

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

def clean_text_for_metrics(text):
    """Clean text for metrics calculation"""
    if not text:
        return ""
    return normalize_text_for_comparison(text)

def clean_text_for_ground_truth(text):
    """Clean ground truth text for metrics calculation"""
    if not text:
        return ""
    # First clean coordinates if present
    cleaned = clean_ground_truth(text)
    # Then normalize
    return normalize_text_for_comparison(cleaned)

def levenshtein_distance(s1, s2):
    """Calculate Levenshtein distance between two strings"""
    return Levenshtein.distance(s1, s2)

def levenshtein_distance_words(words1, words2):
    """Calculate Levenshtein distance between two word sequences using dynamic programming"""
    len1, len2 = len(words1), len(words2)

    # Create DP table
    dp = [[0] * (len2 + 1) for _ in range(len1 + 1)]

    # Initialize base cases
    for i in range(len1 + 1):
        dp[i][0] = i
    for j in range(len2 + 1):
        dp[0][j] = j

    # Fill DP table
    for i in range(1, len1 + 1):
        for j in range(1, len2 + 1):
            if words1[i-1] == words2[j-1]:
                dp[i][j] = dp[i-1][j-1]
            else:
                dp[i][j] = min(
                    dp[i-1][j] + 1,    # deletion
                    dp[i][j-1] + 1,    # insertion
                    dp[i-1][j-1] + 1   # substitution
                )

    return dp[len1][len2]

def calculate_cer(predicted_text: str, ground_truth: str) -> float:
    """
    Calculate Character Error Rate (CER)
    CER = (S + D + I) / N where:
    S = substitutions, D = deletions, I = insertions, N = total characters in ground truth
    CER is capped at 1.0 (100%) to represent maximum error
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

    # Cap CER at 1.0 (100% error rate)
    cer = min(cer, 1.0)

    return round(cer, 4)

def calculate_wer(predicted_text: str, ground_truth: str) -> float:
    """
    Calculate Word Error Rate (WER)
    WER = (S + D + I) / N where:
    S = substitutions, D = deletions, I = insertions, N = total words in ground truth
    WER is capped at 1.0 (100%) to represent maximum error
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

    # Cap WER at 1.0 (100% error rate)
    wer = min(wer, 1.0)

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

def calculate_average_iou(predicted_boxes, ground_truth_boxes):
    """
    Calculate average IoU between predicted and ground truth boxes.
    Uses greedy matching: each predicted box is matched with the best GT box.
    """
    if not predicted_boxes or not ground_truth_boxes:
        return "N/A"

    total_iou = 0
    matched_count = 0

    # For each predicted box, find the best matching ground truth box
    for pred_box in predicted_boxes:
        if not pred_box or len(pred_box) < 8:
            continue

        best_iou = 0
        for gt_box in ground_truth_boxes:
            if not gt_box or len(gt_box) < 8:
                continue

            iou = calculate_iou(pred_box, gt_box)
            if iou > best_iou:
                best_iou = iou

        total_iou += best_iou
        matched_count += 1

    if matched_count == 0:
        return "N/A"

    avg_iou = total_iou / matched_count
    return round(avg_iou, 4) 