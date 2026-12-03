import io
import os
from pathlib import Path
from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from google import genai
import numpy as np
from PIL import Image
import tensorflow as tf

load_dotenv()

app = FastAPI(title="Traffic Ecosystem API", version="1.0.0")

# Izinkan akses dari aplikasi Web dan Mobile
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Cari file model di folder backend/ atau ml-training/
BASE_DIR = Path(__file__).resolve().parent
LOCAL_MODEL = BASE_DIR / "traffic_mobilenetv2.keras"
TRAINING_MODEL = BASE_DIR.parent / "ml-training" / "traffic_mobilenetv2.keras"
MODEL_PATH = LOCAL_MODEL if LOCAL_MODEL.exists() else TRAINING_MODEL

if not MODEL_PATH.exists():
    raise RuntimeError(f"File model tidak ditemukan di {LOCAL_MODEL} atau {TRAINING_MODEL}")

model = tf.keras.models.load_model(MODEL_PATH)

# Sesuai urutan class_names hasil training di Colab
CLASS_NAMES = ["accident", "dense_traffic", "sparse_traffic"]
STATUS_COLOR_MAP = {
    "accident": "kuning",
    "dense_traffic": "merah",
    "sparse_traffic": "hijau",
}

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")
genai_client = genai.Client(api_key=GEMINI_API_KEY) if GEMINI_API_KEY else None


def preprocess_image(image_bytes: bytes) -> np.ndarray:
    img = Image.open(io.BytesIO(image_bytes)).convert("RGB")
    img = img.resize((224, 224))
    arr = np.asarray(img, dtype=np.float32)
    # Catatan: Jika di Colab model MobileNetV2 kamu TIDAK punya layer Rescaling di dalamnya,
    # ubah baris di bawah menjadi: arr = tf.keras.applications.mobilenet_v2.preprocess_input(arr)
    # atau arr = arr / 255.0 (sesuaikan dengan kode preprocessing saat training di Colab).
    return np.expand_dims(arr, axis=0)


def generate_traffic_advice(predicted_class: str, location_name: str, confidence: float) -> str:
    fallback_advice = {
        "accident": f"Terdeteksi potensi insiden di {location_name}. Kurangi kecepatan, jaga jarak aman, dan cari jalur alternatif jika memungkinkan.",
        "dense_traffic": f"Lalu lintas di {location_name} terpantau padat. Pertimbangkan menunda perjalanan atau gunakan rute alternatif.",
        "sparse_traffic": f"Kondisi jalan di {location_name} terpantau lancar. Tetap patuhi batas kecepatan dan rambu lalu lintas.",
    }

    if not genai_client:
        return fallback_advice[predicted_class]

    label_id = {
        "accident": "Kecelakaan / Insiden Lalu Lintas",
        "dense_traffic": "Macet / Lalu Lintas Padat",
        "sparse_traffic": "Lancar / Lalu Lintas Lengang",
    }[predicted_class]

    prompt = (
        f"Kamu adalah asisten informasi lalu lintas di Indonesia. "
        f"Lokasi: {location_name}. "
        f"Hasil deteksi kamera jalan: {label_id} (tingkat keyakinan {confidence * 100:.1f}%). "
        f"Berikan saran praktis untuk pengendara dalam bahasa Indonesia yang singkat, jelas, maksimal 2 kalimat."
    )

    try:
        response = genai_client.models.generate_content(
            model=GEMINI_MODEL,
            contents=prompt,
        )
        return response.text.strip() if response.text else fallback_advice[predicted_class]
    except Exception:
        return fallback_advice[predicted_class]


@app.get("/")
def health_check():
    return {
        "status": "ok",
        "model_loaded": MODEL_PATH.name,
        "classes": CLASS_NAMES,
    }


@app.post("/predict")
async def predict_traffic(
    location_name: str = Form(...),
    file: UploadFile = File(...),
):
    if not file.content_type or not file.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="File harus berupa gambar (JPEG/PNG).")

    image_bytes = await file.read()
    input_tensor = preprocess_image(image_bytes)

    preds = model.predict(input_tensor, verbose=0)[0]
    idx = int(np.argmax(preds))
    predicted_class = CLASS_NAMES[idx]
    confidence = float(preds[idx])
    status_color = STATUS_COLOR_MAP[predicted_class]

    ai_advice = generate_traffic_advice(predicted_class, location_name, confidence)

    return {
        "location_name": location_name,
        "predicted_class": predicted_class,
        "status_color": status_color,
        "confidence": round(confidence, 4),
        "ai_advice": ai_advice,
        "probabilities": {
            CLASS_NAMES[i]: round(float(preds[i]), 4) for i in range(len(CLASS_NAMES))
        },
    }
