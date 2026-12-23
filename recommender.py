"""
Dhun Content-Based Music Recommendation Engine.

Uses a pure-Python TF-IDF vectorizer + Cosine Similarity over song metadata
(mood, era, decade, artist, movie, tags, poetic description) with Hinglish/English
query expansion so users get accurate recommendations without heavy ML installs.
"""

from collections import Counter
import math
import re

TOKEN_RE = re.compile(r"[a-z0-9']+")

STOPWORDS = {
    "a", "an", "the", "is", "are", "was", "were", "be", "to", "of", "in", "on",
    "at", "for", "with", "and", "or", "but", "this", "that", "it", "me", "my",
    "i", "you", "your", "we", "our", "want", "need", "play", "give", "show",
    "some", "good", "song", "songs", "music", "track", "tracks", "hindi",
    "bollywood", "sunna", "suna", "sunao", "chahiye", "mujhe", "hai", "hain",
    "aur", "ke", "ki", "ka", "ko", "mein", "me", "ho", "raha", "rahi", "aaj",
    "bahut", "thoda", "please", "kar", "karo", "wala", "wale", "wali"
}

# Maps English + Hinglish natural language words to semantic catalog concepts
SYNONYM_EXPANSION = {
    "love": ["romantic", "love", "duet", "devotion", "affection", "warm"],
    "romantic": ["romantic", "love", "duet", "tender", "warm", "sweet"],
    "pyaar": ["romantic", "love", "devotion", "heartfelt"],
    "pyar": ["romantic", "love", "devotion", "heartfelt"],
    "ishq": ["romantic", "love", "sufi", "devotion"],
    "mohabbat": ["romantic", "love", "eternal", "duet"],
    "crush": ["romantic", "sweet", "playful", "first", "love"],
    "date": ["romantic", "intimate", "warm", "glow"],
    "rain": ["monsoon", "rain", "rainy", "sukoon", "peace", "sawan", "calm"],
    "rainy": ["monsoon", "rain", "rainy", "sukoon", "peace", "sawan", "calm"],
    "baarish": ["monsoon", "rain", "rainy", "sukoon", "peace", "sawan", "calm"],
    "barish": ["monsoon", "rain", "rainy", "sukoon", "peace", "sawan", "calm"],
    "barsaat": ["monsoon", "rain", "rainy", "sukoon", "peace", "sawan", "calm"],
    "kharab": ["heartbreak", "sad", "ache", "ballad", "healing", "soulful", "comfort"],
    "kharaab": ["heartbreak", "sad", "ache", "ballad", "healing", "soulful", "comfort"],
    "bura": ["heartbreak", "sad", "ache", "ballad", "healing", "soulful"],
    "udaas": ["heartbreak", "sad", "lonely", "ballad", "quiet"],
    "monsoon": ["monsoon", "rain", "rainy", "sukoon", "calm"],
    "peace": ["sukoon", "calm", "peace", "peaceful", "stillness", "serene"],
    "peaceful": ["sukoon", "calm", "peace", "peaceful", "stillness", "soft"],
    "calm": ["sukoon", "calm", "peace", "soft", "gentle", "quiet"],
    "sukoon": ["sukoon", "calm", "peace", "sufi", "soft", "stillness"],
    "chill": ["sukoon", "calm", "acoustic", "indie", "soft", "breezy"],
    "chai": ["sukoon", "calm", "rainy", "evening", "warm", "acoustic"],
    "night": ["night", "late", "midnight", "quiet", "stars", "drive"],
    "raat": ["night", "late", "midnight", "quiet", "romantic", "sukoon"],
    "drive": ["highway", "drive", "ride", "breeze", "road", "freedom"],
    "sad": ["heartbreak", "ache", "pain", "goodbye", "ballad", "tears", "longing"],
    "heartbreak": ["heartbreak", "loss", "goodbye", "ache", "longing", "incomplete"],
    "breakup": ["heartbreak", "loss", "goodbye", "ache", "pain"],
    "lonely": ["heartbreak", "solitude", "alone", "empty", "longing", "quiet"],
    "akela": ["heartbreak", "solitude", "alone", "longing", "quiet"],
    "yaad": ["heartbreak", "memory", "memories", "missing", "nostalgia", "longing"],
    "dard": ["heartbreak", "pain", "ache", "loss", "ballad"],
    "dukh": ["heartbreak", "pain", "ache", "sad"],
    "happy": ["happy", "joy", "smile", "bright", "sunshine", "cheerful", "feel-good"],
    "khush": ["happy", "joy", "smile", "cheerful", "bright"],
    "khushi": ["happy", "joy", "smile", "celebration"],
    "smile": ["happy", "joy", "smile", "sweet", "warm"],
    "gym": ["josh", "workout", "fire", "drums", "power", "grit", "champion"],
    "workout": ["josh", "workout", "fire", "drums", "power", "energy"],
    "motivation": ["josh", "motivation", "focus", "grit", "rise", "purpose", "dream"],
    "motivated": ["josh", "focus", "grit", "purpose", "strength", "confidence"],
    "josh": ["josh", "fire", "anthem", "power", "grit", "champion"],
    "focus": ["josh", "focus", "drive", "determination", "purpose"],
    "party": ["party", "dance", "beat", "club", "floor", "hype", "bass"],
    "dance": ["party", "dance", "groove", "floor", "celebration", "beat"],
    "naach": ["party", "dance", "groove", "celebration", "shaadi"],
    "shaadi": ["party", "shaadi", "celebration", "dance", "festive", "dhol"],
    "wedding": ["party", "shaadi", "celebration", "dance", "festive"],
    "friends": ["happy", "party", "friends", "freedom", "laughter", "road"],
    "90s": ["classic", "1990s", "90s", "nostalgia", "kumar", "sanu", "udit"],
    "80s": ["evergreen", "1980s", "80s", "retro", "ghazal", "kishore"],
    "70s": ["evergreen", "1970s", "70s", "retro", "kishore", "rafi"],
    "60s": ["evergreen", "1960s", "60s", "vintage", "golden", "lata", "rafi"],
    "2000s": ["classic", "2000s", "kk", "sonu", "atif", "shaan", "rahman"],
    "old": ["evergreen", "retro", "vintage", "golden", "classic"],
    "purane": ["evergreen", "retro", "vintage", "golden", "classic"],
    "retro": ["evergreen", "retro", "vintage", "golden", "classic"],
    "classic": ["classic", "90s", "2000s", "nostalgia", "timeless"],
    "modern": ["modern", "2010s", "2020s", "arijit", "jubin", "pritam"],
    "latest": ["modern", "2020s", "trending", "arijit", "shilpa"],
    "new": ["modern", "2020s", "trending"],
    "sufi": ["sufi", "sukoon", "devotion", "rahman", "rahat"],
    "ghazal": ["ghazal", "evergreen", "jagjit", "poetry", "calm"],
    "win": ["victory", "win", "winning", "champion", "triumph", "pride", "anthem", "achievement"],
    "winning": ["victory", "win", "winning", "champion", "triumph", "pride", "achievement"],
    "won": ["victory", "win", "winning", "champion", "triumph", "pride", "achievement"],
    "jeet": ["victory", "win", "champion", "pride", "anthem", "fateh"],
    "jeeta": ["victory", "win", "champion", "pride", "anthem", "fateh"],
    "jeeti": ["victory", "win", "champion", "pride", "anthem", "fateh"],
    "hackathon": ["victory", "hackathon", "champion", "teamwork", "win", "achievement", "focus", "fire"],
    "award": ["victory", "achievement", "champion", "pride", "applause", "win"],
    "trophy": ["victory", "achievement", "champion", "pride", "win"],
    "certificate": ["victory", "achievement", "win", "pride", "dream"],
    "competition": ["victory", "hackathon", "fire", "champion", "win"],
    "success": ["victory", "achievement", "win", "dream", "goal"],
    "proud": ["victory", "pride", "family", "achievement", "champion"],
    "friend": ["friendship", "dosti", "yaar", "yaari", "friends", "memories", "squad"],
    "friends": ["friendship", "dosti", "yaar", "yaari", "friends", "squad", "college"],
    "dost": ["friendship", "dosti", "yaar", "yaari", "friends", "bond"],
    "dosti": ["friendship", "dosti", "yaar", "yaari", "friends", "bond"],
    "yaar": ["friendship", "dosti", "yaar", "yaari", "friends"],
    "bestie": ["friendship", "dosti", "yaar", "friends", "memories"],
    "workshop": ["friendship", "college", "teamwork", "memories", "projects", "squad"],
    "college": ["friendship", "college", "hostel", "memories", "sunshine", "squad"],
    "trip": ["friendship", "road", "travel", "adventure", "wanderlust", "memories"],
    "bhai": ["family", "bhai", "behen", "sibling", "brother", "bond", "childhood"],
    "brother": ["family", "bhai", "behen", "sibling", "brother", "bond"],
    "behen": ["family", "bhai", "behen", "sibling", "sister", "bond"],
    "sister": ["family", "bhai", "behen", "sibling", "sister", "bond"],
    "didi": ["family", "bhai", "behen", "sibling", "sister", "bond"],
    "papa": ["family", "papa", "father", "dad", "pride", "blessing"],
    "dad": ["family", "papa", "father", "dad", "pride"],
    "father": ["family", "papa", "father", "dad", "pride"],
    "pitaji": ["family", "papa", "father", "dad", "pride"],
    "maa": ["family", "maa", "mother", "mom", "home", "warmth", "comfort"],
    "mom": ["family", "maa", "mother", "mom", "home", "warmth"],
    "mother": ["family", "maa", "mother", "mom", "home", "warmth"],
    "mummy": ["family", "maa", "mother", "mom", "home", "warmth"],
    "family": ["family", "ghar", "home", "laughter", "warmth", "together"],
    "ghar": ["family", "ghar", "home", "warmth", "together"],
    "parents": ["family", "papa", "maa", "home", "blessing"],
    "bachpan": ["family", "childhood", "nostalgia", "sibling"],
}


def decade_for_year(year):
    try:
        y = int(year)
    except (TypeError, ValueError):
        return "2010s"
    if y < 1970:
        return "1960s"
    if y < 1980:
        return "1970s"
    if y < 1990:
        return "1980s"
    if y < 2000:
        return "1990s"
    if y < 2010:
        return "2000s"
    if y < 2020:
        return "2010s"
    return "2020s"


# Devanagari Hindi -> Roman/Semantic concept mapping (handles hi-IN voice input!)
DEVANAGARI_MAP = {
    "बारिश": "baarish rain monsoon sukoon",
    "बरसात": "baarish rain monsoon sukoon",
    "बरस": "baarish rain monsoon",
    "भीग": "baarish rain monsoon",
    "सावन": "sawan rain monsoon sukoon",
    "पानी": "rain monsoon",
    "मूड खराब": "mood kharab sad heartbreak soulful",
    "मूड ऑफ": "mood kharab sad heartbreak soulful",
    "मूड अच्छा नहीं": "mood kharab sad heartbreak soulful",
    "खराब": "kharab sad heartbreak",
    "उदास": "sad heartbreak lonely",
    "अकेला": "lonely alone heartbreak",
    "अकेले": "lonely alone heartbreak",
    "अकेली": "lonely alone heartbreak",
    "दुख": "sad heartbreak pain",
    "दर्द": "pain heartbreak soulful",
    "याद": "missing memory heartbreak",
    "रोना": "sad heartbreak emotional",
    "रो रही": "sad heartbreak emotional",
    "रो रहा": "sad heartbreak emotional",
    "दिल टूट": "heartbreak sad pain",
    "टूट": "heartbreak sad",
    "प्यार": "pyaar romantic love",
    "इश्क": "ishq romantic love sufi",
    "मोहब्बत": "mohabbat romantic love",
    "रोमांटिक": "romantic love duet",
    "लव": "romantic love",
    "सुकून": "sukoon calm peace",
    "शांति": "peace calm sukoon",
    "शांत": "peace calm sukoon",
    "चाय": "chai sukoon rain evening",
    "रात": "night late midnight",
    "नींद": "calm night soft sukoon",
    "थक": "calm sukoon soft",
    "खुश": "happy joy smile",
    "खुशी": "happy joy smile",
    "अच्छा लग": "happy feel-good smile",
    "मस्त": "happy party fun",
    "डांस": "dance party beat",
    "नाच": "dance party beat",
    "पार्टी": "party dance celebration",
    "शादी": "shaadi wedding party dance",
    "दोस्त": "friend dosti friendship",
    "दोस्ती": "dosti friendship friends",
    "यार": "yaar friendship dosti",
    "यारी": "yaari friendship dosti",
    "कॉलेज": "college friendship memories",
    "पापा": "papa father family pride",
    "पिता": "papa father family pride",
    "माँ": "maa mother family warmth",
    "मां": "maa mother family warmth",
    "मम्मी": "maa mother family warmth",
    "भाई": "bhai brother sibling family",
    "बहन": "behen sister sibling family",
    "परिवार": "family home warmth",
    "घर": "family home warmth",
    "जीत": "victory win champion pride",
    "जीता": "victory win champion pride",
    "जीती": "victory win champion pride",
    "जिम": "gym workout josh",
    "मेहनत": "josh motivation focus",
    "जोश": "josh motivation power",
    "पुराने": "old evergreen retro 70s 80s",
    "पुरानी": "old evergreen retro 70s 80s",
    "नब्बे": "90s classic nostalgia",
    "सॉन्ग": "",
    "गाने": "",
    "गाना": "",
    "सुनाओ": "",
    "सुनना": "",
    "आज": "",
    "मेरा": "",
    "मेरी": "",
    "हो रही है": "",
    "है": "",
}

PHRASE_MAP = {
    "mood kharab": "sad heartbreak lonely soulful",
    "mood kharaab": "sad heartbreak lonely soulful",
    "mood off": "sad heartbreak lonely soulful",
    "not feeling good": "sad heartbreak soulful",
    "feeling low": "sad heartbreak soulful",
    "bad mood": "sad heartbreak soulful",
    "dil kharab": "sad heartbreak soulful",
    "mann kharab": "sad heartbreak soulful",
    "man kharab": "sad heartbreak soulful",
    "aaj baarish": "baarish rain monsoon sukoon",
    "aaj barish": "baarish rain monsoon sukoon",
    "rainy day": "baarish rain monsoon sukoon",
    "long drive": "drive highway romantic sukoon",
}


def normalize_hinglish(text):
    t = str(text or "").lower()
    for src, dst in DEVANAGARI_MAP.items():
        if src in t:
            t = t.replace(src, f" {dst} ")
    for phrase, dst in PHRASE_MAP.items():
        if phrase in t:
            t = t.replace(phrase, f" {dst} ")
    return t


def tokenize(text, expand=False):
    normalized = normalize_hinglish(text)
    raw_tokens = TOKEN_RE.findall(normalized)
    tokens = []
    for tok in raw_tokens:
        if tok in STOPWORDS and tok not in SYNONYM_EXPANSION:
            continue
        if len(tok) <= 1 and not tok.isdigit():
            continue
        tokens.append(tok)
        if expand and tok in SYNONYM_EXPANSION:
            tokens.extend(SYNONYM_EXPANSION[tok])
    return tokens


def song_key(song):
    return f"{song.get('title', '').strip().lower()}::{song.get('artist', '').strip().lower()}"


class MusicRecommender:
    """Pure-Python TF-IDF + Cosine Similarity recommender for Hindi songs."""

    def __init__(self, songs_by_vibe):
        self.songs = []
        self.idf = {}
        self.vectors = []
        self.index_by_key = {}
        self.fit(songs_by_vibe)

    def _build_document(self, vibe, song):
        decade = decade_for_year(song.get("year"))
        parts = [
            f"{vibe} {vibe} {vibe}",
            f"{song.get('era', '')} {song.get('era', '')}",
            f"{decade} {decade}",
            f"{song.get('tag', '')} {song.get('tag', '')}",
            song.get("note", ""),
            song.get("artist", ""),
            song.get("movie", ""),
            song.get("title", ""),
        ]
        return " ".join(parts)

    def fit(self, songs_by_vibe):
        self.songs = []
        self.index_by_key = {}
        doc_tokens = []
        df = Counter()

        for vibe, tracks in songs_by_vibe.items():
            for song in tracks:
                enriched = dict(song)
                enriched["vibe"] = vibe
                enriched["decade"] = decade_for_year(song.get("year"))
                enriched["key"] = song_key(song)
                idx = len(self.songs)
                self.songs.append(enriched)
                self.index_by_key[enriched["key"]] = idx

                toks = tokenize(self._build_document(vibe, enriched), expand=True)
                doc_tokens.append(toks)
                for unique_tok in set(toks):
                    df[unique_tok] += 1

        n_docs = max(len(self.songs), 1)
        self.idf = {
            tok: math.log((1 + n_docs) / (1 + count)) + 1.0
            for tok, count in df.items()
        }
        self.vectors = [self._tfidf_vector(toks) for toks in doc_tokens]

    def _tfidf_vector(self, tokens):
        if not tokens:
            return {}
        tf = Counter(tokens)
        vec = {}
        norm_sq = 0.0
        for tok, count in tf.items():
            weight = (1.0 + math.log(count)) * self.idf.get(tok, 1.0)
            vec[tok] = weight
            norm_sq += weight * weight
        norm = math.sqrt(norm_sq)
        if norm > 0:
            for tok in vec:
                vec[tok] /= norm
        return vec

    @staticmethod
    def _cosine(vec_a, vec_b):
        if not vec_a or not vec_b:
            return 0.0
        if len(vec_a) > len(vec_b):
            vec_a, vec_b = vec_b, vec_a
        return sum(val * vec_b.get(tok, 0.0) for tok, val in vec_a.items())

    @staticmethod
    def _format_score(raw_sim, rank_floor=72):
        # Map cosine similarity [0, 1] into an intuitive UI match percentage
        pct = int(round(rank_floor + min(0.95, raw_sim) * 26))
        return max(rank_floor, min(98, pct))

    def detect_era_and_decade(self, query):
        q = str(query or "").lower()
        decade = None
        for d, hints in [
            ("1960s", ["1960", "60s", "60's"]),
            ("1970s", ["1970", "70s", "70's"]),
            ("1980s", ["1980", "80s", "80's"]),
            ("1990s", ["1990", "90s", "90's"]),
            ("2000s", ["2000", "2000s"]),
            ("2010s", ["2010", "2010s"]),
            ("2020s", ["2020", "2020s", "latest", "new", "trending"]),
        ]:
            if any(h in q for h in hints):
                decade = d
                break

        era = None
        if any(w in q for w in ["evergreen", "old", "purane", "retro", "vintage", "golden", "60s", "70s", "80s"]):
            era = "evergreen"
        elif any(w in q for w in ["90s", "1990", "2000s", "classic", "nostalg"]):
            era = "classic"
        elif any(w in q for w in ["modern", "latest", "new", "2010s", "2020s", "arijit", "trending"]):
            era = "modern"
        return era, decade

    def search_by_query(self, query, limit=9, vibe_hint=None):
        query_tokens = tokenize(query, expand=True)
        era_pref, decade_pref = self.detect_era_and_decade(query)

        q_vec = self._tfidf_vector(query_tokens)
        scored = []
        vibe_totals = Counter()

        for song, s_vec in zip(self.songs, self.vectors):
            sim = self._cosine(q_vec, s_vec)
            if vibe_hint and song["vibe"] == vibe_hint:
                sim += 0.22
            if era_pref and song["era"] == era_pref:
                sim += 0.14
            if decade_pref and song["decade"] == decade_pref:
                sim += 0.16
            if sim > 0:
                vibe_totals[song["vibe"]] += sim
            scored.append((sim, song))

        scored.sort(key=lambda item: item[0], reverse=True)
        top_vibe = vibe_hint or (vibe_totals.most_common(1)[0][0] if vibe_totals else "romantic")

        results = []
        for sim, song in scored[:limit]:
            entry = dict(song)
            entry["similarity"] = round(sim, 3)
            entry["match_pct"] = self._format_score(sim, rank_floor=76 if sim > 0.12 else 70)
            results.append(entry)

        return {
            "vibe": top_vibe,
            "era": era_pref or "mixed",
            "decade": decade_pref,
            "vibe_scores": {k: round(v, 3) for k, v in vibe_totals.items()},
            "songs": results,
        }

    def similar_songs(self, title, artist="", limit=6):
        target_key = f"{str(title).strip().lower()}::{str(artist).strip().lower()}"
        idx = self.index_by_key.get(target_key)

        if idx is None:
            # Fuzzy fallback: match by title only
            t_low = str(title).strip().lower()
            for i, song in enumerate(self.songs):
                if song["title"].strip().lower() == t_low:
                    idx = i
                    break

        if idx is None:
            return self.search_by_query(f"{title} {artist}", limit=limit)["songs"]

        target_vec = self.vectors[idx]
        target_song = self.songs[idx]
        scored = []
        for i, (song, s_vec) in enumerate(zip(self.songs, self.vectors)):
            if i == idx:
                continue
            sim = self._cosine(target_vec, s_vec)
            if song["vibe"] == target_song["vibe"]:
                sim += 0.08
            scored.append((sim, song))

        scored.sort(key=lambda item: item[0], reverse=True)
        results = []
        for sim, song in scored[:limit]:
            entry = dict(song)
            entry["similarity"] = round(sim, 3)
            entry["match_pct"] = self._format_score(sim, rank_floor=74)
            results.append(entry)
        return results

    def personalized_for_user(self, liked_songs, limit=8):
        """Build a user-profile centroid vector from liked songs & rank unseen matches."""
        liked_keys = set()
        centroid = Counter()
        count = 0

        for item in liked_songs or []:
            key = song_key(item)
            liked_keys.add(key)
            idx = self.index_by_key.get(key)
            if idx is None:
                t_low = str(item.get("title", "")).strip().lower()
                for i, s in enumerate(self.songs):
                    if s["title"].strip().lower() == t_low:
                        idx = i
                        liked_keys.add(s["key"])
                        break
            if idx is not None:
                for tok, weight in self.vectors[idx].items():
                    centroid[tok] += weight
                count += 1

        if count == 0:
            # Cold-start: curated romantic + sukoon highlights
            picks = [s for s in self.songs if s["vibe"] in ("romantic", "sukoon")][:limit]
            out = []
            for s in picks:
                entry = dict(s)
                entry["match_pct"] = 92
                out.append(entry)
            return out

        # Normalize centroid
        norm = math.sqrt(sum(v * v for v in centroid.values()))
        profile_vec = {k: v / norm for k, v in centroid.items()} if norm > 0 else {}

        scored = []
        for song, s_vec in zip(self.songs, self.vectors):
            if song["key"] in liked_keys:
                continue
            sim = self._cosine(profile_vec, s_vec)
            scored.append((sim, song))

        scored.sort(key=lambda item: item[0], reverse=True)
        results = []
        for sim, song in scored[:limit]:
            entry = dict(song)
            entry["similarity"] = round(sim, 3)
            entry["match_pct"] = self._format_score(sim, rank_floor=78)
            results.append(entry)
        return results
