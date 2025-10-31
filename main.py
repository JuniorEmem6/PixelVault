#!/usr/bin/env python3
"""
Flask HTTP wrapper for AES + LSB Image Steganography.

Now with CORS enabled using Flask-CORS.

Endpoints:
  POST /embed
    - multipart form-data:
        image: file (PNG/JPEG)
        text: string (message to hide)
        password: string
    - Returns: image/png (stego image)

  POST /extract
    - multipart form-data:
        image: file (stego image)
        password: string
    - Returns: JSON {"text": "..."} or {"bytes_b64": "..."} on non-UTF8

Requirements:
    pip install flask pillow cryptography flask-cors
"""

import io
import os
import struct
from math import floor
from pathlib import Path
from base64 import b64encode
from typing import Optional

from flask import Flask, request, send_file, jsonify
from flask_cors import CORS     # ✅ Added Flask-CORS import
from PIL import Image
from cryptography.hazmat.primitives import padding, hashes
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
from cryptography.hazmat.backends import default_backend

# ---------- Crypto helpers --------------------------------------------------

def derive_key(password: bytes, salt: bytes, iterations: int = 200_000, length: int = 32) -> bytes:
    kdf = PBKDF2HMAC(
        algorithm=hashes.SHA256(),
        length=length,
        salt=salt,
        iterations=iterations,
        backend=default_backend()
    )
    return kdf.derive(password)

def aes_encrypt(key: bytes, plaintext: bytes) -> (bytes, bytes):
    iv = os.urandom(16)
    padder = padding.PKCS7(algorithms.AES.block_size).padder()
    padded = padder.update(plaintext) + padder.finalize()
    cipher = Cipher(algorithms.AES(key), modes.CBC(iv), backend=default_backend())
    encryptor = cipher.encryptor()
    ct = encryptor.update(padded) + encryptor.finalize()
    return iv, ct

def aes_decrypt(key: bytes, iv: bytes, ciphertext: bytes) -> bytes:
    cipher = Cipher(algorithms.AES(key), modes.CBC(iv), backend=default_backend())
    decryptor = cipher.decryptor()
    padded = decryptor.update(ciphertext) + decryptor.finalize()
    unpadder = padding.PKCS7(algorithms.AES.block_size).unpadder()
    plain = unpadder.update(padded) + unpadder.finalize()
    return plain

# ---------- Stego helpers ---------------------------------------------------

HEADER_OVERHEAD = 16 + 16 + 4  # salt + iv + 4-byte length

def image_capacity_bytes(img: Image.Image) -> int:
    width, height = img.size
    total_bytes = width * height * 3
    return total_bytes // 8

def _bytes_to_bititer(data: bytes):
    for byte in data:
        for i in reversed(range(8)):
            yield (byte >> i) & 1

def _bititer_to_bytes(bits):
    b = 0
    out = bytearray()
    count = 0
    for bit in bits:
        b = (b << 1) | (bit & 1)
        count += 1
        if count == 8:
            out.append(b)
            b = 0
            count = 0
    return bytes(out)

def embed_payload_into_image(img: Image.Image, payload: bytes) -> Image.Image:
    if img.mode != "RGB":
        img = img.convert("RGB")
    capacity = image_capacity_bytes(img)
    if len(payload) > capacity:
        raise ValueError(f"Payload too large: {len(payload)} bytes > capacity {capacity} bytes")

    pixels = list(img.getdata())
    flat_bytes = bytearray()
    for (r, g, b) in pixels:
        flat_bytes.extend([r, g, b])

    bit_iter = _bytes_to_bititer(payload)
    for i in range(len(flat_bytes)):
        try:
            bit = next(bit_iter)
        except StopIteration:
            break
        flat_bytes[i] = (flat_bytes[i] & 0xFE) | bit

    new_pixels = []
    for i in range(0, len(flat_bytes), 3):
        r = flat_bytes[i]
        g = flat_bytes[i + 1]
        b = flat_bytes[i + 2]
        new_pixels.append((r, g, b))

    new_img = Image.new("RGB", img.size)
    new_img.putdata(new_pixels)
    return new_img

def extract_payload_from_image(img: Image.Image, expected_payload_len: Optional[int] = None) -> bytes:
    if img.mode != "RGB":
        img = img.convert("RGB")
    pixels = list(img.getdata())
    flat_bytes = bytearray()
    for (r, g, b) in pixels:
        flat_bytes.extend([r, g, b])

    def lsbit_gen():
        for i in range(len(flat_bytes)):
            yield flat_bytes[i] & 1

    gen = lsbit_gen()

    if expected_payload_len is not None:
        bits_needed = expected_payload_len * 8
        bits = [next(gen) for _ in range(bits_needed)]
        return _bititer_to_bytes(bits)

    header_bits_needed = HEADER_OVERHEAD * 8
    header_bits = [next(gen) for _ in range(header_bits_needed)]
    header = _bititer_to_bytes(header_bits)

    if len(header) < HEADER_OVERHEAD:
        raise ValueError("Image does not contain full header.")

    salt = header[0:16]
    iv = header[16:32]
    ct_len = struct.unpack(">I", header[32:36])[0]

    ct_bits_needed = ct_len * 8
    ct_bits = [next(gen) for _ in range(ct_bits_needed)]
    ciphertext = _bititer_to_bytes(ct_bits)
    return header + ciphertext

# ---------- High-level API --------------------------------------------------

def embed_text_bytes_to_image_bytes(input_image_bytes: bytes, text: bytes, password: str) -> bytes:
    img = Image.open(io.BytesIO(input_image_bytes))
    capacity = image_capacity_bytes(img)
    salt = os.urandom(16)
    key = derive_key(password.encode("utf-8"), salt)
    iv, ciphertext = aes_encrypt(key, text)
    payload = bytearray()
    payload.extend(salt)
    payload.extend(iv)
    payload.extend(struct.pack(">I", len(ciphertext)))
    payload.extend(ciphertext)
    if len(payload) > capacity:
        raise ValueError(f"Payload {len(payload)} bytes > image capacity {capacity} bytes")
    stego_img = embed_payload_into_image(img, bytes(payload))
    out = io.BytesIO()
    stego_img.save(out, format="PNG")
    out.seek(0)
    return out.read()

def extract_text_bytes_from_image_bytes(stego_image_bytes: bytes, password: str):
    try:
        img = Image.open(io.BytesIO(stego_image_bytes))
    except Exception as e:
        raise ValueError("Failed to open image. Make sure you uploaded a valid image file.") from e

    try:
        payload = extract_payload_from_image(img, expected_payload_len=None)
    except Exception as e:
        raise ValueError("No hidden data found in the image.") from e

    if len(payload) < HEADER_OVERHEAD:
        raise ValueError("Invalid or incomplete hidden payload in image.")

    try:
        salt = payload[0:16]
        iv = payload[16:32]
        ct_len = struct.unpack(">I", payload[32:36])[0]
        ciphertext = payload[36:36 + ct_len]
    except Exception as e:
        raise ValueError("Payload format corrupted or incompatible.") from e

    if len(ciphertext) != ct_len:
        raise ValueError("Ciphertext length mismatch. Image may be corrupted or not encoded properly.")

    try:
        key = derive_key(password.encode("utf-8"), salt)
        plaintext = aes_decrypt(key, iv, ciphertext)
        return plaintext
    except Exception as e:
        raise ValueError("Decryption failed. Possibly incorrect password or corrupted ciphertext.") from e


# ---------- Flask app -------------------------------------------------------

app = Flask(__name__)
CORS(app, resources={r"/*": {"origins": "*"}})  # ✅ Enable CORS globally

# Optional: restrict origins for production
# CORS(app, resources={r"/*": {"origins": ["https://your-frontend.com"]}})

app.config['MAX_CONTENT_LENGTH'] = 12 * 1024 * 1024  # 12MB upload limit

@app.route("/embed", methods=["POST"])
def http_embed():
    print(request.form.get('text'))
    if 'image' not in request.files:
        return jsonify({"error": "Missing 'image' file part"}), 400
    image_file = request.files['image']
    text = request.form.get('text')
    password = request.form.get('password')
    if not text or not password:
        return jsonify({"error": "Missing 'text' or 'password'"}), 400
    try:
        stego_bytes = embed_text_bytes_to_image_bytes(image_file.read(), text.encode(), password)
        return send_file(io.BytesIO(stego_bytes),
                         mimetype="image/png",
                         as_attachment=True,
                         download_name="stego.png")
    except Exception as e:
        return jsonify({"error": str(e)}), 400


@app.route("/extract", methods=["POST"])
def http_extract():
    if 'image' not in request.files:
        return jsonify({"error": "Missing 'image' file part"}), 400
    password = request.form.get('password')

    if not password:
        return jsonify({"error": "Missing 'password'"}), 400

    try:
        image_bytes = request.files['image'].read()
        plaintext_bytes = extract_text_bytes_from_image_bytes(image_bytes, password)

        try:
            return jsonify({"text": plaintext_bytes.decode("utf-8")})
        except UnicodeDecodeError:
            return jsonify({"bytes_b64": b64encode(plaintext_bytes).decode("ascii")})

    except ValueError as ve:
        # User-friendly error
        return jsonify({"error": str(ve)}), 400
    except Exception as e:
        # Unexpected technical error
        return jsonify({"error": f"Unexpected error: {str(e)}"}), 500


@app.route("/", methods=["GET"])
def index():
    return jsonify({"status": "OK", "endpoints": ["/embed", "/extract"]})

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=False)
