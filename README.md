# Dhun — Don't just listen. Feel the music.

**Dhun** is a Hindi & Bollywood music discovery web app backed by a **Content-Based Recommendation Engine (TF-IDF + Cosine Similarity)** in Python. It combines conversational AI search, voice input, a 7-step Vibe Check quiz, an era-reactive Bollywood Time Machine, a floating music player with official 30-second previews, **Dhun Wrapped** analytics, downloadable share cards, and personal playlists.

---

## AI & Data Science Engine ([recommender.py](recommender.py))

- **TF-IDF Vectorizer + Cosine Similarity** (pure Python standard library — zero fragile installs): encodes mood, era, decade, artist, movie, tag, and description with Hinglish/English semantic expansion.
- **Natural-Language AI Companion (`POST /api/companion`)**: handles prompts like *"Aaj baarish ho rahi hai aur mujhe peaceful songs sunne hain"* or *"Mujhe 90s ke romantic songs sunao"*.
- **Item-to-Item Similarity (`POST /api/similar`)**: click the sparkle button on any track for the top 6 closest Hindi songs by cosine similarity.
- **User-Profile Centroid Personalization (`POST /api/for-you`)**: builds a vector centroid from your liked songs to surface unseen Bollywood recommendations.

---

## Key Features

- **Floating Glassmorphism Navbar & Consistent Mood Color System**: dynamic atmosphere shifts per mood and Bollywood decade.
- **Animated 3D Vinyl Turntable**: pointer-reactive 3D tilt, swinging tonearm, spinning grooves, and spotlight track switcher.
- **Voice-Based Search**: built-in **Web Speech API** mic (`en-IN`) for hands-free Hindi/English requests.
- **Interactive Mood Bento Grid**: 6 color-coded Bollywood mood rooms (*Romantic & Love*, *Happy*, *Soulful*, *Sukoon*, *Josh*, *Party*).
- **Global Floating Music Player**: plays official 30-second previews and album artwork via the public iTunes Search API when online, with direct links to **YouTube**, **Spotify**, and **Apple Music**.
- **Bollywood Time Machine (`GET /api/timeline`)**: jump from the **1960s** to the **2020s** with era-specific UI color skins.
- **Dhun Wrapped & Share Your Vibe**: weekly activity chart, top mood/artist/era stats, and downloadable PNG story cards rendered on HTML5 Canvas.
- **Personal Playlist Library & Expandable Catalogue (`POST /api/songs`)**: create custom playlists, save songs, and add new Hindi tracks that immediately re-index into the TF-IDF engine.

---

## Run Locally

```bash
python3 app.py
```

Open **http://127.0.0.1:5001/** in your browser.
*(Optional: install `pip install -r requirement.txt` for the optional `TextBlob` sentiment nudge.)*
