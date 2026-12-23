"""
Dhun Photo-to-Playlist Analyzer.

Combines real Pillow + NumPy visual analysis (5-colour K-means palette,
lighting, warmth, vibrancy, contrast, gradient energy) with explicit
context/relationship understanding ("hackathon win", "ye mere papa hain",
"workshop with friends", "mera bhai", etc.) so photos never get blindly
classified as love songs.
"""

import io
import numpy as np
from PIL import Image, ImageOps


CONTEXT_RULES = {
    "papa": {
        "vibe": "family",
        "label": "Papa & Pride",
        "keywords": ["papa", "dad", "father", "pitaji", "abbu", "baba", "bapu"],
        "tags": ["papa", "father", "pride", "family", "blessing"],
    },
    "maa": {
        "vibe": "family",
        "label": "Maa & Warmth",
        "keywords": ["maa", "mom", "mother", "mummy", "ammi", "aai"],
        "tags": ["maa", "mother", "home", "warmth", "family"],
    },
    "sibling": {
        "vibe": "family",
        "label": "Bhai-Behen Bond",
        "keywords": ["bhai", "bhaiya", "brother", "behen", "sister", "didi", "sibling", "rakhi"],
        "tags": ["bhai", "behen", "sibling", "childhood", "family"],
    },
    "family": {
        "vibe": "family",
        "label": "Family Moment",
        "keywords": ["family", "ghar", "parents", "home", "nana", "nani", "dada", "dadi", "chacha", "bua", "parivaar"],
        "tags": ["family", "ghar", "home", "laughter", "together"],
    },
    "victory": {
        "vibe": "victory",
        "label": "Winning & Achievement",
        "keywords": [
            "win", "won", "winning", "winner", "hackathon", "award", "trophy",
            "medal", "certificate", "prize", "first place", "1st", "champion",
            "jeet", "jeeta", "jeeti", "success", "achievement", "graduation",
            "placed", "selection", "offer", "milestone", "proud", "victory", "stage"
        ],
        "tags": ["victory", "hackathon", "champion", "achievement", "pride"],
    },
    "friendship": {
        "vibe": "friendship",
        "label": "Friends & Memories",
        "keywords": [
            "friend", "friends", "dost", "dosti", "yaar", "yaari", "bestie",
            "squad", "crew", "workshop", "college", "campus", "hostel", "team",
            "farewell", "reunion", "trip", "group", "colleague", "classmate", "buddy"
        ],
        "tags": ["friendship", "dosti", "college", "memories", "squad"],
    },
    "romantic": {
        "vibe": "romantic",
        "label": "Love & Romance",
        "keywords": [
            "love", "romantic", "partner", "date", "boyfriend", "girlfriend",
            "husband", "wife", "crush", "anniversary", "valentine", "pyaar",
            "pyar", "ishq", "couple", "engagement", "fiance", "baby", "jaan"
        ],
        "tags": ["romantic", "love", "warm", "duet", "heartfelt"],
    },
    "party": {
        "vibe": "party",
        "label": "Celebration & Party",
        "keywords": ["party", "shaadi", "wedding", "sangeet", "birthday", "dj", "club", "dance", "night out", "fest", "concert", "celebrate"],
        "tags": ["party", "celebration", "dance", "shaadi", "beat"],
    },
    "sukoon": {
        "vibe": "sukoon",
        "label": "Quiet & Peaceful",
        "keywords": ["calm", "peace", "peaceful", "sukoon", "rain", "baarish", "barish", "chai", "mountain", "pahad", "nature", "beach", "lake", "solo", "temple"],
        "tags": ["sukoon", "calm", "peace", "rain", "nature"],
    },
    "heartbreak": {
        "vibe": "heartbreak",
        "label": "Deep & Nostalgic",
        "keywords": ["sad", "miss", "missing", "alone", "lonely", "yaad", "goodbye", "breakup", "emotional", "old memory", "dard"],
        "tags": ["heartbreak", "longing", "memory", "soulful", "ballad"],
    },
    "josh": {
        "vibe": "josh",
        "label": "Hustle & Focus",
        "keywords": ["gym", "workout", "fitness", "run", "running", "study", "grind", "coding", "focus", "josh", "hustle", "work"],
        "tags": ["josh", "focus", "workout", "power", "grit"],
    },
}


def detect_photo_context(caption="", selected_context=""):
    """Extract explicit relationship or occasion intent from chip + user note."""
    ctx_key = str(selected_context or "").strip().lower()
    if ctx_key in CONTEXT_RULES:
        return ctx_key, CONTEXT_RULES[ctx_key]

    text = str(caption or "").lower().strip()
    if not text:
        return None, None

    best_key = None
    best_hits = 0
    for key, rule in CONTEXT_RULES.items():
        hits = sum(1 for kw in rule["keywords"] if kw in text)
        if hits > best_hits:
            best_hits = hits
            best_key = key

    if best_key:
        return best_key, CONTEXT_RULES[best_key]
    return None, None


def _rgb_to_hex(rgb):
    r, g, b = (int(np.clip(round(v), 0, 255)) for v in rgb)
    return f"#{r:02x}{g:02x}{b:02x}"


def _hex_brightness(rgb):
    r, g, b = rgb
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255.0


def _kmeans_palette(pixels, k=5, steps=10):
    if len(pixels) == 0:
        return [{"hex": "#2f2c36", "rgb": [47, 44, 54], "share": 100}]

    stride = max(1, len(pixels) // 1600)
    sample = pixels[::stride].astype(np.float32)

    luma = 0.299 * sample[:, 0] + 0.587 * sample[:, 1] + 0.114 * sample[:, 2]
    order = np.argsort(luma)
    seed_idx = np.linspace(0, len(order) - 1, num=min(k, len(order)), dtype=int)
    centers = sample[order[seed_idx]].copy()

    labels = np.zeros(len(sample), dtype=np.int32)
    for _ in range(steps):
        dists = np.linalg.norm(sample[:, None, :] - centers[None, :, :], axis=2)
        labels = np.argmin(dists, axis=1)
        new_centers = np.zeros_like(centers)
        for ci in range(len(centers)):
            mask = labels == ci
            if np.any(mask):
                new_centers[ci] = sample[mask].mean(axis=0)
            else:
                new_centers[ci] = centers[ci]
        if np.allclose(new_centers, centers, atol=1.0):
            break
        centers = new_centers

    counts = np.bincount(labels, minlength=len(centers))
    total = max(int(counts.sum()), 1)

    palette = []
    for ci in range(len(centers)):
        if counts[ci] == 0:
            continue
        rgb = [int(np.clip(round(v), 0, 255)) for v in centers[ci]]
        palette.append({
            "hex": _rgb_to_hex(rgb),
            "rgb": rgb,
            "share": int(round((counts[ci] / total) * 100))
        })

    palette.sort(key=lambda item: item["share"], reverse=True)
    return palette[:k]


def analyze_photo(image_bytes, caption="", selected_context=""):
    """Analyze photo visuals AND prioritize explicit relationship/occasion context."""
    img = Image.open(io.BytesIO(image_bytes))
    img = ImageOps.exif_transpose(img).convert("RGB")
    img.thumbnail((180, 180), Image.Resampling.LANCZOS)

    arr = np.asarray(img, dtype=np.float32)
    h, w, _ = arr.shape
    pixels = arr.reshape(-1, 3)

    hsv_arr = np.asarray(img.convert("HSV"), dtype=np.float32)
    hue = (hsv_arr[:, :, 0] / 255.0) * 360.0
    sat = hsv_arr[:, :, 1] / 255.0
    val = hsv_arr[:, :, 2] / 255.0

    brightness = float(val.mean())
    saturation = float(sat.mean())
    contrast = float(val.std())
    warmth = float((arr[:, :, 0] - arr[:, :, 2]).mean() / 255.0)

    luma_2d = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]
    gx = np.abs(np.diff(luma_2d, axis=1)).mean() if w > 1 else 0.0
    gy = np.abs(np.diff(luma_2d, axis=0)).mean() if h > 1 else 0.0
    edge_energy = float(np.clip((gx + gy) / 48.0, 0.0, 1.0))

    # Color family shares (strictly saturated hues so skin/indoor beige doesn't trigger romance!)
    vivid = sat > 0.34
    colorful = sat > 0.22
    total_px = max(float(h * w), 1.0)
    crimson_share = float((((hue <= 16) | (hue >= 322)) & vivid).sum() / total_px)
    amber_share = float((((hue > 16) & (hue <= 62)) & colorful).sum() / total_px)
    green_share = float((((hue > 68) & (hue <= 165)) & colorful).sum() / total_px)
    blue_share = float((((hue > 165) & (hue <= 255)) & colorful).sum() / total_px)
    violet_share = float((((hue > 255) & (hue < 322)) & vivid).sum() / total_px)
    bright_spot_share = float(((val > 0.80) & (sat > 0.38)).sum() / total_px)

    top_slice = hsv_arr[: max(h // 3, 1), :, :]
    top_blue = float((
        (top_slice[:, :, 0] / 255.0 * 360.0 > 170) &
        (top_slice[:, :, 0] / 255.0 * 360.0 < 255) &
        (top_slice[:, :, 1] / 255.0 > 0.18)
    ).mean())

    # Balanced unbiased visual mood scoring (NO romantic bias!)
    mood_scores = {
        "happy": 0.45,
        "friendship": 0.45,
        "sukoon": 0.40,
        "victory": 0.35,
        "family": 0.35,
        "josh": 0.35,
        "party": 0.25,
        "heartbreak": 0.25,
        "romantic": 0.20,
    }

    # Only strong visual signals nudge raw photo mood
    if brightness > 0.56 and edge_energy > 0.34:
        # Busy well-lit indoor/group photos feel celebratory/social, NOT romantic!
        mood_scores["friendship"] += 2.1
        mood_scores["happy"] += 1.9
        mood_scores["victory"] += 1.2
    if brightness > 0.62 and saturation > 0.28:
        mood_scores["happy"] += 1.6
    if green_share > 0.22:
        mood_scores["sukoon"] += 2.8
    if blue_share > 0.24 and brightness < 0.48:
        mood_scores["heartbreak"] += 2.1
        mood_scores["sukoon"] += 1.1
    if violet_share > 0.14 or (brightness < 0.42 and bright_spot_share > 0.08):
        mood_scores["party"] += 3.2
    if contrast > 0.28 and edge_energy > 0.44:
        mood_scores["josh"] += 1.6
        mood_scores["victory"] += 1.3
    if crimson_share > 0.20 and brightness < 0.58 and edge_energy < 0.34:
        # Only deep rose/dim calm photos gently nudge romantic
        mood_scores["romantic"] += 1.8
    if saturation < 0.20 and brightness < 0.42:
        mood_scores["heartbreak"] += 1.4
        mood_scores["sukoon"] += 0.9

    # Honest visual tone description
    if violet_share > 0.14 or (brightness < 0.40 and bright_spot_share > 0.08):
        visual_tone = "Night Lights & Energetic Frame"
        visual_tags = ["party", "night", "energy", "celebration"]
    elif green_share > 0.22:
        visual_tone = "Fresh Green & Outdoor Calm"
        visual_tags = ["sukoon", "nature", "calm", "peaceful"]
    elif blue_share > 0.24 and brightness < 0.48:
        visual_tone = "Cool Dusk & Quiet Frame"
        visual_tags = ["quiet", "soulful", "rain", "evening"]
    elif top_blue > 0.30 and brightness > 0.52:
        visual_tone = "Bright Open-Air Daylight"
        visual_tags = ["happy", "daylight", "friends", "freedom"]
    elif brightness > 0.54 and edge_energy > 0.34:
        visual_tone = "Lively Group / Event Frame"
        visual_tags = ["friends", "celebration", "happy", "memories"]
    elif crimson_share > 0.20 and brightness < 0.58:
        visual_tone = "Warm Deep-Toned Frame"
        visual_tags = ["warm", "evening", "melodic"]
    elif saturation < 0.22:
        visual_tone = "Muted Nostalgic Film Tone"
        visual_tags = ["classic", "nostalgia", "memories", "evergreen"]
    elif contrast > 0.29 and edge_energy > 0.42:
        visual_tone = "Sharp High-Energy Frame"
        visual_tags = ["josh", "victory", "focus", "drive"]
    else:
        visual_tone = "Warm Candid Memory"
        visual_tags = ["memories", "happy", "warm"]

    # Explicit user context / relationship ALWAYS takes priority!
    ctx_key, ctx_rule = detect_photo_context(caption, selected_context)
    context_matched = ctx_rule is not None

    if ctx_rule:
        dominant_vibe = ctx_rule["vibe"]
        mood_scores[dominant_vibe] += 8.0
        scene_label = ctx_rule["label"]
        scene_tags = list(dict.fromkeys(ctx_rule["tags"] + visual_tags))[:6]
        semantic_query = " ".join([dominant_vibe] * 3 + ctx_rule["tags"] * 2 + visual_tags[:2])
        confidence = 95
    else:
        ranked = sorted(mood_scores.items(), key=lambda x: x[1], reverse=True)
        dominant_vibe = ranked[0][0]
        total_m = sum(mood_scores.values()) or 1.0
        confidence = min(90, max(72, int(round(62 + (ranked[0][1] / total_m) * 78))))
        scene_label = visual_tone
        scene_tags = list(dict.fromkeys(visual_tags))[:5]
        semantic_query = " ".join([dominant_vibe] * 2 + visual_tags)

    lighting_label = (
        "Bright" if brightness > 0.64 else
        "Balanced" if brightness > 0.45 else
        "Dim" if brightness > 0.28 else
        "Low Light"
    )
    temp_label = (
        "Warm" if warmth > 0.06 else
        "Soft Warm" if warmth > 0.015 else
        "Neutral" if warmth > -0.04 else
        "Cool"
    )
    vibrancy_label = (
        "Vivid" if saturation > 0.48 else
        "Rich" if saturation > 0.30 else
        "Soft" if saturation > 0.17 else
        "Muted"
    )
    energy_label = (
        "High" if edge_energy > 0.46 else
        "Balanced" if edge_energy > 0.28 else
        "Calm"
    )

    palette = _kmeans_palette(pixels, k=5)
    accent_candidate = max(
        palette,
        key=lambda item: (
            (max(item["rgb"]) - min(item["rgb"])) / 255.0
            * (0.5 + 0.5 * item["share"] / 100.0)
        )
    )
    accent_hex = accent_candidate["hex"]
    if _hex_brightness(accent_candidate["rgb"]) < 0.34:
        accent_hex = _rgb_to_hex([min(255, int(v + 85)) for v in accent_candidate["rgb"]])

    return {
        "vibe": dominant_vibe,
        "context_key": ctx_key,
        "context_matched": context_matched,
        "visual_tone": visual_tone,
        "confidence": confidence,
        "scene": scene_label,
        "scene_tags": scene_tags,
        "semantic_query": semantic_query,
        "mood_scores": {k: round(v, 2) for k, v in mood_scores.items()},
        "palette": palette,
        "accent_hex": accent_hex,
        "atmosphere": {
            "lighting": lighting_label,
            "temperature": temp_label,
            "vibrancy": vibrancy_label,
            "energy": energy_label,
            "brightness_pct": int(round(brightness * 100)),
            "saturation_pct": int(round(saturation * 100)),
            "energy_pct": int(round(edge_energy * 100)),
            "contrast_pct": int(round(min(1.0, contrast * 2.5) * 100)),
        }
    }
