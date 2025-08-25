# app/api/thai_routes.py
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from pythainlp.tokenize import word_tokenize

router = APIRouter(prefix="/thai", tags=["thai"])

class TokenizeRequest(BaseModel):
    text: str

@router.post("/tokenize")
def tokenize_text(req: TokenizeRequest):
    try:
        tokens = word_tokenize(req.text, engine="newmm")
        return {"tokens": tokens, "count": len(tokens)}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
