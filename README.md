# 🧠 PixelVault

### Secure Steganography API – Hide and Retrieve Encrypted Messages Inside Images

---

### 🚀 Overview

**PixelVault** is a lightweight Flask-based API for **AES-encrypted steganography** using **Least Significant Bit (LSB)** embedding.  
It allows you to safely hide and retrieve messages from image files using a password.

---

### 🧩 Features

- AES-256 encryption with PBKDF2 key derivation  
- LSB-based steganography for image hiding  
- Secure text embedding and extraction  
- CORS-enabled for React/Vue/Next.js clients  
- JSON and image responses  

---

### ⚙️ Setup

#### Backend (Flask)

```bash
cd server
pip install -r requirements.txt
python app.py
