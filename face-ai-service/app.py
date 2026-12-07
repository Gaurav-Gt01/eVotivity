import os
import base64
import tempfile
import threading
from flask import Flask, request, jsonify
from flask_cors import CORS
import numpy as np
import cv2

app = Flask(__name__)
CORS(app)

UPLOAD_FOLDER = os.path.join(os.path.dirname(__file__), 'uploads')
os.makedirs(UPLOAD_FOLDER, exist_ok=True)

# Initialize OpenCV Haar Cascade Face & Eye Detectors
face_cascade = cv2.CascadeClassifier(cv2.data.haarcascades + 'haarcascade_frontalface_default.xml')
eye_cascade = cv2.CascadeClassifier(cv2.data.haarcascades + 'haarcascade_eye.xml')
clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))

def base64_to_cv2(b64_str):
    if ',' in b64_str:
        b64_str = b64_str.split(',')[1]
    img_bytes = base64.b64decode(b64_str)
    np_arr = np.frombuffer(img_bytes, np.uint8)
    img = cv2.imdecode(np_arr, cv2.IMREAD_COLOR)
    return img, img_bytes

def align_face_by_eyes(gray_face):
    h, w = gray_face.shape
    upper_face = gray_face[:int(h * 0.55), :]
    eyes = eye_cascade.detectMultiScale(
        upper_face,
        scaleFactor=1.1,
        minNeighbors=5,
        minSize=(max(12, w // 10), max(12, h // 10))
    )
    if len(eyes) < 2:
        return gray_face

    # Pick the two largest eye detections and ensure left/right separation
    eyes = sorted(eyes, key=lambda e: e[2] * e[3], reverse=True)[:2]
    centers = sorted([(ex + ew / 2.0, ey + eh / 2.0) for (ex, ey, ew, eh) in eyes], key=lambda c: c[0])
    (lx, ly), (rx, ry) = centers[0], centers[1]
    dx = rx - lx
    dy = ry - ly
    if dx < w * 0.25:
        return gray_face

    angle = float(np.degrees(np.arctan2(dy, dx)))
    if abs(angle) > 25.0:
        return gray_face

    center = (w / 2.0, h / 2.0)
    rot_mat = cv2.getRotationMatrix2D(center, angle, 1.0)
    return cv2.warpAffine(gray_face, rot_mat, (w, h), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)

def detect_face(cv_img):
    if cv_img is None:
        return None, False, 0.0
    
    gray = cv2.cvtColor(cv_img, cv2.COLOR_BGR2GRAY)
    
    # Brightness & variance checks (reject pitch black paper or solid object)
    mean_brightness = np.mean(gray)
    std_variance = np.std(gray)
    
    if mean_brightness < 18.0 or std_variance < 12.0:
        return None, False, 0.0

    faces = face_cascade.detectMultiScale(
        gray,
        scaleFactor=1.1,
        minNeighbors=4,
        minSize=(40, 40)
    )

    if len(faces) == 0:
        return None, False, 0.0

    # Crop the largest detected face
    (x, y, w, h) = max(faces, key=lambda f: f[2] * f[3])
    face_crop = align_face_by_eyes(gray[y:y+h, x:x+w])

    # Trim outer margins (background/hair) to focus on inner facial features
    mx, my = int(w * 0.10), int(h * 0.08)
    inner_face = face_crop[my:h-my, mx:w-mx] if (w - 2 * mx > 20 and h - 2 * my > 20) else face_crop
    face_crop_resized = cv2.resize(inner_face, (128, 128))
    face_normalized = clahe.apply(face_crop_resized)
    
    return face_normalized, True, float(mean_brightness)

def zncc_best_shift(a, b, max_shift=4):
    pad = max_shift
    a_c = a[pad:-pad, pad:-pad].astype(np.float32)
    a_c = a_c - a_c.mean()
    a_norm = np.linalg.norm(a_c) + 1e-7
    h, w = a_c.shape
    best = -1.0
    for dy in range(-max_shift, max_shift + 1, 2):
        for dx in range(-max_shift, max_shift + 1, 2):
            b_c = b[pad+dy:pad+dy+h, pad+dx:pad+dx+w].astype(np.float32)
            b_c = b_c - b_c.mean()
            b_norm = np.linalg.norm(b_c) + 1e-7
            score = float(np.sum(a_c * b_c) / (a_norm * b_norm))
            if score > best:
                best = score
    return max(0.0, best)

def spatial_lbp_similarity(img1, img2, grid=8, bins=32):
    def lbp_hists(gray):
        g = gray.astype(np.int16)
        center = g[1:-1, 1:-1]
        lbp = np.zeros_like(center, dtype=np.uint8)
        offsets = [(-1,-1,0), (-1,0,1), (-1,1,2), (0,1,3), (1,1,4), (1,0,5), (1,-1,6), (0,-1,7)]
        for dy, dx, bit in offsets:
            neighbor = g[1+dy:g.shape[0]-1+dy, 1+dx:g.shape[1]-1+dx]
            lbp |= ((neighbor >= center).astype(np.uint8) << bit)
        h, w = lbp.shape
        ch, cw = h // grid, w // grid
        hists = []
        for r in range(grid):
            for c in range(grid):
                cell = lbp[r*ch:(r+1)*ch, c*cw:(c+1)*cw]
                hist, _ = np.histogram(cell, bins=bins, range=(0, 256))
                hist = hist.astype(np.float32)
                s = hist.sum()
                if s > 0:
                    hist /= s
                hists.append(hist)
        return np.concatenate(hists)

    h1 = lbp_hists(img1)
    h2 = lbp_hists(img2)
    chi2 = 0.5 * float(np.sum(((h1 - h2) ** 2) / (h1 + h2 + 1e-7))) / (grid * grid)
    return max(0.0, 1.0 - chi2)

_deepface_module = None
_deepface_ready = False
_deepface_model = os.environ.get("DEEPFACE_MODEL", "Facenet")
_warmup_done = threading.Event()

def _warmup_deepface():
    global _deepface_module, _deepface_ready
    try:
        from deepface import DeepFace
        DeepFace.build_model(_deepface_model)
        _deepface_module = DeepFace
        _deepface_ready = True
        print(f"✅ DeepFace ({_deepface_model}) preloaded and ready.")
    except Exception as err:
        print(f"⚠️ DeepFace preload unavailable, using OpenCV engine: {err}")
    finally:
        _warmup_done.set()

@app.route('/health', methods=['GET'])
def health_check():
    return jsonify({
        "status": "UP",
        "service": "EvoTivity Python DeepFace AI Service",
        "version": "2.0.0"
    }), 200

@app.route('/verify-face', methods=['POST'])
def verify_face():
    try:
        data = request.get_json(force=True)
        registered_b64 = data.get('registeredImage', '')
        live_b64 = data.get('liveImage', '')

        if not registered_b64 or not live_b64:
            return jsonify({
                "verified": False,
                "confidence": 0.0,
                "message": "Both registeredImage and liveImage parameters are required."
            }), 400

        # Convert Base64 to OpenCV images
        reg_cv, _ = base64_to_cv2(registered_b64)
        live_cv, _ = base64_to_cv2(live_b64)

        if reg_cv is None or live_cv is None:
            return jsonify({
                "verified": False,
                "confidence": 0.0,
                "message": "Invalid or corrupt base64 image data."
            }), 400

        # Step 1: Detect Human Face & Check Brightness/Texture Variance in BOTH images
        live_face, live_face_detected, _ = detect_face(live_cv)
        reg_face, reg_face_detected, _ = detect_face(reg_cv)

        if not live_face_detected:
            return jsonify({
                "verified": False,
                "confidence": 0.0,
                "message": "No valid human face detected in live camera feed (obscured, black paper, or dark lighting)."
            }), 200

        if not reg_face_detected or reg_face is None:
            return jsonify({
                "verified": False,
                "confidence": 0.0,
                "message": "No valid human face detected in registered voter image."
            }), 200

        # Use preloaded DeepFace model if ready (don't block HTTP request on cold TF import/download)
        if not _deepface_ready:
            _warmup_done.wait(timeout=1.5)

        if _deepface_ready and _deepface_module is not None:
            reg_path = None
            live_path = None
            try:
                with tempfile.NamedTemporaryFile(dir=UPLOAD_FOLDER, suffix='.jpg', delete=False) as rf:
                    reg_path = rf.name
                with tempfile.NamedTemporaryFile(dir=UPLOAD_FOLDER, suffix='.jpg', delete=False) as lf:
                    live_path = lf.name

                cv2.imwrite(reg_path, reg_cv)
                cv2.imwrite(live_path, live_cv)

                result = _deepface_module.verify(
                    img1_path=reg_path,
                    img2_path=live_path,
                    model_name=_deepface_model,
                    enforce_detection=True
                )

                is_verified = bool(result.get('verified', False))
                distance = float(result.get('distance', 0.50))
                threshold = float(result.get('threshold', 0.40))
                confidence = round(max(0.0, (1.0 - distance / threshold) * 100.0), 2) if threshold > 0 else 0.0

                return jsonify({
                    "verified": is_verified,
                    "confidence": confidence,
                    "distance": distance,
                    "threshold": threshold,
                    "message": "DeepFace AI facial verification successful" if is_verified else "Face mismatch detected against database record."
                }), 200
            except ValueError as ve:
                if "detected" in str(ve).lower():
                    return jsonify({
                        "verified": False,
                        "confidence": 0.0,
                        "message": "Face could not be clearly detected for neural verification."
                    }), 200
            except Exception:
                pass
            finally:
                for p in (reg_path, live_path):
                    if p and os.path.exists(p):
                        os.remove(p)

        # Discriminative OpenCV fallback: Zero-Mean NCC + Gradient Structure + Spatial LBP
        gx_r = cv2.Sobel(reg_face, cv2.CV_32F, 1, 0, ksize=3)
        gy_r = cv2.Sobel(reg_face, cv2.CV_32F, 0, 1, ksize=3)
        grad_reg = cv2.magnitude(gx_r, gy_r)

        gx_l = cv2.Sobel(live_face, cv2.CV_32F, 1, 0, ksize=3)
        gy_l = cv2.Sobel(live_face, cv2.CV_32F, 0, 1, ksize=3)
        grad_live = cv2.magnitude(gx_l, gy_l)

        zncc = zncc_best_shift(reg_face, live_face)
        grad_zncc = zncc_best_shift(grad_reg, grad_live)
        lbp_sim = spatial_lbp_similarity(reg_face, live_face)

        combined_score = (0.35 * zncc) + (0.40 * grad_zncc) + (0.25 * lbp_sim)
        confidence = round(float(combined_score * 100.0), 2)
        is_verified = (combined_score >= 0.62) and (grad_zncc >= 0.48) and (zncc >= 0.50)

        return jsonify({
            "verified": is_verified,
            "confidence": confidence,
            "distance": round(float(1.0 - combined_score), 4),
            "threshold": 0.38,
            "message": "Facial identity verified via OpenCV Feature Engine" if is_verified else "Facial features mismatch registered voter record."
        }), 200

    except Exception as e:
        return jsonify({
            "verified": False,
            "confidence": 0.0,
            "message": f"Server processing error: {str(e)}"
        }), 500

if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5002))
    print(f"🚀 Starting Python DeepFace AI Service on http://0.0.0.0:{port}")
    threading.Thread(target=_warmup_deepface, daemon=True).start()
    app.run(host='0.0.0.0', port=port, debug=False, use_reloader=False)
