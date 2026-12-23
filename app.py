from flask import Flask, jsonify, render_template, request
import json
import os
import random
import secrets
from datetime import datetime

from photo_analyzer import analyze_photo
from recommender import MusicRecommender, decade_for_year, normalize_hinglish

try:
    from textblob import TextBlob
except ImportError:
    TextBlob = None

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
SONGS_PATH = os.path.join(BASE_DIR, 'data', 'songs.json')
LETTERS_PATH = os.path.join(BASE_DIR, 'data', 'letters.json')
LETTER_UPLOADS_DIR = os.path.join(BASE_DIR, 'statics', 'uploads', 'letters')
os.makedirs(LETTER_UPLOADS_DIR, exist_ok=True)
ALLOWED_IMAGE_EXTS = ('.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp')


def save_letter_photo(file_storage, letter_id):
    if not file_storage or not file_storage.filename:
        return None
    ext = os.path.splitext(file_storage.filename)[1].lower()
    if ext not in ALLOWED_IMAGE_EXTS:
        return None
    filename = f"{letter_id}{ext}"
    path = os.path.join(LETTER_UPLOADS_DIR, filename)
    file_storage.save(path)
    return f"/statics/uploads/letters/{filename}"

app = Flask(__name__, static_folder='statics')
app.config['MAX_CONTENT_LENGTH'] = 10 * 1024 * 1024  # 10 MB max upload


@app.context_processor
def inject_asset_version():
    """Bust browser/CDN caches automatically whenever statics/ files update."""
    try:
        mtimes = [
            int(os.path.getmtime(os.path.join(BASE_DIR, 'statics', f)))
            for f in ('style.css', 'script.js')
        ]
        return {'asset_v': max(mtimes)}
    except OSError:
        return {'asset_v': 1}

with open(SONGS_PATH, 'r', encoding='utf-8') as file:
    SONGS_BY_VIBE = json.load(file)

RECOMMENDER = MusicRecommender(SONGS_BY_VIBE)

VIBE_META = {
    "romantic": {
        "label": "Romantic & Love",
        "short": "Romantic",
        "subtitle": "Soft duets, modern romance, and timeless love.",
        "accent": "#e37b92",
        "icon": "fa-heart",
        "quotes": [
            "Some melodies don't just play in your ears — they feel like a memory of someone you love.",
            "Har khamoshi mein ek pyaar bhara geet chhupa hota hai.",
            "Turn the volume down just a little and let the warmth carry the evening."
        ]
    },
    "happy": {
        "label": "Happy & Feel-Good",
        "short": "Happy",
        "subtitle": "Bright, sunlit hits made for good days.",
        "accent": "#e8b64c",
        "icon": "fa-sun",
        "quotes": [
            "Good days deserve a soundtrack as bright as the moment itself.",
            "Zindagi jab khush ho, toh har mod ek gaana lagta hai.",
            "Let these feel-good favorites add an extra spark to your day."
        ]
    },
    "heartbreak": {
        "label": "Soulful & Heartbreak",
        "short": "Soulful",
        "subtitle": "Deep ballads for quiet, late-night thoughts.",
        "accent": "#76a2e0",
        "icon": "fa-cloud-rain",
        "quotes": [
            "When words fall short, a soulful Hindi melody says it gently for you.",
            "Kuch yaadein geeton ki tarah hoti hain — dheere dheere sukoon ban jaati hain.",
            "Take your time. Even the heaviest nights ease into softer mornings."
        ]
    },
    "sukoon": {
        "label": "Sukoon & Calm",
        "short": "Sukoon",
        "subtitle": "Sufi stillness, rain, and slow evenings.",
        "accent": "#62be9d",
        "icon": "fa-leaf",
        "quotes": [
            "Peace arrives quietly — usually with a soft voice and unhurried strings.",
            "Bheed se door, ek cup chai aur dil ko chhoo jaane wala sukoon.",
            "Slow down and breathe easy with these calming Hindi classics."
        ]
    },
    "josh": {
        "label": "Josh & Motivation",
        "short": "Josh",
        "subtitle": "Bold anthems for focus, workouts, and drive.",
        "accent": "#eb7d4c",
        "icon": "fa-fire-flame-curved",
        "quotes": [
            "Big goals need bold melodies. Step up and own the moment.",
            "Haar nahi maanna — rasta mushkil ho toh awaaz aur buland hoti hai.",
            "Lock in your focus and let the rhythm push you forward."
        ]
    },
    "party": {
        "label": "Party & Dance",
        "short": "Party",
        "subtitle": "Big beats built to dance and celebrate.",
        "accent": "#d46cb8",
        "icon": "fa-bolt",
        "quotes": [
            "No warm-up required — just hit play and let the floor come alive.",
            "Aaj raat sirf beats, dost, aur poora Bollywood tadka.",
            "Turn it up and celebrate right where you are."
        ]
    },
    "victory": {
        "label": "Winning & Pride",
        "short": "Victory",
        "subtitle": "Hackathon wins, milestones, and proud moments.",
        "accent": "#f0a043",
        "icon": "fa-trophy",
        "quotes": [
            "Every late night and effort led straight to this proud moment.",
            "Jeet sirf trophy nahi — mehnat ki sabse khoobsurat kahani hai.",
            "Turn it up and celebrate how far you've come."
        ]
    },
    "friendship": {
        "label": "Friends & Dosti",
        "short": "Dosti",
        "subtitle": "Workshops, college laughs, and lifelong yaari.",
        "accent": "#5cb0cf",
        "icon": "fa-users",
        "quotes": [
            "Some moments become memories simply because the right friends were there.",
            "Yaaron ke bina har safar adhoora lagta hai.",
            "Here's to the laughs, teamwork, and stories you'll tell for years."
        ]
    },
    "family": {
        "label": "Family & Apne",
        "short": "Family",
        "subtitle": "Papa, Maa, Bhai-Behen, and home warmth.",
        "accent": "#d49a6a",
        "icon": "fa-house-chimney-window",
        "quotes": [
            "Home isn't a place — it's the people who stand quietly behind every dream.",
            "Apnon ka saath har khushi ko dugna kar deta hai.",
            "For the bonds that never ask for anything, yet give everything."
        ]
    }
}

ERA_LABELS = {
    "modern": "Modern Bollywood (2010s–Now)",
    "classic": "90s & 2000s Classics",
    "evergreen": "Evergreen Golden Oldies",
    "mixed": "All-Era Bollywood Mix"
}

DECADE_META = [
    {"id": "1960s", "label": "1960s", "title": "Golden Vinyl", "desc": "Lata, Rafi & black-and-white romance", "theme": "vintage-60s"},
    {"id": "1970s", "label": "1970s", "title": "Velvet Retro", "desc": "Kishore Kumar, RD Burman & timeless duets", "theme": "vintage-70s"},
    {"id": "1980s", "label": "1980s", "title": "Silk & Ghazal", "desc": "Jagjit Singh, soft nights & analog warmth", "theme": "retro-80s"},
    {"id": "1990s", "label": "1990s", "title": "Cassette Magic", "desc": "Kumar Sanu, Udit, DDLJ & pure nostalgia", "theme": "cassette-90s"},
    {"id": "2000s", "label": "2000s", "title": "Cinema Boom", "desc": "KK, Sonu Nigam, Atif & Rahman classics", "theme": "cinema-00s"},
    {"id": "2010s", "label": "2010s", "title": "Soul Era", "desc": "Arijit Singh, Mohit Chauhan & modern love", "theme": "modern-10s"},
    {"id": "2020s", "label": "2020s", "title": "Now Playing", "desc": "Fresh Bollywood love & viral grooves", "theme": "modern-20s"},
]

QUIZ_QUESTIONS = [
    {
        "id": "heart",
        "step": 1,
        "eyebrow": "Heart Check",
        "question": "How is your heart feeling right now?",
        "hint": "Pick the option closest to what's going on inside.",
        "options": [
            {"value": "romantic", "label": "Warm & romantic", "desc": "Affectionate, dreamy, thinking of love", "icon": "fa-heart"},
            {"value": "happy", "label": "Bright & cheerful", "desc": "Light, grateful, smiling inside", "icon": "fa-face-smile"},
            {"value": "heartbreak", "label": "A little heavy", "desc": "Missing someone or feeling tender", "icon": "fa-cloud-rain"},
            {"value": "sukoon", "label": "Quiet & peaceful", "desc": "Slow, calm, looking for stillness", "icon": "fa-leaf"},
            {"value": "josh", "label": "Driven & ambitious", "desc": "Focused, determined, ready to win", "icon": "fa-fire-flame-curved"},
            {"value": "party", "label": "Hyped & playful", "desc": "Full of energy, wanting to move", "icon": "fa-bolt"}
        ]
    },
    {
        "id": "setting",
        "step": 2,
        "eyebrow": "Your Setting",
        "question": "Where are you listening from?",
        "hint": "Your surroundings shape the right sound.",
        "options": [
            {"value": "drive", "label": "Night drive / window seat", "desc": "City lights, breeze, headphones", "icon": "fa-car-side", "weights": {"romantic": 2, "sukoon": 1, "heartbreak": 1}},
            {"value": "room", "label": "Cozy room, lights low", "desc": "Unwinding alone or relaxing", "icon": "fa-moon", "weights": {"romantic": 2, "sukoon": 2}},
            {"value": "chai", "label": "Quiet chai / rainy window", "desc": "Slow thoughts and gentle warmth", "icon": "fa-mug-hot", "weights": {"sukoon": 2, "romantic": 1, "heartbreak": 1}},
            {"value": "work", "label": "Desk, study, or workout", "desc": "Need momentum and focus", "icon": "fa-dumbbell", "weights": {"josh": 3}},
            {"value": "friends", "label": "With friends or family", "desc": "Laughter, chatter, good times", "icon": "fa-users", "weights": {"party": 2, "happy": 2}},
            {"value": "alone", "label": "Alone with my thoughts", "desc": "Honest, reflective headspace", "icon": "fa-headphones", "weights": {"heartbreak": 2, "sukoon": 1}}
        ]
    },
    {
        "id": "moment",
        "step": 3,
        "eyebrow": "The Moment",
        "question": "What story fits this moment?",
        "hint": "Choose what feels closest to today.",
        "options": [
            {"value": "someone", "label": "Thinking of someone special", "desc": "Butterflies, longing, sweet texts", "icon": "fa-paper-plane", "weights": {"romantic": 3}},
            {"value": "celebrate", "label": "Celebrating a good day", "desc": "Small wins, great news, sunshine", "icon": "fa-champagne-glasses", "weights": {"happy": 2, "party": 2}},
            {"value": "healing", "label": "Letting go & healing", "desc": "Accepting things and moving gently", "icon": "fa-feather", "weights": {"heartbreak": 3, "sukoon": 1}},
            {"value": "breathe", "label": "Taking a deep breath", "desc": "Pausing from a busy week", "icon": "fa-wind", "weights": {"sukoon": 3}},
            {"value": "goal", "label": "Chasing a big goal", "desc": "Ready to prove something", "icon": "fa-trophy", "weights": {"josh": 3}},
            {"value": "dance", "label": "Need a dance break", "desc": "Loud speakers, zero overthinking", "icon": "fa-music", "weights": {"party": 3}}
        ]
    },
    {
        "id": "tempo",
        "step": 4,
        "eyebrow": "Energy & Tempo",
        "question": "What pace feels right?",
        "hint": "From whispered acoustic to full dhol beats.",
        "options": [
            {"value": "soft", "label": "Slow & intimate", "desc": "Soft vocals, piano, gentle acoustic", "icon": "fa-wave-square", "weights": {"sukoon": 2, "heartbreak": 2, "romantic": 1}},
            {"value": "melodic", "label": "Warm & melodic", "desc": "Lush strings, duet feel", "icon": "fa-guitar", "weights": {"romantic": 3, "happy": 1}},
            {"value": "uplifting", "label": "Steady & uplifting", "desc": "Crisp groove that builds confidence", "icon": "fa-arrow-trend-up", "weights": {"josh": 2, "happy": 2}},
            {"value": "high", "label": "High-beat & bold", "desc": "Strong bass, party hooks", "icon": "fa-volume-high", "weights": {"party": 3, "josh": 1}}
        ]
    },
    {
        "id": "era",
        "step": 5,
        "eyebrow": "Bollywood Era",
        "question": "Which era do you prefer?",
        "hint": "We'll prioritize songs from this decade.",
        "options": [
            {"value": "modern", "label": "Modern Hits (2010s–Now)", "desc": "Arijit Singh, Pritam, Jubin, Shreya", "icon": "fa-compact-disc"},
            {"value": "classic", "label": "90s & 2000s Classics", "desc": "Kumar Sanu, KK, Sonu Nigam, Atif", "icon": "fa-record-vinyl"},
            {"value": "evergreen", "label": "Evergreen Golden Oldies", "desc": "Kishore Kumar, Mohd. Rafi, Lata, Jagjit", "icon": "fa-radio"},
            {"value": "mixed", "label": "Best of Every Era", "desc": "A timeless blend across decades", "icon": "fa-wand-magic-sparkles"}
        ]
    },
    {
        "id": "goal",
        "step": 6,
        "eyebrow": "What You Need",
        "question": "What should these songs do for you?",
        "hint": "Your final choice locks in the playlist.",
        "options": [
            {"value": "love", "label": "Wrap me in romance", "desc": "Pure Hindi love songs on repeat", "icon": "fa-heart-pulse", "weights": {"romantic": 3}},
            {"value": "smile", "label": "Lift my spirits", "desc": "Warmth and feel-good charm", "icon": "fa-sun", "weights": {"happy": 3}},
            {"value": "understand", "label": "Understand how I feel", "desc": "Deep lyrics that mirror my heart", "icon": "fa-droplet", "weights": {"heartbreak": 3}},
            {"value": "calm", "label": "Bring quiet sukoon", "desc": "Calm the noise and soften the night", "icon": "fa-spa", "weights": {"sukoon": 3}},
            {"value": "power", "label": "Ignite my confidence", "desc": "Fuel focus, courage, and hustle", "icon": "fa-bolt-lightning", "weights": {"josh": 3}},
            {"value": "groove", "label": "Make me move", "desc": "Unfiltered Bollywood celebration", "icon": "fa-icons", "weights": {"party": 3}}
        ]
    }
]

KEYWORD_MAP = {
    "romantic": [
        "love", "romantic", "romance", "pyaar", "pyar", "ishq", "mohabbat",
        "crush", "partner", "date", "miss you", "dil", "heart", "sweet",
        "wife", "husband", "girlfriend", "boyfriend", "forever", "cute", "hug"
    ],
    "happy": [
        "happy", "joy", "smile", "khush", "khushi", "great", "awesome",
        "wonderful", "glad", "sunny", "bright", "laugh", "fun", "good day", "blessed"
    ],
    "heartbreak": [
        "sad", "lonely", "heartbreak", "breakup", "cry", "hurt", "pain",
        "dukh", "dard", "yaad", "tanhai", "akela", "broken", "grief", "miss", "alone",
        "mood kharab", "mood kharaab", "mood off", "kharab", "kharaab", "udaas", "bura", "bad mood", "feeling low"
    ],
    "sukoon": [
        "calm", "peace", "peaceful", "sukoon", "relax", "chill", "sleep", "quiet",
        "shant", "chai", "rain", "baarish", "barish", "barsaat", "sawan", "night", "raat", "rest", "sufi", "soft"
    ],
    "josh": [
        "motivated", "motivation", "josh", "focus", "work", "goal", "strong",
        "power", "gym", "workout", "study", "success", "hustle", "fight", "dream", "win"
    ],
    "party": [
        "party", "dance", "excited", "energy", "hype", "dj", "wedding",
        "shaadi", "friends", "club", "beat", "naach", "celebrate", "weekend", "dosti"
    ],
    "victory": [
        "win", "won", "winning", "hackathon", "award", "trophy", "medal",
        "certificate", "jeet", "jeeta", "jeeti", "champion", "achievement", "proud", "victory"
    ],
    "friendship": [
        "friend", "friends", "dost", "dosti", "yaar", "yaari", "bestie",
        "workshop", "college", "campus", "hostel", "team", "squad", "farewell", "reunion"
    ],
    "family": [
        "family", "papa", "dad", "father", "maa", "mom", "mother", "mummy",
        "bhai", "brother", "behen", "sister", "didi", "ghar", "parents", "sibling"
    ]
}

GRADIENT_POOL = {
    "romantic": ["#5a1d2e", "#c45b72"],
    "happy": ["#5c3d12", "#d9a23b"],
    "heartbreak": ["#1c253d", "#51709c"],
    "sukoon": ["#123029", "#42967c"],
    "josh": ["#542318", "#d46539"],
    "party": ["#4f1b42", "#c75296"],
    "victory": ["#4d2218", "#f0a043"],
    "friendship": ["#1d3b4d", "#5cb0cf"],
    "family": ["#3d261a", "#d49a6a"],
}


def total_song_count():
    return sum(len(tracks) for tracks in SONGS_BY_VIBE.values())


def score_note_text(text):
    text_lower = normalize_hinglish(text).strip()
    scores = {k: 0.0 for k in VIBE_META}
    if not text_lower:
        return scores

    for vibe, words in KEYWORD_MAP.items():
        for word in words:
            if word in text_lower:
                scores[vibe] += 1.6

    if TextBlob is not None:
        analysis = TextBlob(text)
        polarity = analysis.sentiment.polarity
        subjectivity = analysis.sentiment.subjectivity
        if polarity < -0.2:
            scores["heartbreak"] += 1.8
        elif polarity > 0.45:
            scores["happy"] += 1.4
            scores["romantic"] += 0.6
        elif 0.1 < polarity <= 0.45:
            scores["romantic" if subjectivity > 0.55 else "happy"] += 1.0
        elif -0.1 <= polarity <= 0.1 and subjectivity < 0.4:
            scores["sukoon"] += 0.8

    return scores


def analyze_quiz(answers, note=""):
    scores = {k: 0.0 for k in VIBE_META}
    era = answers.get("era", "mixed")
    if era not in ERA_LABELS:
        era = "mixed"

    for q in QUIZ_QUESTIONS:
        qid = q["id"]
        if qid == "era":
            continue
        selected = answers.get(qid)
        if not selected:
            continue
        for opt in q["options"]:
            if opt["value"] == selected:
                if "weights" in opt:
                    for vibe, weight in opt["weights"].items():
                        scores[vibe] += weight
                elif selected in scores:
                    scores[selected] += 3.2
                break

    note_scores = score_note_text(note)
    for vibe, val in note_scores.items():
        scores[vibe] += val

    total_score = sum(scores.values())
    if total_score <= 0:
        return "romantic", era, 88, scores

    ranked = sorted(scores.items(), key=lambda item: item[1], reverse=True)
    dominant = ranked[0][0]
    raw_ratio = ranked[0][1] / total_score
    confidence = min(98, max(76, int(round(68 + raw_ratio * 42))))
    return dominant, era, confidence, scores


def build_playlist(vibe, era="mixed", limit=9, shuffle=False):
    catalog = [dict(s, vibe=vibe, decade=decade_for_year(s.get("year"))) for s in SONGS_BY_VIBE.get(vibe, [])]
    if shuffle:
        random.shuffle(catalog)
    if era == "mixed":
        return catalog[:limit]
    primary = [s for s in catalog if s["era"] == era]
    secondary = [s for s in catalog if s["era"] != era]
    return (primary + secondary)[:limit]


def build_summary(vibe, era, note=""):
    era_name = ERA_LABELS.get(era, "All-Era Bollywood Mix")
    messages = {
        "romantic": f"Matched for tender Hindi romance — drawn from {era_name}.",
        "happy": f"Bright, feel-good Hindi picks — drawn from {era_name}.",
        "heartbreak": f"Gentle, soulful tracks for heavy nights — drawn from {era_name}.",
        "sukoon": f"Quiet, unhurried calm and Sufi warmth — drawn from {era_name}.",
        "josh": f"High-conviction anthems built for momentum — drawn from {era_name}.",
        "party": f"High-beat Bollywood hits built to move — drawn from {era_name}."
    }
    msg = messages.get(vibe, VIBE_META[vibe]["subtitle"])
    if note and note.strip():
        msg += " Ranked with TF-IDF cosine similarity on your note."
    return msg


def format_recommendation_response(vibe, era, confidence, scores, playlist, summary_override=None, engine_label="Quiz + Content Engine"):
    meta = VIBE_META[vibe]
    return {
        "vibe": vibe,
        "label": meta["label"],
        "short": meta["short"],
        "subtitle": meta["subtitle"],
        "accent": meta["accent"],
        "icon": meta["icon"],
        "era": era,
        "era_label": ERA_LABELS.get(era, ERA_LABELS["mixed"]),
        "confidence": confidence,
        "summary": summary_override or build_summary(vibe, era),
        "quote": random.choice(meta["quotes"]),
        "scores": {k: round(v, 2) for k, v in scores.items()},
        "songs": playlist,
        "featured": playlist[0] if playlist else None,
        "engine": engine_label
    }


@app.route('/', methods=['GET'])
def home():
    return render_template(
        'index.html',
        questions=QUIZ_QUESTIONS,
        vibe_meta=VIBE_META,
        era_labels=ERA_LABELS,
        decade_meta=DECADE_META,
        letter_occasions=LETTER_OCCASIONS,
        songs_by_vibe=SONGS_BY_VIBE,
        total_songs=total_song_count()
    )


@app.route('/api/recommend', methods=['POST'])
def recommend():
    payload = request.get_json(silent=True) or {}
    answers = payload.get("answers") or {}
    note = str(payload.get("note") or "").strip()
    shuffle = bool(payload.get("shuffle", False))
    forced_vibe = payload.get("vibe")
    forced_era = payload.get("era")

    if forced_vibe and forced_vibe in VIBE_META:
        vibe = forced_vibe
        era = forced_era if forced_era in ERA_LABELS else answers.get("era", "mixed")
        confidence = 96
        scores = {k: (10.0 if k == vibe else 1.0) for k in VIBE_META}
        playlist = build_playlist(vibe, era=era, limit=9, shuffle=shuffle)
        return jsonify(format_recommendation_response(vibe, era, confidence, scores, playlist, build_summary(vibe, era)))

    vibe, era, confidence, scores = analyze_quiz(answers, note)
    if forced_era and forced_era in ERA_LABELS:
        era = forced_era

    if note and not shuffle:
        ai_res = RECOMMENDER.search_by_query(note, limit=9, vibe_hint=vibe)
        playlist = ai_res["songs"]
        if era != "mixed":
            primary = [s for s in playlist if s["era"] == era]
            secondary = [s for s in playlist if s["era"] != era]
            playlist = primary + secondary
    else:
        playlist = build_playlist(vibe, era=era, limit=9, shuffle=shuffle)

    return jsonify(format_recommendation_response(
        vibe, era, confidence, scores, playlist,
        build_summary(vibe, era, note),
        engine_label="TF-IDF + Cosine Similarity"
    ))


@app.route('/api/companion', methods=['POST'])
def companion():
    """Natural-language & voice query endpoint powered by TF-IDF + Cosine Similarity."""
    payload = request.get_json(silent=True) or {}
    query = str(payload.get("query") or "").strip()
    if not query:
        return jsonify({"error": "Please enter or speak what you feel like hearing."}), 400

    note_scores = score_note_text(query)
    top_note_vibe = max(note_scores, key=note_scores.get) if sum(note_scores.values()) > 0 else None
    result = RECOMMENDER.search_by_query(query, limit=9, vibe_hint=top_note_vibe)

    vibe = result["vibe"]
    era = result["era"]
    decade = result["decade"]
    songs = result["songs"]
    confidence = songs[0]["match_pct"] if songs else 88

    # Build clean combined score profile
    scores = {k: round(note_scores.get(k, 0.0) + result["vibe_scores"].get(k, 0.0), 2) for k in VIBE_META}
    if sum(scores.values()) <= 0:
        scores[vibe] = 5.0

    era_hint = f"{decade} Bollywood" if decade else ERA_LABELS.get(era, "All-Era Bollywood")
    summary = f'Based on "{query}" — ranked via TF-IDF cosine similarity across {total_song_count()} Hindi songs ({era_hint}).'

    return jsonify(format_recommendation_response(
        vibe, era, confidence, scores, songs,
        summary_override=summary,
        engine_label="AI Companion · Cosine Similarity"
    ))


@app.route('/api/photo-playlist', methods=['POST'])
def photo_playlist():
    """Analyze an uploaded photo + relationship/occasion context to suggest exact Hindi songs."""
    file = request.files.get('photo')
    if not file or not file.filename:
        return jsonify({"error": "Please upload a photo (JPG, PNG, or WEBP)."}), 400

    allowed = ('.jpg', '.jpeg', '.png', '.webp', '.bmp', '.gif')
    if not file.filename.lower().endswith(allowed):
        return jsonify({"error": "Unsupported image format. Use JPG, PNG, or WEBP."}), 400

    raw_bytes = file.read()
    if not raw_bytes:
        return jsonify({"error": "Uploaded file is empty."}), 400

    caption = str(request.form.get('caption') or '').strip()
    selected_context = str(request.form.get('context') or '').strip()
    era_pref = str(request.form.get('era') or 'mixed').strip()
    if era_pref not in ERA_LABELS:
        era_pref = 'mixed'

    try:
        vision = analyze_photo(raw_bytes, caption=caption, selected_context=selected_context)
    except Exception:
        return jsonify({"error": "Could not read this image. Please try another photo."}), 400

    vibe = vision['vibe']
    ctx_key = vision.get('context_key')
    combined_query = f"{vision['semantic_query']} {caption}".strip()

    # Run TF-IDF cosine ranking across the full 115-song library
    ai_res = RECOMMENDER.search_by_query(combined_query, limit=18, vibe_hint=vibe)
    ranked = ai_res['songs']

    # Strongly prioritize exact relationship/occasion songs when context is provided
    role_keywords = {
        "papa": ["papa", "father", "qayamat"],
        "maa": ["maa", "luka chuppi", "mother"],
        "sibling": ["phoolon", "behna", "bhai", "behen"],
    }
    if ctx_key in role_keywords:
        rks = role_keywords[ctx_key]
        exact_title = [s for s in ranked if any(k in s['title'].lower() for k in rks)]
        exact_role = [s for s in ranked if s not in exact_title and any(k in (s['tag'] + ' ' + s['note']).lower() for k in rks)]
        same_vibe = [s for s in ranked if s['vibe'] == vibe and s not in exact_title and s not in exact_role]
        others = [s for s in ranked if s not in exact_title and s not in exact_role and s not in same_vibe]
        songs = exact_title + exact_role + same_vibe + others
    elif vision.get('context_matched'):
        same_vibe = [s for s in ranked if s['vibe'] == vibe]
        others = [s for s in ranked if s['vibe'] != vibe]
        songs = same_vibe + others
    else:
        songs = ranked

    if era_pref != 'mixed':
        primary = [s for s in songs if s['era'] == era_pref]
        secondary = [s for s in songs if s['era'] != era_pref]
        songs = primary + secondary

    songs = songs[:9]

    if vision.get('context_matched'):
        summary = (
            f"Matched for {vision['scene']} — paired with your photo's "
            f"{vision['atmosphere']['lighting'].lower()}, {vision['atmosphere']['temperature'].lower()} tones."
        )
    else:
        summary = (
            f"Read from photo visuals ({vision['visual_tone']}). "
            f"Tell us who or what's in this photo below for an even more personal match!"
        )

    response = format_recommendation_response(
        vibe, era_pref, vision['confidence'], vision['mood_scores'], songs,
        summary_override=summary,
        engine_label="Context + Vision + TF-IDF"
    )
    response['photo'] = {
        "scene": vision['scene'],
        "visual_tone": vision['visual_tone'],
        "context_key": ctx_key,
        "context_matched": vision.get('context_matched', False),
        "scene_tags": vision['scene_tags'],
        "palette": vision['palette'],
        "accent_hex": vision['accent_hex'],
        "atmosphere": vision['atmosphere'],
        "caption": caption
    }
    return jsonify(response)


@app.route('/api/similar', methods=['POST'])
def similar():
    """Item-to-item content similarity using TF-IDF cosine similarity."""
    payload = request.get_json(silent=True) or {}
    title = str(payload.get("title") or "").strip()
    artist = str(payload.get("artist") or "").strip()
    if not title:
        return jsonify({"error": "Song title is required."}), 400

    matches = RECOMMENDER.similar_songs(title, artist=artist, limit=6)
    return jsonify({
        "seed": {"title": title, "artist": artist},
        "engine": "TF-IDF Cosine Similarity",
        "songs": matches
    })


@app.route('/api/for-you', methods=['POST'])
def for_you():
    """Personalized feed using a user-profile centroid vector from liked songs."""
    payload = request.get_json(silent=True) or {}
    liked = payload.get("liked") or []
    picks = RECOMMENDER.personalized_for_user(liked, limit=6)
    return jsonify({
        "personalized": len(liked) > 0,
        "engine": "User-Profile Centroid Similarity" if liked else "Curated Romantic Highlights",
        "songs": picks
    })


@app.route('/api/timeline', methods=['GET'])
def timeline():
    """Bollywood Time Machine grouped by decade."""
    decade = request.args.get("decade", "1990s")
    tracks = []
    for vibe, group in SONGS_BY_VIBE.items():
        for song in group:
            d = decade_for_year(song.get("year"))
            if decade == "all" or d == decade:
                entry = dict(song)
                entry["vibe"] = vibe
                entry["decade"] = d
                tracks.append(entry)
    tracks.sort(key=lambda s: int(s.get("year", 2000)))
    meta = next((m for m in DECADE_META if m["id"] == decade), DECADE_META[3])
    return jsonify({
        "decade": decade,
        "meta": meta,
        "decades": DECADE_META,
        "songs": tracks
    })


def load_letters():
    if not os.path.exists(LETTERS_PATH):
        return {}
    try:
        with open(LETTERS_PATH, 'r', encoding='utf-8') as f:
            return json.load(f)
    except Exception:
        return {}


def save_letters(letters):
    with open(LETTERS_PATH, 'w', encoding='utf-8') as f:
        json.dump(letters, f, indent=2, ensure_ascii=False)


LETTER_OCCASIONS = {
    "romance": {
        "label": "Love & Romance",
        "vibe": "romantic",
        "query": "romantic love duet tender heartfelt warm",
        "template": "Dear {to},\n\nSome feelings don't fit neatly into everyday sentences — so I put them into songs instead. Whenever I hear these melodies, they remind me of your smile, the warmth you bring, and how quietly lucky I feel to have you.\n\nPress play, slow down for a minute, and remember how deeply you are loved.\n\nAlways yours,"
    },
    "anniversary": {
        "label": "Anniversary",
        "vibe": "romantic",
        "query": "eternal love classic promise duet timeless",
        "template": "Dear {to},\n\nEvery season we've shared has left a song behind in my memory. Thank you for the laughter, the patience, and turning ordinary days into my favourite chapters.\n\nHere's a small soundtrack for everything we've been — and everything still ahead.\n\nWith all my love,"
    },
    "missing": {
        "label": "Missing You",
        "vibe": "heartbreak",
        "query": "missing longing night memory soulful ballad",
        "template": "Dear {to},\n\nDistance has a quiet way of making every song hit a little deeper. Tonight I gathered the melodies that feel closest to holding onto your memory until we meet again.\n\nListen to these whenever the evening feels too quiet.\n\nMissing you always,"
    },
    "friendship": {
        "label": "Best Friend",
        "vibe": "friendship",
        "query": "friendship dosti yaar memories college laugh",
        "template": "Dear {to},\n\nThank you for showing up, laughing at the worst jokes, and making even the chaotic days feel lighter. Good friends are rare — you're the kind people write songs about.\n\nHere's our little dosti playlist. Keep shining, yaar.\n\nForever grateful,"
    },
    "papa": {
        "label": "For Papa",
        "vibe": "family",
        "query": "papa father pride blessing family",
        "template": "Dear {to},\n\nYou rarely ask for applause, yet every step I take carries your strength and quiet belief behind it. These songs hold everything I sometimes forget to say out loud.\n\nThank you for being my pillar, my guide, and my proudest smile.\n\nWith respect and love,"
    },
    "maa": {
        "label": "For Maa",
        "vibe": "family",
        "query": "maa mother home warmth comfort family",
        "template": "Dear {to},\n\nNo matter how far life takes me, your voice still sounds like home. I picked these Hindi melodies because they hold the same gentle warmth you give every single day.\n\nThank you for everything, Maa.\n\nAll my love,"
    },
    "sibling": {
        "label": "Bhai / Behen",
        "vibe": "family",
        "query": "bhai behen sibling childhood bond family",
        "template": "Dear {to},\n\nFrom silly fights to standing up for each other when it actually matters — growing up with you has been the best gift of my life.\n\nNever forget I'm always in your corner.\n\nLots of love,"
    },
    "sorry": {
        "label": "I'm Sorry",
        "vibe": "heartbreak",
        "query": "quiet apology longing soft healing emotional",
        "template": "Dear {to},\n\nI know words can't rewind a moment, and I never want to hurt someone who means this much to me. I'm truly sorry. I hope these soft songs speak a little more gently while we heal.\n\nWhenever you're ready, I'm right here.\n\nSincerely,"
    },
    "proud": {
        "label": "Proud of You",
        "vibe": "victory",
        "query": "victory winning proud achievement champion celebration",
        "template": "Dear {to},\n\nYou worked quietly, stayed patient, and made it happen. Watching you win feels genuinely inspiring — you deserve every bit of applause today.\n\nPlay these loud and soak in the moment.\n\nSo proud of you,"
    },
    "birthday": {
        "label": "Birthday",
        "vibe": "happy",
        "query": "happy celebration sunshine smile feel-good joy",
        "template": "Dear {to},\n\nWishing you a year filled with easy mornings, big laughs, unexpected wins, and songs that make you dance in the kitchen.\n\nHit play and celebrate yourself properly today!\n\nWarmest wishes,"
    },
}


@app.route('/api/letter-draft', methods=['POST'])
def letter_draft():
    """Generate a personalized heartfelt message draft for a Musical Love Letter."""
    payload = request.get_json(silent=True) or {}
    occasion_key = str(payload.get('occasion') or 'romance').strip().lower()
    recipient = str(payload.get('recipient') or 'You').strip() or 'You'
    occ = LETTER_OCCASIONS.get(occasion_key, LETTER_OCCASIONS['romance'])
    message = occ['template'].format(to=recipient)
    return jsonify({
        "occasion": occasion_key,
        "label": occ["label"],
        "vibe": occ["vibe"],
        "message": message
    })


@app.route('/api/letters', methods=['GET'])
def list_letters():
    letters = load_letters()
    items = sorted(letters.values(), key=lambda x: x.get('created_ts', 0), reverse=True)[:12]
    return jsonify({"letters": items})


@app.route('/api/letters', methods=['POST'])
def create_letter():
    if request.content_type and 'multipart/form-data' in request.content_type:
        payload = request.form
        photo_file = request.files.get('photo')
    else:
        payload = request.get_json(silent=True) or {}
        photo_file = None

    recipient = str(payload.get('recipient') or '').strip()
    sender = str(payload.get('sender') or 'Someone who cares').strip() or 'Someone who cares'
    occasion_key = str(payload.get('occasion') or 'romance').strip().lower()
    era = str(payload.get('era') or 'mixed').strip().lower()
    message = str(payload.get('message') or '').strip()

    if not recipient:
        return jsonify({"error": "Please enter the recipient's name."}), 400
    if era not in ERA_LABELS:
        era = 'mixed'

    occ = LETTER_OCCASIONS.get(occasion_key, LETTER_OCCASIONS['romance'])
    vibe = occ['vibe']

    if not message:
        message = occ['template'].format(to=recipient)

    # Curate 6 fitting Hindi Bollywood songs using our TF-IDF recommender + exact role matching
    ai_res = RECOMMENDER.search_by_query(f"{occ['query']} {message}", limit=14, vibe_hint=vibe)
    ranked = ai_res['songs']
    role_keywords = {
        "papa": ["papa", "father", "qayamat"],
        "maa": ["maa", "luka chuppi", "mother"],
        "sibling": ["phoolon", "behna", "bhai", "behen"],
    }
    if occasion_key in role_keywords:
        rks = role_keywords[occasion_key]
        exact = [s for s in ranked if any(k in s['title'].lower() for k in rks)]
        same_v = [s for s in ranked if s['vibe'] == vibe and s not in exact]
        others = [s for s in ranked if s not in exact and s not in same_v]
        pool = exact + same_v + others
    else:
        same_v = [s for s in ranked if s['vibe'] == vibe]
        others = [s for s in ranked if s['vibe'] != vibe]
        pool = same_v + others

    if era != 'mixed':
        primary = [s for s in pool if s['era'] == era]
        secondary = [s for s in pool if s['era'] != era]
        pool = primary + secondary

    playlist = pool[:6]

    letter_id = secrets.token_urlsafe(5).replace('_', 'a').replace('-', 'b')
    letters = load_letters()
    while letter_id in letters:
        letter_id = secrets.token_urlsafe(5).replace('_', 'a').replace('-', 'b')

    photo_url = save_letter_photo(photo_file, letter_id)

    meta = VIBE_META[vibe]
    record = {
        "id": letter_id,
        "recipient": recipient[:60],
        "sender": sender[:60],
        "occasion": occasion_key,
        "occasion_label": occ['label'],
        "vibe": vibe,
        "accent": meta['accent'],
        "icon": meta['icon'],
        "era": era,
        "era_label": ERA_LABELS.get(era, ERA_LABELS['mixed']),
        "message": message[:1500],
        "photo_url": photo_url,
        "songs": playlist,
        "created_at": datetime.now().strftime("%d %b %Y"),
        "created_ts": datetime.now().timestamp(),
        "url": f"/letter/{letter_id}"
    }
    letters[letter_id] = record
    save_letters(letters)

    return jsonify(record), 201


@app.route('/api/letters/<letter_id>/photo', methods=['POST'])
def upload_letter_photo(letter_id):
    """Attach or update a memory photo on an existing Musical Letter (also used from Wrapped)."""
    letters = load_letters()
    letter = letters.get(letter_id)
    if not letter:
        return jsonify({"error": "Letter not found."}), 404
    photo_file = request.files.get('photo')
    photo_url = save_letter_photo(photo_file, letter_id)
    if not photo_url:
        return jsonify({"error": "Please upload a valid JPG, PNG, or WEBP image."}), 400
    letter['photo_url'] = f"{photo_url}?v={int(datetime.now().timestamp())}"
    letters[letter_id] = letter
    save_letters(letters)
    return jsonify(letter)


@app.route('/api/letters/<letter_id>', methods=['DELETE'])
def delete_letter(letter_id):
    """Delete a sealed Musical Letter, its shareable link, and any uploaded photo."""
    letters = load_letters()
    if letter_id not in letters:
        return jsonify({"error": "Letter not found."}), 404

    safe_id = os.path.basename(letter_id)
    if safe_id == letter_id:
        for ext in ALLOWED_IMAGE_EXTS:
            photo_path = os.path.join(LETTER_UPLOADS_DIR, f"{safe_id}{ext}")
            if os.path.isfile(photo_path):
                try:
                    os.remove(photo_path)
                except OSError:
                    pass

    del letters[letter_id]
    save_letters(letters)
    return jsonify({"deleted": True, "id": letter_id})


@app.route('/letter/<letter_id>', methods=['GET'])
def view_letter(letter_id):
    letters = load_letters()
    letter = letters.get(letter_id)
    if not letter:
        return render_template('letter.html', letter=None, not_found=True), 404
    return render_template('letter.html', letter=letter, not_found=False)


@app.route('/api/songs', methods=['GET'])
def get_songs():
    vibe = request.args.get("vibe", "romantic")
    era = request.args.get("era", "all")
    tracks = [dict(s, vibe=vibe, decade=decade_for_year(s.get("year"))) for s in SONGS_BY_VIBE.get(vibe, SONGS_BY_VIBE["romantic"])]
    if era and era != "all":
        tracks = [song for song in tracks if song["era"] == era]
    return jsonify({
        "vibe": vibe,
        "era": era,
        "total_songs": total_song_count(),
        "meta": VIBE_META.get(vibe, VIBE_META["romantic"]),
        "songs": tracks
    })


@app.route('/api/songs', methods=['POST'])
def add_song():
    """Expand the Hindi music catalogue & live-rebuild TF-IDF vectors."""
    payload = request.get_json(silent=True) or {}
    title = str(payload.get("title") or "").strip()
    artist = str(payload.get("artist") or "").strip()
    movie = str(payload.get("movie") or "Single").strip()
    vibe = str(payload.get("vibe") or "romantic").strip()
    year_raw = payload.get("year")
    tag = str(payload.get("tag") or "Added Pick").strip()
    note = str(payload.get("note") or "Added to your personal Hindi catalogue.").strip()

    if not title or not artist:
        return jsonify({"error": "Title and artist are required."}), 400
    if vibe not in VIBE_META:
        vibe = "romantic"

    try:
        year = int(year_raw) if year_raw else 2024
    except (TypeError, ValueError):
        year = 2024

    if year >= 2010:
        era = "modern"
    elif year >= 1990:
        era = "classic"
    else:
        era = "evergreen"

    new_song = {
        "title": title,
        "artist": artist,
        "movie": movie,
        "year": year,
        "era": era,
        "tag": tag,
        "note": note,
        "gradient": GRADIENT_POOL.get(vibe, ["#5a1d2e", "#c45b72"])
    }

    SONGS_BY_VIBE[vibe].insert(0, new_song)
    with open(SONGS_PATH, 'w', encoding='utf-8') as f:
        json.dump(SONGS_BY_VIBE, f, indent=2, ensure_ascii=False)

    # Rebuild TF-IDF recommendation index immediately
    RECOMMENDER.fit(SONGS_BY_VIBE)

    return jsonify({
        "song": dict(new_song, vibe=vibe, decade=decade_for_year(year)),
        "total_songs": total_song_count(),
        "songs_by_vibe": SONGS_BY_VIBE
    }), 201


if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5001))
    app.run(host='127.0.0.1', port=port, debug=True)
