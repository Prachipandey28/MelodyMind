<div align="center">

# 🎵 Dhun

### *Don't just listen. Feel the music.*

A Hindi & Bollywood music discovery web app powered by a **pure-Python TF-IDF + Cosine Similarity recommender**, **Pillow + NumPy photo visual analysis**, **Hindi/Hinglish voice search**, and **shareable Musical Love Letters**.

<br/>

[![Live Demo](https://img.shields.io/badge/Live_Demo-prachi28.pythonanywhere.com-e37b92?style=for-the-badge&logo=pythonanywhere&logoColor=white)](https://prachi28.pythonanywhere.com)
[![Python](https://img.shields.io/badge/Python-3.13-3776AB?style=for-the-badge&logo=python&logoColor=white)](https://www.python.org/)
[![Flask](https://img.shields.io/badge/Flask-3.x-000000?style=for-the-badge&logo=flask&logoColor=white)](https://flask.palletsprojects.com/)
[![Songs](https://img.shields.io/badge/Bollywood_Library-150_Songs-f2b65a?style=for-the-badge)](#song-library-breakdown)

<br/>

[**Explore Live App →**](https://prachi28.pythonanywhere.com) · [**Features**](#-features) · [**How It Works**](#-architecture) · [**API**](#-api-endpoints) · [**Run Locally**](#-run-locally)

</div>

---

## ✨ What is Dhun?

**Dhun** is built for listeners who actually *feel* Hindi music — whether you're celebrating a hackathon win with friends, missing home, driving through rain, or dedicating a sealed playlist to someone special.

Instead of generic mood tags or static lists, Dhun understands:
- **Natural Hindi, Hinglish & English prompts** *(typed or spoken)*
- **Photos + the real story behind them** *(friends, papa, maa, siblings, wins, solo calm, love, party)*
- **Your listening taste** *(item-to-item cosine similarity & user-profile centroid ranking)*

---

## 🚀 Features

| Experience | What it does |
| :--- | :--- |
| **🎧 Discover & 3D Cover-Flow** | Interactive fanned cover-flow carousel with keyboard/arrow navigation, dynamic backlight glow, live waveform dock, and smart non-lofi artwork matching. |
| **🎤 AI Companion + Voice Mic** | Speak or type naturally in **Hindi, Hinglish, or English** (Web Speech API `hi-IN` + live preview countdown) — e.g. *"Aaj baarish ho rahi hai"*, *"Mujhe 90s ke romantic songs sunao"*, or *"आज मेरा मूड खराब है"*. |
| **📸 Photo to Playlist** | Upload any photo, pick a **Moment / Relation** chip, add a caption (*"Hackathon win with friends"* / *"Ye mere papa hain"*), and click **Match Songs to This Photo**. Shows extracted 5-color visual DNA, atmosphere meters, playable **#1 Best Match** side-by-side, a clean matched song list below, and an uncropped **HD Polaroid Story Card PNG** download. |
| **💌 Musical Love Letters** | Compose a heartfelt dedication with an optional memory photo, auto-draft helper, live wax-seal preview, and **6 paired Hindi songs** — generates a persistent unique link (`/letter/<id>`) with an envelope-opening animation, WhatsApp share, and a **Delete** button that disables the link and removes the uploaded photo. |
| **🎛️ 7-Step Vinyl Vibe Quiz** | Split 2-column Interactive Vinyl Mood Studio with color-coded option tiles, a reactive spinning vinyl console, and a live **Vibe Ticket** leading to tailored songs. |
| **🕰️ Bollywood Time Machine** | Travel across decades from the **1960s to 2020s** with a vintage vinyl crate layout and era-specific UI color skins. |
| **🎶 Mehfil (150-Song Library)** | Browse the entire Hindi catalogue with mood hero banners, era tabs, instant search, single-click **Artist Spotlight Drawer**, Grid/List view toggle, and **+ Add Song** (live re-indexes TF-IDF immediately). |
| **📊 Dhun Wrapped** | Poster-style listening summary with a Listening Persona, Top Artists podium, Mood DNA spectrum bars, and a 7-day Listening Pulse chart. |
| **💿 Mixtape Playlists** | Colour-picked custom mixtapes, 6 auto-curated Smart Mixtapes, and Liked Songs with Play All & quick controls. |
| **🔊 Global Floating Player** | Official **30-second previews** & album artwork via the public iTunes Search API, auto-advancing queue, race-safe playback, and direct links to **YouTube** & **Spotify**. |

---

## 🧠 AI & Visual Intelligence

### 1. Pure-Python Recommendation Engine ([`recommender.py`](recommender.py))
Zero heavy ML frameworks required — built with Python's standard library:
- **TF-IDF Vectorizer + Cosine Similarity** over mood, era, decade, artist, movie, tag, and description fields.
- **Devanagari & Hinglish Pre-Normalization** mapping spoken/typed phrases (`आज बारिश हो रही है`, `हैकाथॉन जीत लिया`, `ये मेरे पापा हैं`, etc.) directly to semantic intents.
- **Item-to-Item Similarity (`POST /api/similar`)** to surface the closest Hindi tracks for any song.
- **User-Profile Centroid Personalization (`POST /api/for-you`)** computed from liked songs to recommend unseen tracks.

### 2. Photo Visual DNA Analyzer ([`photo_analyzer.py`](photo_analyzer.py))
Powered by **Pillow + NumPy**:
- Deterministic **k-means 5-color palette** extraction.
- Lighting/brightness, saturation/vibrancy, contrast, warmth/temperature, gradient edge energy, and spatial sky detection.
- **Context-first ranking** — detects explicit captions & selected relations (`victory`, `friendship`, `papa`, `maa`, `sibling`, `family`, `romantic`, `party`, `sukoon`, `heartbreak`, `josh`) so a hackathon win with friends never gets misclassified as a romantic song.

---

## 🏗️ Architecture

```mermaid
flowchart LR
    U["Browser UI\n(HTML / CSS / JS)"] -->|"REST JSON & Multipart"| F["Flask Server\n(app.py)"]
    U -->|"Artwork & 30s Previews"| IT["iTunes Search API"]
    U -->|"Hindi / Hinglish Speech"| WS["Web Speech API"]

    F --> R["TF-IDF + Cosine Engine\n(recommender.py)"]
    F --> P["Visual DNA Analyzer\n(photo_analyzer.py)"]
    F --> S[("data/songs.json\n150 Hindi Songs")]
    F --> L[("data/letters.json &\nstatics/uploads/letters/")]
```

---

## 🎼 Song Library Breakdown

**150 curated Hindi & Bollywood songs** across **9 vibes**:

| Vibe | Tracks | Highlights |
| :--- | :---: | :--- |
| **Romantic & Love** | 44 | Tum Hi Ho, Apna Bana Le, Kesariya, Lag Ja Gale |
| **Heartbreak & Soulful** | 18 | Channa Mereya, Agar Tum Saath Ho, Tujhe Bhula Diya |
| **Party & Dance** | 17 | Badtameez Dil, Kala Chashma, London Thumakda, Kajra Re |
| **Sukoon & Calm** | 15 | Kun Faya Kun, Iktara, Kabira (Encore), Saibo |
| **Happy & Feel-Good** | 14 | Ilahi, Love You Zindagi, Gallan Goodiyaan |
| **Josh & Motivation** | 12 | Zinda, Kar Har Maidaan Fateh, Dangal |
| **Victory & Pride** | 10 | Chak De! India, Lakshya, Brothers Anthem, Sultan |
| **Friends & Dosti** | 10 | Tera Yaar Hoon Main, Atrangi Yaari, Dil Chahta Hai |
| **Family & Apne** | 10 | Papa Meri Jaan, Tujhe Sab Hai Pata (Maa), Dilbaro, Luka Chuppi |

---

## 🔌 API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/` | Renders the main Dhun single-page studio |
| `POST` | `/api/recommend` | Mood quiz & filter-based song recommendations |
| `POST` | `/api/companion` | Natural-language Hindi/Hinglish/English AI search |
| `POST` | `/api/photo-playlist` | Photo Visual DNA analysis + matched Hindi soundtrack |
| `POST` | `/api/similar` | Item-to-item cosine similarity recommendations |
| `POST` | `/api/for-you` | Personalized user-profile centroid feed |
| `GET` | `/api/timeline` | Decade-grouped Bollywood Time Machine data |
| `POST` | `/api/letter-draft` | Generates a heartfelt draft message for a letter |
| `GET` | `/api/letters` | Lists sealed Musical Love Letters |
| `POST` | `/api/letters` | Creates a shareable letter (JSON or multipart with photo) |
| `POST` | `/api/letters/<letter_id>/photo` | Attaches or replaces a letter's memory photo |
| `DELETE` | `/api/letters/<letter_id>` | Deletes a letter, disables its link (`404`), and removes its photo |
| `GET` | `/letter/<letter_id>` | Opens the sealed Musical Love Letter viewer page |
| `GET` | `/api/songs` | Fetches the song library filtered by vibe/era |
| `POST` | `/api/songs` | Adds a new song and live-rebuilds the TF-IDF index |

---

## 📂 Project Structure

```text
MelodyMind/
├── app.py                  # Flask server, API routes & automatic static cache-busting
├── recommender.py          # Pure-Python TF-IDF + Cosine Similarity & Hinglish NLP
├── photo_analyzer.py       # Pillow + NumPy visual DNA & context analyzer
├── requirements.txt        # Lightweight deploy dependencies (Flask, Pillow, numpy)
├── data/
│   └── songs.json          # 150 curated Hindi Bollywood tracks
├── templates/
│   ├── index.html          # Main Dhun web application
│   └── letter.html         # Sealed Musical Love Letter viewer
└── statics/
    ├── style.css           # Glassmorphism editorial theme & era color skins
    └── script.js           # Cover-flow, voice AI, photo deck, player & canvas export
```

---

## 🎧 Getting Started with Dhun

1. Open the [Live Application](https://prachi28.pythonanywhere.com).
2. Discover songs based on your mood, favorite artist, or era.
3. Use voice search in Hindi, Hinglish, or English.
4. Upload a photo to discover a matching Bollywood playlist.
5. Create personalized mixtapes and musical love letters.
6. Explore your listening insights with Dhun Wrapped.

> Every mood has a melody. Find yours with Dhun. 🎵

---


## 💻 Run Locally

```bash
git clone https://github.com/Prachipandey28/MelodyMind.git
cd MelodyMind
python3 -m venv .venv
source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python3 app.py
```

Open **`http://127.0.0.1:5001/`** in your browser.

---

## ☁️ Deployment

Hosted live on **PythonAnywhere** with persistent storage for Musical Love Letters and automatic static asset cache-busting (`?v=<mtime>`):

- **Live URL:** [https://prachi28.pythonanywhere.com](https://prachi28.pythonanywhere.com)
- **WSGI entry:** `from app import app as application`
- **Static files:** `/statics/` → `/home/<username>/MelodyMind/statics`

To update a live deployment after pushing to GitHub:
```bash
cd ~/MelodyMind && git pull origin main
```
Then click **Reload** in the PythonAnywhere **Web** tab.

---

## 🔒 Privacy & Notes

- User-generated letters (`data/letters.json`) and uploaded photos (`statics/uploads/`) are excluded via `.gitignore` so personal dedications are never committed to Git.
- Audio previews use official ~30-second clips served publicly by Apple's iTunes Search API; full tracks open directly on **YouTube** or **Spotify**.

---

<div align="center">

Made with ❤️ and late-night Bollywood melodies by **Prachi Pandey**

*If you liked **Dhun**, consider giving this repo a ⭐!*

</div>
