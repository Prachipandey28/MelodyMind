/* ============================================================
   Dhun — Complete Client Engine
   AI Companion · Voice · 3D Vinyl · Global Player · Time Machine
   Wrapped · Share Cards · Playlists · Cosine Similarity
   ============================================================ */

document.addEventListener("DOMContentLoaded", () => {
    const DATA = window.DHUN_DATA || {
        questions: [],
        vibeMeta: {},
        eraLabels: {},
        decadeMeta: [],
        songsByVibe: {}
    };

    const LIKED_KEY = "dhun_liked_songs";
    const SESSIONS_KEY = "dhun_recent_sessions";
    const PLAYLISTS_KEY = "dhun_custom_playlists";
    const PLAY_LOG_KEY = "dhun_play_log";
    const TOTAL_STEPS = DATA.questions.length + 1;

    const state = {
        activeView: "discover",
        stepIndex: 0,
        answers: {},
        note: "",
        currentResult: null,
        libVibe: "romantic",
        libEra: "all",
        libQuery: "",
        activeDecade: "1990s",
        heroSong: DATA.songsByVibe.romantic?.[0] || null,
        queue: [],
        queueIndex: -1,
        currentSong: null,
        artworkCache: new Map(),
        pickerSong: null
    };

    const audio = new Audio();
    audio.preload = "none";

    // --------------------------------------------------------
    // Utilities & Persistence
    // --------------------------------------------------------
    function escapeHtml(val) {
        return String(val ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    }

    function songId(song) {
        return `${String(song.title || "").trim()}::${String(song.artist || "").trim()}`.toLowerCase();
    }

    function platformUrls(song) {
        const qBase = encodeURIComponent(`${song.title} ${song.artist}`);
        const qYt = encodeURIComponent(`${song.title} ${song.artist} Hindi song`);
        return {
            youtube: `https://www.youtube.com/results?search_query=${qYt}`,
            spotify: `https://open.spotify.com/search/${qBase}`,
            apple: `https://music.apple.com/us/search?term=${qBase}`
        };
    }

    function loadJson(key, fallback) {
        try {
            const parsed = JSON.parse(localStorage.getItem(key) || "null");
            return parsed ?? fallback;
        } catch {
            return fallback;
        }
    }

    function saveJson(key, value) {
        localStorage.setItem(key, JSON.stringify(value));
    }

    function getLikedSongs() { return loadJson(LIKED_KEY, []); }
    function getSessions() { return loadJson(SESSIONS_KEY, []); }
    function getPlaylists() { return loadJson(PLAYLISTS_KEY, []); }
    function getPlayLog() { return loadJson(PLAY_LOG_KEY, []); }

    function isLiked(song) {
        const id = songId(song);
        return getLikedSongs().some(s => songId(s) === id);
    }

    function toggleLike(song) {
        const list = getLikedSongs();
        const id = songId(song);
        const idx = list.findIndex(s => songId(s) === id);
        if (idx >= 0) {
            list.splice(idx, 1);
        } else {
            list.unshift({ ...song, savedAt: Date.now() });
        }
        saveJson(LIKED_KEY, list);
        updateSavedBadge();
        refreshHeartIcons(id);
        renderPlaylistsView();
        loadForYou();
    }

    function refreshHeartIcons(targetId) {
        const likedNow = getLikedSongs().some(s => songId(s) === targetId);
        document.querySelectorAll(`[data-like-id="${CSS.escape(targetId)}"]`).forEach(btn => {
            btn.classList.toggle("liked", likedNow);
            btn.setAttribute("aria-pressed", String(likedNow));
            const icon = btn.querySelector("i");
            if (icon) icon.className = likedNow ? "fa-solid fa-heart" : "fa-regular fa-heart";
        });
        if (state.currentSong && songId(state.currentSong) === targetId) {
            const fpLike = document.getElementById("fp-like-btn");
            if (fpLike) {
                fpLike.classList.toggle("liked", likedNow);
                fpLike.innerHTML = `<i class="${likedNow ? "fa-solid" : "fa-regular"} fa-heart"></i>`;
            }
        }
    }

    function logPlay(song) {
        const log = getPlayLog();
        log.unshift({
            title: song.title,
            artist: song.artist,
            vibe: song.vibe || document.body.getAttribute("data-vibe") || "romantic",
            era: song.era || "modern",
            timestamp: Date.now()
        });
        saveJson(PLAY_LOG_KEY, log.slice(0, 120));
    }

    function recordSession(result, queryNote = "") {
        const sessions = getSessions();
        sessions.unshift({
            vibe: result.vibe,
            label: result.label,
            era: result.era,
            eraLabel: result.era_label,
            topSong: result.featured?.title || "",
            note: queryNote.trim(),
            timestamp: Date.now()
        });
        saveJson(SESSIONS_KEY, sessions.slice(0, 14));
        updateSavedBadge();
    }

    function updateSavedBadge() {
        const badge = document.getElementById("saved-count-badge");
        const count = getLikedSongs().length + getPlaylists().length;
        if (badge) badge.textContent = String(count);
    }

    function setThemeVibe(vibe) {
        document.body.setAttribute("data-era-skin", "default");
        if (DATA.vibeMeta[vibe]) {
            document.body.setAttribute("data-vibe", vibe);
        }
    }

    function formatTime(sec) {
        if (!Number.isFinite(sec) || sec < 0) return "0:00";
        const m = Math.floor(sec / 60);
        const s = Math.floor(sec % 60);
        return `${m}:${String(s).padStart(2, "0")}`;
    }

    // Smart Original Artwork + Preview Lookup (avoids lofi/remix/cover albums)
    const JUNK_WORDS = ["lofi", "lo-fi", "slowed", "reverb", "remix", "mashup", "karaoke", "instrumental", "cover", "tribute", "dj ", "trap", "8d ", "sped up", "ringtone", "acoustic version", "live at"];

    function scoreItunesHit(hit, song) {
        const track = String(hit.trackName || "").toLowerCase();
        const album = String(hit.collectionName || "").toLowerCase();
        const artist = String(hit.artistName || "").toLowerCase();
        const targetTitle = String(song.title || "").toLowerCase();
        const targetMovie = String(song.movie || "").toLowerCase();
        const targetPrimaryArtist = String(song.artist || "").split(",")[0].trim().toLowerCase();

        let score = 0;
        if (track === targetTitle) score += 20;
        else if (track.includes(targetTitle)) score += 12;

        if (targetPrimaryArtist && artist.includes(targetPrimaryArtist)) score += 12;
        if (targetMovie && album.includes(targetMovie)) score += 18;
        if (song.year && String(hit.releaseDate || "").startsWith(String(song.year))) score += 6;

        // Heavily penalize lofi/remix/karaoke compilation covers
        for (const bad of JUNK_WORDS) {
            if (track.includes(bad) || album.includes(bad)) score -= 28;
        }
        if (hit.previewUrl) score += 4;
        return score;
    }

    async function fetchTrackMedia(song) {
        const id = songId(song);
        if (state.artworkCache.has(id)) return state.artworkCache.get(id);
        try {
            const term = encodeURIComponent(`${song.title} ${song.movie || ""} ${String(song.artist || "").split(",")[0]}`.trim());
            const res = await fetch(`https://itunes.apple.com/search?term=${term}&media=music&entity=song&country=IN&limit=10`);
            if (!res.ok) throw new Error("lookup failed");
            const data = await res.json();
            const results = Array.isArray(data.results) ? data.results : [];
            let best = null;
            let bestScore = -999;
            for (const candidate of results) {
                const s = scoreItunesHit(candidate, song);
                if (s > bestScore) {
                    bestScore = s;
                    best = candidate;
                }
            }
            const info = best ? {
                artwork: (best.artworkUrl100 || "").replace("100x100", "600x600"),
                previewUrl: best.previewUrl || null
            } : { artwork: null, previewUrl: null };
            state.artworkCache.set(id, info);
            return info;
        } catch {
            const fallback = { artwork: null, previewUrl: null };
            state.artworkCache.set(id, fallback);
            return fallback;
        }
    }

    function hydrateArtwork(imgEl, song) {
        if (!imgEl || !song) return;
        const expectedId = songId(song);
        imgEl.setAttribute("data-expected-id", expectedId);
        fetchTrackMedia(song).then(media => {
            if (imgEl.getAttribute("data-expected-id") !== expectedId) return;
            if (media.artwork) {
                imgEl.src = media.artwork;
                imgEl.classList.remove("hidden");
            }
        });
    }

    // --------------------------------------------------------
    // Modals Helper
    // --------------------------------------------------------
    function openModal(id) {
        document.getElementById(id)?.classList.remove("hidden");
    }
    function closeModal(id) {
        document.getElementById(id)?.classList.add("hidden");
    }

    document.querySelectorAll("[data-close-modal]").forEach(btn => {
        btn.addEventListener("click", () => closeModal(btn.getAttribute("data-close-modal")));
    });
    document.querySelectorAll(".modal-backdrop").forEach(backdrop => {
        backdrop.addEventListener("click", (e) => {
            if (e.target === backdrop) backdrop.classList.add("hidden");
        });
    });

    // --------------------------------------------------------
    // Navigation
    // --------------------------------------------------------
    function switchView(viewName) {
        state.activeView = viewName;
        document.querySelectorAll(".view-section").forEach(sec => {
            sec.classList.toggle("active", sec.id === `view-${viewName}`);
        });
        document.querySelectorAll(".nav-item").forEach(item => {
            item.classList.toggle("active", item.getAttribute("data-nav") === viewName);
        });

        if (viewName === "timeline") {
            loadTimeline(state.activeDecade);
        } else {
            document.body.setAttribute("data-era-skin", "default");
        }
        if (viewName === "library") renderLibrary();
        if (viewName === "wrapped") renderWrapped();
        if (viewName === "playlists") renderPlaylistsView();
        if (viewName === "letter") loadSavedLetters();

        window.scrollTo({ top: 0, behavior: "smooth" });
    }

    document.querySelectorAll("[data-nav]").forEach(btn => {
        btn.addEventListener("click", () => {
            const target = btn.getAttribute("data-nav");
            if (target === "quiz" && !state.currentResult) {
                showQuizStage();
                renderQuizStep();
            }
            switchView(target);
        });
    });

    document.getElementById("hero-start-quiz")?.addEventListener("click", () => {
        resetQuiz();
        switchView("quiz");
    });

    document.querySelectorAll("[data-quick-vibe]").forEach(card => {
        card.addEventListener("click", () => {
            const vibe = card.getAttribute("data-quick-vibe");
            if (vibe) submitRecommendation({ vibe, era: "mixed" }, false);
        });
        card.addEventListener("mouseenter", () => {
            const vibe = card.getAttribute("data-quick-vibe");
            if (vibe && state.activeView === "discover") setThemeVibe(vibe);
        });
    });

    // --------------------------------------------------------
    // Global Floating Music Player
    // --------------------------------------------------------
    const playerEl = document.getElementById("global-player");
    const fpArtImg = document.getElementById("fp-art-img");
    const fpArtIcon = document.getElementById("fp-art-icon");
    const fpTitle = document.getElementById("fp-title");
    const fpArtist = document.getElementById("fp-artist");
    const fpPlayBtn = document.getElementById("fp-play-btn");
    const fpLikeBtn = document.getElementById("fp-like-btn");
    const fpPrevBtn = document.getElementById("fp-prev-btn");
    const fpNextBtn = document.getElementById("fp-next-btn");
    const fpCloseBtn = document.getElementById("fp-close-btn");
    const fpProgTrack = document.getElementById("fp-progress-track");
    const fpProgFill = document.getElementById("fp-progress-fill");
    const fpTimeCur = document.getElementById("fp-time-cur");
    const fpTimeDur = document.getElementById("fp-time-dur");
    const fpStatus = document.getElementById("fp-status");
    const heroCard = document.getElementById("cf-dock");

    let playRequestToken = 0;

    function syncCoverFlowToSong(song, artworkUrl = null) {
        if (!song || cfCards.length === 0) return;
        const targetId = songId(song);
        const existingIdx = cfCards.findIndex(card => songId(getCfSong(card)) === targetId);

        if (existingIdx >= 0) {
            cfActive = existingIdx;
            updateCoverFlow();
            const cardImg = cfCards[existingIdx].querySelector(".cf-img");
            if (artworkUrl && cardImg) {
                cardImg.src = artworkUrl;
                cardImg.classList.remove("hidden");
            }
        } else {
            // Update the currently centered Cover-Flow card so image always matches playing track
            const centerCard = cfCards[cfActive];
            if (!centerCard) return;
            const c1 = song.gradient?.[0] || "#5a1d2e";
            const c2 = song.gradient?.[1] || "#c45b72";
            centerCard.setAttribute("data-title", song.title || "");
            centerCard.setAttribute("data-artist", song.artist || "");
            centerCard.setAttribute("data-movie", song.movie || "");
            centerCard.setAttribute("data-year", String(song.year || 2020));
            centerCard.setAttribute("data-tag", song.tag || "");
            centerCard.setAttribute("data-c1", c1);
            centerCard.setAttribute("data-c2", c2);
            centerCard.style.setProperty("--c1", c1);
            centerCard.style.setProperty("--c2", c2);
            const tEl = centerCard.querySelector(".cf-card-title");
            const aEl = centerCard.querySelector(".cf-card-artist");
            const yEl = centerCard.querySelector(".cf-card-year");
            if (tEl) tEl.textContent = song.title || "";
            if (aEl) aEl.textContent = String(song.artist || "").split(",")[0];
            if (yEl) yEl.textContent = String(song.year || "");
            const cardImg = centerCard.querySelector(".cf-img");
            if (cardImg) {
                if (artworkUrl) {
                    cardImg.src = artworkUrl;
                    cardImg.classList.remove("hidden");
                } else {
                    cardImg.classList.add("hidden");
                    hydrateArtwork(cardImg, song);
                }
            }
            updateCoverFlow();
        }
    }

    async function playSong(song, queue = null) {
        if (!song) return;
        const myToken = ++playRequestToken;

        if (queue && Array.isArray(queue) && queue.length > 0) {
            state.queue = queue;
            state.queueIndex = queue.findIndex(s => songId(s) === songId(song));
        }
        state.currentSong = song;
        logPlay(song);

        // Immediately sync Cover-Flow title/image/glow & highlight Polaroid wall card
        syncCoverFlowToSong(song);
        const activeId = songId(song);
        document.querySelectorAll(".pw-card[data-pw-song-id]").forEach(el => {
            el.classList.toggle("is-playing-card", el.getAttribute("data-pw-song-id") === activeId);
        });

        const urls = platformUrls(song);
        const liked = isLiked(song);

        playerEl.classList.remove("hidden");
        fpTitle.textContent = song.title;
        fpArtist.textContent = `${song.artist}${song.movie ? ` · ${song.movie}` : ""}`;
        fpLikeBtn.classList.toggle("liked", liked);
        fpLikeBtn.innerHTML = `<i class="${liked ? "fa-solid" : "fa-regular"} fa-heart"></i>`;
        document.getElementById("fp-yt-link").href = urls.youtube;
        document.getElementById("fp-sp-link").href = urls.spotify;
        fpArtImg.classList.add("hidden");
        fpArtIcon.style.display = "block";
        fpStatus.textContent = "Loading preview...";
        fpProgFill.style.width = "0%";
        fpTimeCur.textContent = "0:00";
        fpTimeDur.textContent = "0:30";

        const media = await fetchTrackMedia(song);
        if (myToken !== playRequestToken) return; // Ignore stale async response

        if (media.artwork) {
            fpArtImg.src = media.artwork;
            fpArtImg.classList.remove("hidden");
            fpArtIcon.style.display = "none";
            syncCoverFlowToSong(song, media.artwork);
        }

        if (media.previewUrl) {
            audio.src = media.previewUrl;
            try {
                await audio.play();
                if (myToken !== playRequestToken) return;
                fpPlayBtn.innerHTML = '<i class="fa-solid fa-pause"></i>';
                fpStatus.textContent = "Official 30s preview · Full song on YouTube / Spotify";
                heroCard?.classList.add("is-playing");
            } catch {
                fpPlayBtn.innerHTML = '<i class="fa-solid fa-play"></i>';
                fpStatus.textContent = "Tap Play for preview or open full track on YouTube";
            }
        } else {
            audio.pause();
            audio.removeAttribute("src");
            fpPlayBtn.innerHTML = '<i class="fa-solid fa-play"></i>';
            fpStatus.textContent = "Preview unavailable — click YouTube / Spotify for full song";
            heroCard?.classList.remove("is-playing");
        }
    }

    audio.addEventListener("timeupdate", () => {
        if (!audio.duration) return;
        const pct = (audio.currentTime / audio.duration) * 100;
        fpProgFill.style.width = `${pct}%`;
        fpTimeCur.textContent = formatTime(audio.currentTime);
        fpTimeDur.textContent = formatTime(audio.duration);
    });

    audio.addEventListener("ended", () => {
        fpPlayBtn.innerHTML = '<i class="fa-solid fa-play"></i>';
        heroCard?.classList.remove("is-playing");
        if (state.queue.length > 1) {
            state.queueIndex = (state.queueIndex + 1) % state.queue.length;
            playSong(state.queue[state.queueIndex]);
        }
    });

    fpPlayBtn?.addEventListener("click", () => {
        if (!audio.src) {
            if (state.currentSong) window.open(platformUrls(state.currentSong).youtube, "_blank", "noopener");
            return;
        }
        if (audio.paused) {
            audio.play().catch(() => {});
            fpPlayBtn.innerHTML = '<i class="fa-solid fa-pause"></i>';
            heroCard?.classList.add("is-playing");
        } else {
            audio.pause();
            fpPlayBtn.innerHTML = '<i class="fa-solid fa-play"></i>';
            heroCard?.classList.remove("is-playing");
        }
    });

    fpPrevBtn?.addEventListener("click", () => {
        if (state.queue.length === 0) return;
        state.queueIndex = (state.queueIndex - 1 + state.queue.length) % state.queue.length;
        playSong(state.queue[state.queueIndex]);
    });

    fpNextBtn?.addEventListener("click", () => {
        if (state.queue.length === 0) return;
        state.queueIndex = (state.queueIndex + 1) % state.queue.length;
        playSong(state.queue[state.queueIndex]);
    });

    fpProgTrack?.addEventListener("click", (e) => {
        if (!audio.duration) return;
        const rect = fpProgTrack.getBoundingClientRect();
        const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        audio.currentTime = pct * audio.duration;
    });

    fpLikeBtn?.addEventListener("click", () => {
        if (state.currentSong) toggleLike(state.currentSong);
    });

    fpCloseBtn?.addEventListener("click", () => {
        audio.pause();
        playerEl.classList.add("hidden");
        heroCard?.classList.remove("is-playing");
    });

    // --------------------------------------------------------
    // 3D Fanned Cover-Flow Carousel + Artist Circles
    // --------------------------------------------------------
    const cfCards = Array.from(document.querySelectorAll(".cf-card"));
    const cfGlow = document.getElementById("cf-glow-backdrop");
    const cfTitle = document.getElementById("cf-active-title");
    const cfArtist = document.getElementById("cf-active-artist");
    const cfPlayBtn = document.getElementById("cf-play-btn");
    let cfActive = 2; // Center card on initial load

    function getCfSong(card) {
        if (!card) return null;
        return {
            title: card.getAttribute("data-title") || "",
            artist: card.getAttribute("data-artist") || "",
            movie: card.getAttribute("data-movie") || "",
            year: Number(card.getAttribute("data-year") || 2020),
            tag: card.getAttribute("data-tag") || "",
            gradient: [card.getAttribute("data-c1") || "#5a1d2e", card.getAttribute("data-c2") || "#c45b72"],
            vibe: "romantic",
            era: Number(card.getAttribute("data-year")) >= 2010 ? "modern" : (Number(card.getAttribute("data-year")) >= 1990 ? "classic" : "evergreen")
        };
    }

    function updateCoverFlow() {
        const n = cfCards.length;
        if (n === 0) return;

        cfCards.forEach((card, i) => {
            let offset = i - cfActive;
            if (offset > Math.floor(n / 2)) offset -= n;
            if (offset < -Math.floor(n / 2)) offset += n;

            card.classList.remove("pos-0", "pos-l1", "pos-r1", "pos-l2", "pos-r2");
            if (offset === 0) card.classList.add("pos-0");
            else if (offset === -1) card.classList.add("pos-l1");
            else if (offset === 1) card.classList.add("pos-r1");
            else if (offset === -2) card.classList.add("pos-l2");
            else card.classList.add("pos-r2");
        });

        const activeCard = cfCards[cfActive];
        const song = getCfSong(activeCard);
        if (song) {
            state.heroSong = song;
            if (cfTitle) cfTitle.textContent = song.title;
            if (cfArtist) cfArtist.textContent = `${song.artist} \u00b7 ${song.movie}`;
            if (cfGlow) {
                cfGlow.style.background = `radial-gradient(ellipse at center, ${song.gradient[1]}66 0%, ${song.gradient[0]}55 40%, transparent 74%)`;
            }
        }
    }

    if (cfCards.length > 0) {
        // Hydrate real album art progressively onto all 5 fanned covers
        cfCards.forEach(card => {
            const song = getCfSong(card);
            const img = card.querySelector(".cf-img");
            if (song && img) hydrateArtwork(img, song);

            card.addEventListener("click", () => {
                const idx = Number(card.getAttribute("data-cf-idx"));
                if (idx === cfActive) {
                    const queue = cfCards.map(getCfSong).filter(Boolean);
                    playSong(song, queue);
                } else {
                    cfActive = idx;
                    updateCoverFlow();
                }
            });
        });

        document.getElementById("cf-prev-btn")?.addEventListener("click", () => {
            cfActive = (cfActive - 1 + cfCards.length) % cfCards.length;
            updateCoverFlow();
            if (!playerEl.classList.contains("hidden") && state.heroSong) {
                const queue = cfCards.map(getCfSong).filter(Boolean);
                playSong(state.heroSong, queue);
            }
        });

        document.getElementById("cf-next-btn")?.addEventListener("click", () => {
            cfActive = (cfActive + 1) % cfCards.length;
            updateCoverFlow();
            if (!playerEl.classList.contains("hidden") && state.heroSong) {
                const queue = cfCards.map(getCfSong).filter(Boolean);
                playSong(state.heroSong, queue);
            }
        });

        cfPlayBtn?.addEventListener("click", () => {
            const queue = cfCards.map(getCfSong).filter(Boolean);
            if (state.heroSong) playSong(state.heroSong, queue);
        });

        // Keyboard arrow navigation when on Discover
        document.addEventListener("keydown", (e) => {
            if (state.activeView !== "discover") return;
            if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) return;
            if (e.key === "ArrowLeft") {
                cfActive = (cfActive - 1 + cfCards.length) % cfCards.length;
                updateCoverFlow();
            } else if (e.key === "ArrowRight") {
                cfActive = (cfActive + 1) % cfCards.length;
                updateCoverFlow();
            }
        });

        updateCoverFlow();
    }

    // Editorial Circular Artists Spotlight (real artwork + depth focus)
    const artistNodes = Array.from(document.querySelectorAll(".artist-node"));
    const asbName = document.getElementById("asb-name");
    const asbTag = document.getElementById("asb-tag");
    const asbSeed = document.getElementById("asb-seed");
    const asbPlayBtn = document.getElementById("asb-play-btn");
    const asbOpenBtn = document.getElementById("asb-open-btn");
    let activeArtistIdx = 3; // Arijit Singh centered

    function getArtistSeedSong(node) {
        return {
            title: node.getAttribute("data-seed-title") || "",
            artist: node.getAttribute("data-artist-filter") || "",
            movie: node.getAttribute("data-seed-movie") || "",
            year: Number(node.getAttribute("data-seed-year") || 2013),
            tag: node.getAttribute("data-artist-tag") || "",
            gradient: [node.getAttribute("data-ac1") || "#5a1d2e", node.getAttribute("data-ac2") || "#df6f87"],
            vibe: "romantic"
        };
    }

    function updateArtistSpotlight(idx) {
        if (!artistNodes.length) return;
        activeArtistIdx = idx;
        artistNodes.forEach((node, i) => {
            const dist = Math.min(3, Math.abs(i - idx));
            node.classList.remove("is-active", "dist-0", "dist-1", "dist-2", "dist-3");
            node.classList.add(`dist-${dist}`);
            if (i === idx) node.classList.add("is-active");
        });

        const active = artistNodes[idx];
        if (!active) return;
        const name = active.getAttribute("data-artist-filter") || "";
        const tag = active.getAttribute("data-artist-tag") || "";
        const seedTitle = active.getAttribute("data-seed-title") || "";
        if (asbName) asbName.textContent = name;
        if (asbTag) asbTag.textContent = tag;
        if (asbSeed) asbSeed.innerHTML = `Signature pick: <strong>${escapeHtml(seedTitle)}</strong>`;
    }

    function openArtistSongs(artistName) {
        if (!artistName) return;
        state.libQuery = artistName;
        state.libEra = "all";
        const input = document.getElementById("library-search");
        if (input) input.value = artistName;
        document.querySelectorAll("[data-lib-era]").forEach(t => {
            t.classList.toggle("active", t.getAttribute("data-lib-era") === "all");
        });
        switchView("library");
    }

    const asdDrawer = document.getElementById("artist-songs-drawer");
    const asdTitle = document.getElementById("asd-title");
    const asdKicker = document.getElementById("asd-kicker");
    const asdChips = document.getElementById("asd-vibe-chips");
    const asdList = document.getElementById("asd-song-list");
    let currentDrawerArtist = "";
    let currentDrawerVibe = "all";

    function getAllSongsByArtist(artistName) {
        const needle = String(artistName || "").toLowerCase();
        const found = [];
        const seen = new Set();
        Object.entries(DATA.songsByVibe).forEach(([vibe, group]) => {
            group.forEach(song => {
                const hay = `${song.artist || ""}`.toLowerCase();
                const id = songId(song);
                if (hay.includes(needle) && !seen.has(id)) {
                    seen.add(id);
                    found.push({ ...song, vibe });
                }
            });
        });
        // Put Romantic songs right at the top first!
        found.sort((a, b) => (a.vibe === "romantic" ? -1 : 1) - (b.vibe === "romantic" ? -1 : 1));
        return found;
    }

    function renderArtistDrawer(artistName, vibeFilter = "all") {
        if (!asdDrawer || !asdList) return;
        currentDrawerArtist = artistName;
        currentDrawerVibe = vibeFilter;

        const all = getAllSongsByArtist(artistName);
        const presentVibes = [...new Set(all.map(s => s.vibe))];
        const filtered = vibeFilter === "all" ? all : all.filter(s => s.vibe === vibeFilter);

        if (asdKicker) asdKicker.textContent = `${filtered.length} song${filtered.length === 1 ? "" : "s"} · Click any to play`;
        if (asdTitle) asdTitle.textContent = `${artistName} — ${vibeFilter === "all" ? "Romantic & All Hits" : (DATA.vibeMeta[vibeFilter]?.label || vibeFilter)}`;

        if (asdChips) {
            const chipData = [{ key: "all", label: `All (${all.length})` }];
            presentVibes.forEach(v => {
                const cnt = all.filter(s => s.vibe === v).length;
                chipData.push({ key: v, label: `${DATA.vibeMeta[v]?.short || v} (${cnt})` });
            });
            asdChips.innerHTML = chipData.map(c => `
                <button type="button" class="ctx-chip ${vibeFilter === c.key ? "active" : ""}" data-asd-vibe="${escapeHtml(c.key)}">${escapeHtml(c.label)}</button>
            `).join("");
            asdChips.querySelectorAll("[data-asd-vibe]").forEach(btn => {
                btn.addEventListener("click", () => renderArtistDrawer(artistName, btn.getAttribute("data-asd-vibe")));
            });
        }

        asdList.innerHTML = "";
        if (filtered.length === 0) {
            asdList.innerHTML = `<div class="empty-state"><p>No songs found for this filter.</p></div>`;
        } else {
            filtered.forEach((s, i) => asdList.appendChild(renderTrackRow(s, i, filtered, true)));
        }
        asdDrawer.classList.remove("hidden");
    }

    document.getElementById("asd-close-btn")?.addEventListener("click", () => {
        asdDrawer?.classList.add("hidden");
    });

    if (artistNodes.length) {
        artistNodes.forEach((node, idx) => {
            const seedSong = getArtistSeedSong(node);
            const photo = node.querySelector(".artist-photo");
            if (photo && seedSong.title) hydrateArtwork(photo, seedSong);

            node.addEventListener("mouseenter", () => updateArtistSpotlight(idx));
            node.addEventListener("click", () => {
                updateArtistSpotlight(idx);
                const artistName = node.getAttribute("data-artist-filter") || "";
                renderArtistDrawer(artistName, "all");
                asdDrawer?.scrollIntoView({ behavior: "smooth", block: "nearest" });
            });
        });

        asbPlayBtn?.addEventListener("click", () => {
            const node = artistNodes[activeArtistIdx];
            if (!node) return;
            const artistSongs = getAllSongsByArtist(node.getAttribute("data-artist-filter"));
            const seedSong = artistSongs[0] || getArtistSeedSong(node);
            playSong(seedSong, artistSongs.length ? artistSongs : artistNodes.map(getArtistSeedSong));
        });

        asbOpenBtn?.addEventListener("click", () => {
            const node = artistNodes[activeArtistIdx];
            if (node) openArtistSongs(node.getAttribute("data-artist-filter"));
        });

        updateArtistSpotlight(3);
    }

    // Hydrate mini thumbnails inside the Romantic & Love Bento card
    document.querySelectorAll(".bps-img").forEach(img => {
        hydrateArtwork(img, {
            title: img.getAttribute("data-bps-title") || "",
            artist: img.getAttribute("data-bps-artist") || "",
            movie: img.getAttribute("data-bps-movie") || "",
            year: Number(img.getAttribute("data-bps-year") || 2020)
        });
    });

    // --------------------------------------------------------
    // AI Music Companion + Voice Recognition
    // --------------------------------------------------------
    const companionForm = document.getElementById("companion-form");
    const companionInput = document.getElementById("companion-input");
    const voiceBtn = document.getElementById("voice-mic-btn");
    const voiceStatus = document.getElementById("voice-status");

    async function runCompanionQuery(query) {
        const clean = query.trim();
        if (!clean) return;
        showLoadingStage();
        switchView("quiz");

        try {
            const res = await fetch("/api/companion", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ query: clean })
            });
            if (!res.ok) throw new Error("Companion failed");
            const data = await res.json();
            state.currentResult = data;
            setThemeVibe(data.vibe);
            recordSession(data, clean);
            setTimeout(() => {
                renderResult(data);
                showResultStage();
            }, 340);
        } catch (err) {
            console.error(err);
            showQuizStage();
            renderQuizStep();
        }
    }

    companionForm?.addEventListener("submit", (e) => {
        e.preventDefault();
        runCompanionQuery(companionInput.value);
    });

    document.querySelectorAll("[data-ai-query]").forEach(btn => {
        btn.addEventListener("click", () => {
            const q = btn.getAttribute("data-ai-query") || "";
            if (companionInput) companionInput.value = q;
            runCompanionQuery(q);
        });
    });

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const voiceLang = "hi-IN"; // Understands Hindi, Hinglish & English phrases cleanly with our Devanagari+English NLP
    let voiceAutoSubmitTimer = null;
    let voiceCountdownTimer = null;

    function cancelVoiceAutoSubmit(msg = "") {
        if (voiceAutoSubmitTimer) {
            clearTimeout(voiceAutoSubmitTimer);
            voiceAutoSubmitTimer = null;
        }
        if (voiceCountdownTimer) {
            clearInterval(voiceCountdownTimer);
            voiceCountdownTimer = null;
        }
        if (msg && voiceStatus) {
            voiceStatus.textContent = msg;
            voiceStatus.classList.remove("hidden");
        }
    }

    // If user clicks or edits the input box during the 2-second preview, pause auto-jump!
    companionInput?.addEventListener("input", () => {
        if (voiceAutoSubmitTimer) {
            cancelVoiceAutoSubmit("Paused — press Enter or → when ready.");
        }
    });
    companionInput?.addEventListener("focus", () => {
        if (voiceAutoSubmitTimer) {
            cancelVoiceAutoSubmit("Edit if needed, then press Enter or →.");
        }
    });

    if (voiceBtn) {
        if (!SpeechRecognition) {
            voiceBtn.title = "Voice search is supported in Chrome / Edge";
            voiceBtn.addEventListener("click", () => {
                voiceStatus.textContent = "Voice search works best in Chrome or Edge — type your mood above.";
                voiceStatus.classList.remove("hidden");
            });
        } else {
            const recognition = new SpeechRecognition();
            recognition.interimResults = true; // Live transcription inside input box!
            recognition.maxAlternatives = 1;

            let isListening = false;
            let finalTranscript = "";

            voiceBtn.addEventListener("click", () => {
                cancelVoiceAutoSubmit();
                if (isListening) {
                    recognition.stop();
                    return;
                }
                finalTranscript = "";
                recognition.lang = voiceLang;
                isListening = true;
                voiceBtn.classList.add("listening");
                voiceStatus.textContent = 'Listening… speak naturally in Hindi, Hinglish, or English';
                voiceStatus.classList.remove("hidden");
                try {
                    recognition.start();
                } catch {
                    isListening = false;
                    voiceBtn.classList.remove("listening");
                }
            });

            recognition.onresult = (event) => {
                let interim = "";
                let finalChunk = "";
                for (let i = event.resultIndex; i < event.results.length; i++) {
                    const text = event.results[i][0]?.transcript || "";
                    if (event.results[i].isFinal) {
                        finalChunk += text;
                    } else {
                        interim += text;
                    }
                }
                if (finalChunk) finalTranscript = `${finalTranscript} ${finalChunk}`.trim();
                const display = (finalTranscript + (interim ? ` ${interim}` : "")).trim();
                if (companionInput && display) companionInput.value = display;
                if (voiceStatus && display) {
                    voiceStatus.textContent = `Heard: "${display}"`;
                    voiceStatus.classList.remove("hidden");
                }
            };

            recognition.onerror = () => {
                cancelVoiceAutoSubmit("Couldn't catch that — try again or type above.");
            };

            recognition.onend = () => {
                isListening = false;
                voiceBtn.classList.remove("listening");
                const spoken = (finalTranscript || companionInput?.value || "").trim();
                if (!spoken) return;

                // Show spoken text cleanly for ~2.2 seconds BEFORE switching pages!
                let secsLeft = 2;
                voiceStatus.textContent = `Heard: "${spoken}" — matching songs in ${secsLeft}s… (tap box to edit)`;
                voiceStatus.classList.remove("hidden");

                voiceCountdownTimer = setInterval(() => {
                    secsLeft -= 1;
                    if (secsLeft > 0 && voiceStatus) {
                        voiceStatus.textContent = `Heard: "${spoken}" — matching songs in ${secsLeft}s… (tap box to edit)`;
                    }
                }, 1000);

                voiceAutoSubmitTimer = setTimeout(() => {
                    cancelVoiceAutoSubmit();
                    runCompanionQuery(spoken);
                }, 2200);
            };
        }
    }

    // --------------------------------------------------------
    // Personalized "For You" Feed (Centroid Cosine Similarity)
    // --------------------------------------------------------
    async function loadForYou() {
        const grid = document.getElementById("foryou-grid");
        const kicker = document.getElementById("foryou-kicker");
        const heading = document.getElementById("foryou-heading");
        if (!grid) return;

        const liked = getLikedSongs();
        try {
            const res = await fetch("/api/for-you", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ liked })
            });
            const data = await res.json();
            if (kicker) kicker.textContent = data.personalized ? "AI Personalized · Centroid Match" : "Curated Highlights";
            if (heading) heading.textContent = data.personalized ? "Picked from your taste" : "Start with these Hindi favorites";

            grid.innerHTML = "";
            (data.songs || []).forEach(song => {
                const card = document.createElement("div");
                card.className = "foryou-card";
                const c1 = escapeHtml(song.gradient?.[0] || "#5a1d2e");
                const c2 = escapeHtml(song.gradient?.[1] || "#c45b72");
                card.innerHTML = `
                    <button type="button" class="fy-art" style="--c1:${c1};--c2:${c2};" aria-label="Play ${escapeHtml(song.title)}">
                        <img class="hidden" alt="">
                        <span class="fy-play-ov"><i class="fa-solid fa-play"></i></span>
                    </button>
                    <div class="fy-info">
                        <h4>${escapeHtml(song.title)}</h4>
                        <p>${escapeHtml(song.artist)}</p>
                        <span class="fy-badge">${escapeHtml(song.match_pct || 90)}% match &middot; ${escapeHtml(song.decade || song.year)}</span>
                    </div>
                `;
                hydrateArtwork(card.querySelector("img"), song);
                card.querySelector(".fy-art")?.addEventListener("click", () => playSong(song, data.songs));
                grid.appendChild(card);
            });
        } catch (err) {
            console.error(err);
        }
    }

    document.getElementById("refresh-foryou-btn")?.addEventListener("click", loadForYou);

    // --------------------------------------------------------
    // Reusable Track Row Renderer
    // --------------------------------------------------------
    function renderTrackRow(song, index, queue = [], showIndex = true) {
        const urls = platformUrls(song);
        const id = songId(song);
        const liked = isLiked(song);
        const c1 = escapeHtml(song.gradient?.[0] || "#4a1e2e");
        const c2 = escapeHtml(song.gradient?.[1] || "#b5495b");

        const row = document.createElement("div");
        row.className = "track-row";
        row.innerHTML = `
            ${showIndex ? `<span class="track-num">${String(index + 1).padStart(2, "0")}</span>` : ""}
            <button type="button" class="track-cover" style="--c1:${c1};--c2:${c2};" aria-label="Play ${escapeHtml(song.title)}">
                <img class="hidden" alt="">
                <i class="fa-solid fa-play cover-play"></i>
            </button>
            <div class="track-main">
                <div class="track-title">${escapeHtml(song.title)}</div>
                <div class="track-sub">${escapeHtml(song.artist)}</div>
            </div>
            <div class="track-movie-col">${escapeHtml(song.movie)} &middot; ${escapeHtml(song.year)}</div>
            ${song.match_pct ? `<span class="track-sim-badge">${escapeHtml(song.match_pct)}%</span>` : ""}
            <div class="track-actions">
                <button type="button" class="track-icon-btn similar-btn" title="More like this (Cosine Similarity)" aria-label="Find songs similar to ${escapeHtml(song.title)}">
                    <i class="fa-solid fa-wand-magic-sparkles"></i>
                </button>
                <button type="button" class="track-icon-btn add-pl-btn" title="Add to playlist" aria-label="Add ${escapeHtml(song.title)} to playlist">
                    <i class="fa-solid fa-plus"></i>
                </button>
                <button type="button" class="track-icon-btn ${liked ? "liked" : ""}" data-like-id="${escapeHtml(id)}" aria-label="Like ${escapeHtml(song.title)}" aria-pressed="${String(liked)}">
                    <i class="${liked ? "fa-solid" : "fa-regular"} fa-heart"></i>
                </button>
                <a href="${urls.youtube}" target="_blank" rel="noopener noreferrer" class="platform-pill yt" title="YouTube"><i class="fa-brands fa-youtube"></i></a>
                <a href="${urls.spotify}" target="_blank" rel="noopener noreferrer" class="platform-pill sp" title="Spotify"><i class="fa-brands fa-spotify"></i></a>
            </div>
        `;

        hydrateArtwork(row.querySelector(".track-cover img"), song);
        row.querySelector(".track-cover")?.addEventListener("click", () => playSong(song, queue));
        row.querySelector(".track-main")?.addEventListener("click", () => playSong(song, queue));
        row.querySelector(`[data-like-id]`)?.addEventListener("click", () => toggleLike(song));
        row.querySelector(".similar-btn")?.addEventListener("click", () => openSimilarModal(song));
        row.querySelector(".add-pl-btn")?.addEventListener("click", () => openPlaylistPicker(song));
        return row;
    }

    // --------------------------------------------------------
    // More Like This Modal (Cosine Similarity)
    // --------------------------------------------------------
    async function openSimilarModal(song) {
        const titleEl = document.getElementById("similar-modal-title");
        const listEl = document.getElementById("similar-song-list");
        titleEl.textContent = `Similar to ${song.title}`;
        listEl.innerHTML = `<div class="empty-state"><p>Finding closest Hindi tracks...</p></div>`;
        openModal("modal-similar");

        try {
            const res = await fetch("/api/similar", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ title: song.title, artist: song.artist })
            });
            const data = await res.json();
            listEl.innerHTML = "";
            (data.songs || []).forEach((s, i) => listEl.appendChild(renderTrackRow(s, i, data.songs, true)));
        } catch {
            listEl.innerHTML = `<div class="empty-state"><p>Could not load similar songs right now.</p></div>`;
        }
    }

    // --------------------------------------------------------
    // 7-Step Vibe Check Quiz
    // --------------------------------------------------------
    const quizStage = document.getElementById("quiz-stage");
    const quizLoading = document.getElementById("quiz-loading");
    const resultStage = document.getElementById("result-stage");
    const quizCard = document.getElementById("quiz-card");
    const stepLabel = document.getElementById("quiz-step-label");
    const progressFill = document.getElementById("quiz-progress-fill");
    const backBtn = document.getElementById("quiz-back-btn");

    function showQuizStage() {
        quizStage.classList.remove("hidden");
        quizLoading.classList.add("hidden");
        resultStage.classList.add("hidden");
    }
    function showLoadingStage() {
        quizStage.classList.add("hidden");
        quizLoading.classList.remove("hidden");
        resultStage.classList.add("hidden");
    }
    function showResultStage() {
        quizStage.classList.add("hidden");
        quizLoading.classList.add("hidden");
        resultStage.classList.remove("hidden");
    }

    function resetQuiz() {
        state.stepIndex = 0;
        state.answers = {};
        state.note = "";
        showQuizStage();
        renderQuizStep();
    }

    const OPTION_COLORS = [
        "#e37b92", "#e8b64c", "#76a2e0", "#62be9d", "#eb7d4c", "#d46cb8"
    ];
    const VIBE_ACCENTS = {
        romantic: "#e37b92",
        happy: "#e8b64c",
        heartbreak: "#76a2e0",
        sukoon: "#62be9d",
        josh: "#eb7d4c",
        party: "#d46cb8",
        victory: "#f0a043",
        friendship: "#5cb0cf",
        family: "#d49a6a"
    };

    function updateQuizConsole(previewVibe = null) {
        const ticketRows = document.getElementById("ticket-rows");
        const ticketProg = document.getElementById("ticket-progress");
        const qlcShort = document.getElementById("qlc-vibe-short");
        const qlcIcon = document.getElementById("qlc-icon");
        const qlcHeadline = document.getElementById("qlc-headline");
        const qlcGlow = document.getElementById("qlc-glow");
        const qlcLabel = document.getElementById("qlc-label");

        const pickedKeys = Object.keys(state.answers);
        if (ticketProg) ticketProg.textContent = `${pickedKeys.length}/${DATA.questions.length}`;

        if (ticketRows) {
            if (pickedKeys.length === 0) {
                ticketRows.innerHTML = `<div class="ticket-empty">Pick your first feeling to begin tuning your Hindi soundtrack.</div>`;
            } else {
                const rowsHtml = DATA.questions.map(q => {
                    const ans = state.answers[q.id];
                    if (!ans) return "";
                    const opt = q.options.find(o => o.value === ans);
                    return `<div class="ticket-row"><span>${escapeHtml(q.eyebrow)}</span><strong>${escapeHtml(opt ? opt.label : ans)}</strong></div>`;
                }).join("");
                ticketRows.innerHTML = rowsHtml;
            }
        }

        const vibeKey = previewVibe || state.answers.heart || "romantic";
        const meta = DATA.vibeMeta[vibeKey] || DATA.vibeMeta.romantic;
        const accent = VIBE_ACCENTS[vibeKey] || "#e37b92";
        if (qlcShort) qlcShort.textContent = (meta.short || "TUNING").toUpperCase();
        if (qlcIcon) qlcIcon.className = `fa-solid ${meta.icon || "fa-music"}`;
        if (qlcHeadline) {
            qlcHeadline.textContent = previewVibe
                ? `Previewing ${meta.label}`
                : (pickedKeys.length ? `Tuning for ${meta.label}` : "Hover a feeling to feel the shift");
        }
        if (qlcGlow) qlcGlow.style.background = `radial-gradient(circle, ${accent}99, transparent 68%)`;
        if (qlcLabel) qlcLabel.style.background = `linear-gradient(135deg, #fff6f8, ${accent})`;
    }

    function renderQuizStep() {
        const current = state.stepIndex + 1;
        const pct = Math.round((current / TOTAL_STEPS) * 100);
        stepLabel.textContent = `${String(current).padStart(2, "0")} / ${String(TOTAL_STEPS).padStart(2, "0")}`;
        progressFill.style.width = `${pct}%`;
        backBtn.style.opacity = state.stepIndex === 0 ? "0.4" : "1";
        document.querySelectorAll("#quiz-dots i").forEach((dot, idx) => {
            dot.classList.toggle("done", idx < state.stepIndex);
            dot.classList.toggle("current", idx === state.stepIndex);
        });
        updateQuizConsole();

        if (state.stepIndex < DATA.questions.length) {
            const q = DATA.questions[state.stepIndex];
            const selected = state.answers[q.id];
            quizCard.innerHTML = `
                <span class="eyebrow-plain">${escapeHtml(q.eyebrow)}</span>
                <h2 class="quiz-question-title">${escapeHtml(q.question)}</h2>
                <p class="quiz-question-hint">${escapeHtml(q.hint)}</p>
                <div class="options-grid">
                    ${q.options.map((opt, idx) => {
                        const mappedVibe = opt.weights ? Object.keys(opt.weights)[0] : opt.value;
                        const optColor = VIBE_ACCENTS[mappedVibe] || OPTION_COLORS[idx % OPTION_COLORS.length];
                        return `
                        <button type="button" class="option-card ${selected === opt.value ? "selected" : ""}" data-qid="${escapeHtml(q.id)}" data-val="${escapeHtml(opt.value)}" data-preview-vibe="${escapeHtml(VIBE_ACCENTS[mappedVibe] ? mappedVibe : "")}" style="--opt-accent:${optColor};">
                            <span class="option-icon"><i class="fa-solid ${escapeHtml(opt.icon)}"></i></span>
                            <span class="option-text">
                                <span class="option-label">${escapeHtml(opt.label)}</span>
                                <span class="option-desc">${escapeHtml(opt.desc)}</span>
                            </span>
                            <span class="option-num">0${idx + 1}</span>
                        </button>
                        `;
                    }).join("")}
                </div>
            `;
            quizCard.querySelectorAll(".option-card").forEach(card => {
                card.addEventListener("mouseenter", () => {
                    const pv = card.getAttribute("data-preview-vibe");
                    if (pv) {
                        setThemeVibe(pv);
                        updateQuizConsole(pv);
                    }
                });
                card.addEventListener("click", () => {
                    const qid = card.getAttribute("data-qid");
                    const val = card.getAttribute("data-val");
                    const pv = card.getAttribute("data-preview-vibe");
                    state.answers[qid] = val;
                    if (pv) setThemeVibe(pv);
                    quizCard.querySelectorAll(".option-card").forEach(c => c.classList.remove("selected"));
                    card.classList.add("selected");
                    updateQuizConsole(pv || null);
                    setTimeout(() => {
                        state.stepIndex = Math.min(state.stepIndex + 1, TOTAL_STEPS - 1);
                        renderQuizStep();
                    }, 180);
                });
            });
        } else {
            const chips = [
                "Missing someone on a rainy night",
                "Late night romantic drive",
                "Bas ek cup chai aur sukoon",
                "Gym mode — full josh",
                "Weekend party with friends"
            ];
            quizCard.innerHTML = `
                <span class="eyebrow-plain">Final Touch</span>
                <h2 class="quiz-question-title">Anything else on your mind?</h2>
                <p class="quiz-question-hint">Optional — write in English or Hinglish for TF-IDF semantic matching.</p>
                <div class="note-input-wrap">
                    <textarea id="quiz-note-input" placeholder='e.g., "Baarish mein 90s ke romantic songs sunne hain"'></textarea>
                </div>
                <div class="note-chips">
                    ${chips.map(c => `<button type="button" class="note-chip" data-chip="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join("")}
                </div>
                <div class="quiz-footer-actions">
                    <button type="button" class="btn btn-ghost" id="skip-note-btn">Skip</button>
                    <button type="button" class="btn btn-primary" id="submit-quiz-btn">
                        <span>Reveal My Playlist</span>
                        <i class="fa-solid fa-arrow-right"></i>
                    </button>
                </div>
            `;
            const noteInput = document.getElementById("quiz-note-input");
            noteInput.value = state.note;
            noteInput.addEventListener("input", () => { state.note = noteInput.value; });
            quizCard.querySelectorAll(".note-chip").forEach(ch => {
                ch.addEventListener("click", () => {
                    state.note = ch.getAttribute("data-chip") || "";
                    noteInput.value = state.note;
                });
            });
            document.getElementById("skip-note-btn")?.addEventListener("click", () => {
                state.note = "";
                submitRecommendation({ answers: state.answers, note: "" }, true);
            });
            document.getElementById("submit-quiz-btn")?.addEventListener("click", () => {
                state.note = noteInput.value.trim();
                submitRecommendation({ answers: state.answers, note: state.note }, true);
            });
        }
    }

    backBtn?.addEventListener("click", () => {
        if (state.stepIndex > 0) {
            state.stepIndex -= 1;
            renderQuizStep();
        }
    });
    document.getElementById("quiz-reset-btn")?.addEventListener("click", resetQuiz);
    document.getElementById("retake-quiz-btn")?.addEventListener("click", resetQuiz);

    async function submitRecommendation(body, saveHistory = false) {
        showLoadingStage();
        switchView("quiz");
        try {
            const res = await fetch("/api/recommend", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(body)
            });
            const data = await res.json();
            state.currentResult = data;
            setThemeVibe(data.vibe);
            if (saveHistory) recordSession(data, body.note || "");
            setTimeout(() => {
                renderResult(data);
                showResultStage();
            }, 340);
        } catch (err) {
            console.error(err);
            showQuizStage();
        }
    }

    function renderResult(data) {
        const feat = data.featured;
        const featEl = document.getElementById("featured-song-card");
        if (feat && featEl) {
            const urls = platformUrls(feat);
            const liked = isLiked(feat);
            featEl.style.setProperty("--feat-c1", feat.gradient?.[0] || "#5a1d2e");
            featEl.style.setProperty("--feat-c2", feat.gradient?.[1] || "#c45b72");
            featEl.innerHTML = `
                <div class="featured-artwork">
                    <img class="hidden" alt="">
                    <div class="featured-artwork-top"><span>${escapeHtml(feat.tag)}</span><span>${escapeHtml(feat.year)}</span></div>
                    <div class="featured-artwork-bottom">${escapeHtml(feat.title)}</div>
                </div>
                <div>
                    <div class="featured-badges">
                        <span class="match-pill"><i class="fa-solid ${escapeHtml(data.icon)}"></i> ${escapeHtml(data.label)} &middot; ${escapeHtml(data.confidence)}% Match</span>
                        <span class="era-pill">${escapeHtml(data.era_label)}</span>
                    </div>
                    <h1 class="featured-title">${escapeHtml(feat.title)}</h1>
                    <p class="featured-artist">${escapeHtml(feat.artist)}</p>
                    <p class="featured-movie">${escapeHtml(feat.movie)} &middot; ${escapeHtml(feat.year)}</p>
                    <p class="featured-note">${escapeHtml(feat.note)}</p>
                    <div class="featured-actions">
                        <button type="button" class="listen-btn primary" id="feat-play-preview"><i class="fa-solid fa-play"></i><span>Play Preview</span></button>
                        <a href="${urls.youtube}" target="_blank" rel="noopener noreferrer" class="listen-btn"><i class="fa-brands fa-youtube"></i><span>YouTube</span></a>
                        <a href="${urls.spotify}" target="_blank" rel="noopener noreferrer" class="listen-btn"><i class="fa-brands fa-spotify"></i><span>Spotify</span></a>
                        <button type="button" class="like-circle-btn ${liked ? "liked" : ""}" data-like-id="${escapeHtml(songId(feat))}"><i class="${liked ? "fa-solid" : "fa-regular"} fa-heart"></i></button>
                    </div>
                </div>
            `;
            hydrateArtwork(featEl.querySelector(".featured-artwork img"), feat);
            featEl.querySelector("#feat-play-preview")?.addEventListener("click", () => playSong(feat, data.songs));
            featEl.querySelector(".like-circle-btn")?.addEventListener("click", () => toggleLike(feat));
        }

        document.getElementById("result-engine-label").textContent = data.engine || "TF-IDF + Cosine Similarity";
        document.getElementById("result-quote").innerHTML = `&ldquo;${escapeHtml(data.quote)}&rdquo;`;
        document.getElementById("result-summary").textContent = data.summary;
        document.getElementById("result-era-eyebrow").textContent = data.era_label;
        document.getElementById("result-playlist-title").textContent = `${data.label} Playlist`;

        const bdEl = document.getElementById("result-breakdown");
        const entries = Object.entries(data.scores || {}).sort((a, b) => b[1] - a[1]);
        const sum = entries.reduce((acc, [, v]) => acc + Math.max(0, v), 0) || 1;
        bdEl.innerHTML = entries.slice(0, 4).map(([k, v]) => {
            const meta = DATA.vibeMeta[k] || { short: k, accent: "#e37b92" };
            const pct = Math.round((Math.max(0, v) / sum) * 100);
            return `<div class="bd-row"><span class="bd-label">${escapeHtml(meta.short)}</span><div class="bd-track"><div class="bd-fill" style="width:${pct}%;background:${escapeHtml(meta.accent)}"></div></div><span class="bd-pct">${pct}%</span></div>`;
        }).join("");

        document.querySelectorAll("[data-result-era]").forEach(btn => {
            btn.classList.toggle("active", btn.getAttribute("data-result-era") === data.era);
        });

        const listEl = document.getElementById("result-song-list");
        listEl.innerHTML = "";
        (data.songs || []).forEach((s, i) => listEl.appendChild(renderTrackRow(s, i, data.songs, true)));
    }

    document.getElementById("shuffle-mix-btn")?.addEventListener("click", () => {
        if (state.currentResult) submitRecommendation({ vibe: state.currentResult.vibe, era: state.currentResult.era, shuffle: true }, false);
    });

    document.querySelectorAll("[data-result-era]").forEach(btn => {
        btn.addEventListener("click", () => {
            if (state.currentResult) submitRecommendation({ vibe: state.currentResult.vibe, era: btn.getAttribute("data-result-era"), shuffle: false }, false);
        });
    });

    // --------------------------------------------------------
    // Bollywood Time Machine
    // --------------------------------------------------------
    async function loadTimeline(decade) {
        state.activeDecade = decade;
        const btn = document.querySelector(`.decade-btn[data-decade="${decade}"]`);
        const skin = btn?.getAttribute("data-skin") || "cassette-90s";
        document.body.setAttribute("data-era-skin", skin);
        document.querySelectorAll(".decade-btn").forEach(b => b.classList.toggle("active", b === btn));

        try {
            const res = await fetch(`/api/timeline?decade=${encodeURIComponent(decade)}`);
            const data = await res.json();
            document.getElementById("timeline-decade-kicker").textContent = data.meta.label;
            document.getElementById("timeline-decade-title").textContent = data.meta.title;
            document.getElementById("timeline-decade-desc").textContent = data.meta.desc;
            document.getElementById("timeline-song-count").textContent = `${data.songs.length} tracks`;
            const vinylLbl = document.getElementById("tm-vinyl-label");
            if (vinylLbl) vinylLbl.textContent = data.meta.label;

            const listEl = document.getElementById("timeline-song-list");
            listEl.innerHTML = "";
            if (data.songs.length === 0) {
                listEl.innerHTML = `<div class="empty-state"><i class="fa-solid fa-record-vinyl"></i><p>No songs in this decade yet — add one from the Library!</p></div>`;
                return;
            }
            data.songs.forEach((s, i) => listEl.appendChild(renderTrackRow(s, i, data.songs, true)));
        } catch (err) {
            console.error(err);
        }
    }

    document.querySelectorAll(".decade-btn").forEach(btn => {
        btn.addEventListener("click", () => loadTimeline(btn.getAttribute("data-decade")));
    });

    // --------------------------------------------------------
    // Mehfil — Royal Hindi Music Collection (Hero + Grid/List)
    // --------------------------------------------------------
    const searchInput = document.getElementById("library-search");
    let mehfilTracksCache = [];

    function renderAlbumCard(song, queue) {
        const urls = platformUrls(song);
        const id = songId(song);
        const liked = isLiked(song);
        const c1 = escapeHtml(song.gradient?.[0] || "#4a1e2e");
        const c2 = escapeHtml(song.gradient?.[1] || "#b5495b");

        const card = document.createElement("article");
        card.className = "ma-card";
        card.innerHTML = `
            <button type="button" class="ma-cover" style="--c1:${c1};--c2:${c2};" aria-label="Play ${escapeHtml(song.title)}">
                <img class="hidden" alt="${escapeHtml(song.title)}">
                <div class="ma-cover-shade"></div>
                <span class="ma-year">${escapeHtml(song.year)}</span>
                <span class="ma-fallback-title">${escapeHtml(song.title)}</span>
                <span class="ma-play-btn"><i class="fa-solid fa-play"></i></span>
            </button>
            <div class="ma-meta">
                <h4>${escapeHtml(song.title)}</h4>
                <p>${escapeHtml(song.artist.split(",")[0])} &middot; ${escapeHtml(song.movie)}</p>
            </div>
            <div class="ma-foot">
                <div class="ma-foot-group">
                    <button type="button" class="track-icon-btn ${liked ? "liked" : ""}" data-like-id="${escapeHtml(id)}" aria-label="Like"><i class="${liked ? "fa-solid" : "fa-regular"} fa-heart"></i></button>
                    <button type="button" class="track-icon-btn ma-add-pl" title="Add to mixtape"><i class="fa-solid fa-plus"></i></button>
                    <button type="button" class="track-icon-btn ma-sim" title="More like this"><i class="fa-solid fa-wand-magic-sparkles"></i></button>
                </div>
                <div class="ma-foot-group">
                    <a href="${urls.youtube}" target="_blank" rel="noopener noreferrer" class="platform-pill yt" title="YouTube"><i class="fa-brands fa-youtube"></i></a>
                    <a href="${urls.spotify}" target="_blank" rel="noopener noreferrer" class="platform-pill sp" title="Spotify"><i class="fa-brands fa-spotify"></i></a>
                </div>
            </div>
        `;

        const img = card.querySelector(".ma-cover img");
        if (img) {
            fetchTrackMedia(song).then(media => {
                if (media.artwork) {
                    img.src = media.artwork;
                    img.classList.remove("hidden");
                    const fb = card.querySelector(".ma-fallback-title");
                    if (fb) fb.style.opacity = "0";
                }
            });
        }
        card.querySelector(".ma-cover")?.addEventListener("click", () => playSong(song, queue));
        card.querySelector("[data-like-id]")?.addEventListener("click", () => toggleLike(song));
        card.querySelector(".ma-add-pl")?.addEventListener("click", () => openPlaylistPicker(song));
        card.querySelector(".ma-sim")?.addEventListener("click", () => openSimilarModal(song));
        return card;
    }

    function updateMehfilHero(tracks) {
        const titleEl = document.getElementById("mh-title");
        const subEl = document.getElementById("mh-subtitle");
        const fanEl = document.getElementById("mh-fan");
        const q = state.libQuery.trim();

        if (q) {
            if (titleEl) titleEl.textContent = `“${q}”`;
            if (subEl) subEl.textContent = `${tracks.length} matching Hindi song${tracks.length === 1 ? "" : "s"} in Mehfil.`;
        } else if (state.libVibe === "all") {
            if (titleEl) titleEl.textContent = "Complete Mehfil";
            if (subEl) subEl.textContent = `All ${tracks.length} handpicked Hindi Bollywood songs across every era.`;
        } else {
            const meta = DATA.vibeMeta[state.libVibe] || DATA.vibeMeta.romantic;
            if (titleEl) titleEl.textContent = meta.label;
            if (subEl) subEl.textContent = `${meta.subtitle} (${tracks.length} tracks)`;
        }

        if (fanEl) {
            fanEl.innerHTML = "";
            tracks.slice(0, 3).forEach(s => {
                const c1 = escapeHtml(s.gradient?.[0] || "#4a1e2e");
                const c2 = escapeHtml(s.gradient?.[1] || "#b5495b");
                const div = document.createElement("div");
                div.className = "mh-fan-card";
                div.style.setProperty("--c1", c1);
                div.style.setProperty("--c2", c2);
                div.innerHTML = `<img class="hidden" alt="">`;
                hydrateArtwork(div.querySelector("img"), s);
                fanEl.appendChild(div);
            });
        }
    }

    function renderLibrary() {
        const gridEl = document.getElementById("mehfil-album-grid");
        const listEl = document.getElementById("library-song-list");
        if (!gridEl || !listEl) return;

        let tracks = [];
        const q = state.libQuery.trim().toLowerCase();
        if (q || state.libVibe === "all") {
            const seen = new Set();
            Object.entries(DATA.songsByVibe).forEach(([vibe, group]) => {
                group.forEach(song => {
                    const id = songId(song);
                    if (seen.has(id)) return;
                    const hay = `${song.title} ${song.artist} ${song.movie} ${song.tag} ${vibe}`.toLowerCase();
                    if ((!q || hay.includes(q)) && (state.libEra === "all" || song.era === state.libEra)) {
                        seen.add(id);
                        tracks.push({ ...song, vibe });
                    }
                });
            });
        } else {
            const group = (DATA.songsByVibe[state.libVibe] || []).map(s => ({ ...s, vibe: state.libVibe }));
            tracks = state.libEra === "all" ? group : group.filter(s => s.era === state.libEra);
        }

        mehfilTracksCache = tracks;
        updateMehfilHero(tracks);

        gridEl.innerHTML = "";
        listEl.innerHTML = "";
        if (tracks.length === 0) {
            const empty = `<div class="empty-state" style="grid-column:1/-1;"><i class="fa-solid fa-music"></i><p>No songs matched. Try another search or era.</p></div>`;
            gridEl.innerHTML = empty;
            listEl.innerHTML = empty;
            return;
        }
        tracks.forEach((s, i) => {
            gridEl.appendChild(renderAlbumCard(s, tracks));
            listEl.appendChild(renderTrackRow(s, i, tracks, true));
        });
    }

    document.getElementById("mh-play-all-btn")?.addEventListener("click", () => {
        if (mehfilTracksCache.length) playSong(mehfilTracksCache[0], mehfilTracksCache);
    });
    document.getElementById("mh-shuffle-btn")?.addEventListener("click", () => {
        if (!mehfilTracksCache.length) return;
        const shuffled = [...mehfilTracksCache].sort(() => Math.random() - 0.5);
        playSong(shuffled[0], shuffled);
    });

    const mhGridBtn = document.getElementById("mh-grid-btn");
    const mhListBtn = document.getElementById("mh-list-btn");
    mhGridBtn?.addEventListener("click", () => {
        mhGridBtn.classList.add("active");
        mhListBtn?.classList.remove("active");
        document.getElementById("mehfil-album-grid")?.classList.remove("hidden");
        document.getElementById("library-song-list")?.classList.add("hidden");
    });
    mhListBtn?.addEventListener("click", () => {
        mhListBtn.classList.add("active");
        mhGridBtn?.classList.remove("active");
        document.getElementById("library-song-list")?.classList.remove("hidden");
        document.getElementById("mehfil-album-grid")?.classList.add("hidden");
    });

    document.querySelectorAll("[data-lib-vibe]").forEach(tab => {
        tab.addEventListener("click", () => {
            state.libVibe = tab.getAttribute("data-lib-vibe");
            state.libQuery = "";
            if (searchInput) searchInput.value = "";
            if (state.libVibe !== "all") setThemeVibe(state.libVibe);
            document.querySelectorAll("[data-lib-vibe]").forEach(t => t.classList.toggle("active", t === tab));
            renderLibrary();
        });
    });

    document.querySelectorAll("[data-lib-era]").forEach(tab => {
        tab.addEventListener("click", () => {
            state.libEra = tab.getAttribute("data-lib-era");
            document.querySelectorAll("[data-lib-era]").forEach(t => t.classList.toggle("active", t === tab));
            renderLibrary();
        });
    });

    searchInput?.addEventListener("input", () => {
        state.libQuery = searchInput.value;
        renderLibrary();
    });

    document.getElementById("open-add-song-btn")?.addEventListener("click", () => openModal("modal-add-song"));
    document.getElementById("add-song-form")?.addEventListener("submit", async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const payload = Object.fromEntries(fd.entries());
        try {
            const res = await fetch("/api/songs", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
            });
            if (!res.ok) return;
            const data = await res.json();
            DATA.songsByVibe = data.songs_by_vibe;
            const countEl = document.getElementById("total-song-count");
            if (countEl) countEl.textContent = String(data.total_songs);
            e.target.reset();
            closeModal("modal-add-song");
            state.libVibe = data.song.vibe;
            renderLibrary();
            loadForYou();
        } catch (err) {
            console.error(err);
        }
    });

    // --------------------------------------------------------
    // Dhun Wrapped — Poster Dashboard & Top Artists Podium
    // --------------------------------------------------------
    function renderWrapped() {
        const liked = getLikedSongs();
        const plays = getPlayLog();
        const sessions = getSessions();
        const combined = [...plays, ...liked];

        const artistCount = {};
        const artistSample = {};
        const vibeCount = {};
        const eraCount = {};
        combined.forEach(item => {
            const primaryArtist = String(item.artist || "").split(",")[0].trim();
            if (primaryArtist) {
                artistCount[primaryArtist] = (artistCount[primaryArtist] || 0) + 1;
                if (!artistSample[primaryArtist]) artistSample[primaryArtist] = item;
            }
            const v = item.vibe || "romantic";
            vibeCount[v] = (vibeCount[v] || 0) + 1;
            const e = item.era || "modern";
            eraCount[e] = (eraCount[e] || 0) + 1;
        });
        sessions.forEach(s => {
            vibeCount[s.vibe] = (vibeCount[s.vibe] || 0) + 1;
        });

        const sortedArtists = Object.entries(artistCount).sort((a, b) => b[1] - a[1]);
        const fallbackArtists = [
            ["Arijit Singh", 0, DATA.songsByVibe.romantic?.[0]],
            ["KK", 0, DATA.songsByVibe.romantic?.find(s => s.artist.includes("KK")) || DATA.songsByVibe.friendship?.[1]],
            ["Shreya Ghoshal", 0, DATA.songsByVibe.sukoon?.find(s => s.artist.includes("Shreya")) || DATA.songsByVibe.romantic?.[4]]
        ];
        const top3 = sortedArtists.slice(0, 3).map(([name, count]) => [name, count, artistSample[name]]);
        while (top3.length < 3) {
            const fb = fallbackArtists[top3.length];
            if (!top3.some(t => t[0] === fb[0])) top3.push(fb);
            else top3.push(["Kishore Kumar", 0, DATA.songsByVibe.romantic?.find(s => s.artist.includes("Kishore"))]);
        }

        const topArtist = top3[0][0];
        const topVibeKey = Object.entries(vibeCount).sort((a, b) => b[1] - a[1])[0]?.[0] || "romantic";
        const topEraKey = Object.entries(eraCount).sort((a, b) => b[1] - a[1])[0]?.[0] || "modern";
        const eraMap = { modern: "Modern Hits", classic: "90s–2000s", evergreen: "Evergreen Oldies" };

        const personaMap = {
            romantic: ["Midnight Romantic", "You gravitate toward warm Hindi duets, late-night poetry, and timeless love."],
            sukoon: ["Quiet Sukoon Seeker", "You live for peaceful rain, Sufi stillness, and slow evenings with chai."],
            heartbreak: ["Old-Soul Listener", "You feel every lyric deeply — soulful ballads are your safe space."],
            happy: ["Golden Hour Optimist", "Bright, feel-good melodies follow wherever your mood goes."],
            josh: ["Relentless Dreamer", "High-energy focus and unstoppable Bollywood anthems fuel your day."],
            party: ["After-Hours Starter", "Big beats, loud speakers, and pure celebration whenever you press play."],
            victory: ["Champion Spirit", "Milestones, hackathon wins, and goosebump anthems define your soundtrack."],
            friendship: ["Forever Yaar", "Your playlists are built around laughter, workshops, and lifelong dosti."],
            family: ["Heart of Home", "You cherish the bonds that matter most — papa, maa, siblings, and warmth."]
        };
        const [personaTitle, personaDesc] = personaMap[topVibeKey] || personaMap.romantic;
        const pPill = document.getElementById("wrapped-persona-pill");
        const pDesc = document.getElementById("wrapped-persona-desc");
        if (pPill) pPill.textContent = personaTitle;
        if (pDesc) pDesc.textContent = personaDesc;

        // Hero #1 Artist Spotlight
        const spotName = document.getElementById("wh-spot-name");
        const spotInit = document.getElementById("wh-spot-initials");
        const spotImg = document.getElementById("wh-spot-img");
        if (spotName) spotName.textContent = topArtist;
        if (spotInit) spotInit.textContent = topArtist.split(" ").map(w => w[0]).slice(0, 2).join("").toUpperCase();
        if (spotImg && top3[0][2]) {
            spotImg.classList.add("hidden");
            hydrateArtwork(spotImg, top3[0][2]);
        }

        const totalActions = plays.length + liked.length + sessions.length;
        const totalBadge = document.getElementById("wrapped-total-badge");
        if (totalBadge) totalBadge.textContent = `${totalActions} listening moments`;

        const vibeAccent = DATA.vibeMeta[topVibeKey]?.accent || "#e37b92";
        const statsEl = document.getElementById("wrapped-stats-grid");
        if (statsEl) {
            statsEl.innerHTML = `
                <div class="w-stat-card" style="--ws-color:${escapeHtml(vibeAccent)};">
                    <span class="w-stat-icon"><i class="fa-solid ${escapeHtml(DATA.vibeMeta[topVibeKey]?.icon || "fa-heart")}"></i></span>
                    <span>Top Mood</span>
                    <strong>${escapeHtml(DATA.vibeMeta[topVibeKey]?.short || "Romantic")}</strong>
                    <small>${escapeHtml(DATA.vibeMeta[topVibeKey]?.label || "")}</small>
                </div>
                <div class="w-stat-card" style="--ws-color:#a682ff;">
                    <span class="w-stat-icon"><i class="fa-solid fa-microphone"></i></span>
                    <span>#1 Voice</span>
                    <strong>${escapeHtml(topArtist.split(" ")[0])}</strong>
                    <small>${escapeHtml(topArtist)}</small>
                </div>
                <div class="w-stat-card" style="--ws-color:#e8b64c;">
                    <span class="w-stat-icon"><i class="fa-solid fa-compact-disc"></i></span>
                    <span>Favorite Era</span>
                    <strong>${escapeHtml(eraMap[topEraKey] || "Modern")}</strong>
                    <small>Your go-to decade</small>
                </div>
                <div class="w-stat-card" style="--ws-color:#62be9d;">
                    <span class="w-stat-icon"><i class="fa-solid fa-bolt"></i></span>
                    <span>Activity</span>
                    <strong>${totalActions}</strong>
                    <small>${plays.length} plays &middot; ${liked.length} likes</small>
                </div>
            `;
        }

        // Top Artists Podium (#1, #2, #3)
        const podiumEl = document.getElementById("wrapped-top-artists");
        const podiumColors = ["#f0a043", "#a682ff", "#e37b92"];
        if (podiumEl) {
            podiumEl.innerHTML = "";
            top3.forEach(([name, count, sample], idx) => {
                const initials = name.split(" ").map(w => w[0]).slice(0, 2).join("").toUpperCase();
                const card = document.createElement("article");
                card.className = "podium-card";
                card.style.setProperty("--pc-color", podiumColors[idx]);
                card.innerHTML = `
                    <span class="podium-rank">${idx + 1}</span>
                    <div class="podium-avatar">
                        <span>${escapeHtml(initials)}</span>
                        <img class="hidden" alt="${escapeHtml(name)}">
                    </div>
                    <h3>${escapeHtml(name)}</h3>
                    <span>${count > 0 ? `${count} play${count === 1 ? "" : "s"} & likes` : "Featured voice"}</span>
                `;
                if (sample) hydrateArtwork(card.querySelector("img"), sample);
                podiumEl.appendChild(card);
            });
        }

        // Mood DNA Spectrum
        const totalVibes = Object.values(vibeCount).reduce((a, b) => a + b, 0) || 1;
        const barsEl = document.getElementById("wrapped-mood-bars");
        if (barsEl) {
            const orderedVibes = Object.keys(DATA.vibeMeta)
                .map(k => ({ key: k, count: vibeCount[k] || 0, meta: DATA.vibeMeta[k] }))
                .sort((a, b) => b.count - a.count)
                .slice(0, 6);
            barsEl.innerHTML = orderedVibes.map(({ count, meta }) => {
                const pct = Math.round((count / totalVibes) * 100);
                return `<div class="bd-row"><span class="bd-label">${escapeHtml(meta.short)}</span><div class="bd-track"><div class="bd-fill" style="width:${pct}%;background:${escapeHtml(meta.accent)}"></div></div><span class="bd-pct">${pct}%</span></div>`;
            }).join("");
        }

        // 7-day listening pulse
        const days = [];
        for (let i = 6; i >= 0; i--) {
            const d = new Date();
            d.setHours(0, 0, 0, 0);
            d.setDate(d.getDate() - i);
            const next = d.getTime() + 86400000;
            const count = plays.filter(p => p.timestamp >= d.getTime() && p.timestamp < next).length
                + sessions.filter(s => s.timestamp >= d.getTime() && s.timestamp < next).length;
            days.push({ label: d.toLocaleDateString(undefined, { weekday: "short" }), count, isToday: i === 0 });
        }
        const maxDay = Math.max(...days.map(d => d.count), 1);
        document.getElementById("wrapped-week-chart").innerHTML = days.map(d => {
            const h = Math.max(12, Math.round((d.count / maxDay) * 100));
            return `<div class="week-col ${d.isToday ? "is-today" : ""}"><span class="week-count-tip">${d.count || ""}</span><div class="week-bar" style="height:${d.count ? h : 8}%"></div><span class="week-label">${escapeHtml(d.label)}</span></div>`;
        }).join("");

        renderWrappedLetters();
    }

    async function renderWrappedLetters() {
        const grid = document.getElementById("wrapped-letters-grid");
        const countEl = document.getElementById("wrapped-letter-count");
        if (!grid) return;
        try {
            const res = await fetch("/api/letters");
            const data = await res.json();
            const items = data.letters || [];
            if (countEl) countEl.textContent = String(items.length);

            if (items.length === 0) {
                grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><i class="fa-regular fa-envelope"></i><p>No letters yet — create a Musical Letter for someone special and attach a photo.</p></div>`;
                return;
            }

            grid.innerHTML = "";
            items.forEach(l => {
                const card = document.createElement("article");
                card.className = "wl-card";
                card.style.setProperty("--wl-accent", l.accent || "#e37b92");
                const fileId = `wl-file-${l.id}`;
                card.innerHTML = `
                    <div class="wl-meta">
                        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px;">
                            <span style="font-size:0.66rem;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:${escapeHtml(l.accent || "#e37b92")};">${escapeHtml(l.occasion_label)}</span>
                            <span style="font-size:0.7rem;color:var(--text-3);">${escapeHtml(l.created_at)}</span>
                        </div>
                        <h4>For ${escapeHtml(l.recipient)}</h4>
                        <p>${(l.songs || []).length} songs attached${l.photo_url ? " &middot; Photo saved privately" : ""}</p>
                    </div>
                    <div class="wl-links">
                        <a href="${escapeHtml(l.url)}" target="_blank" rel="noopener noreferrer">Open Letter &rarr;</a>
                        <label style="cursor:pointer;color:var(--text-2);font-size:0.72rem;font-weight:500;">
                            <input type="file" id="${escapeHtml(fileId)}" accept="image/png,image/jpeg,image/webp,image/gif,image/bmp" hidden>
                            <i class="fa-solid fa-camera"></i> ${l.photo_url ? "Change Photo" : "Add Photo"}
                        </label>
                    </div>
                `;
                const fileInput = card.querySelector("input[type='file']");
                fileInput?.addEventListener("change", async () => {
                    const f = fileInput.files?.[0];
                    if (!f) return;
                    const fd = new FormData();
                    fd.append("photo", f, f.name);
                    try {
                        const up = await fetch(`/api/letters/${encodeURIComponent(l.id)}/photo`, { method: "POST", body: fd });
                        if (up.ok) renderWrappedLetters();
                    } catch (err) {
                        console.error(err);
                    }
                });
                grid.appendChild(card);
            });
        } catch (err) {
            console.error(err);
        }
    }

    document.getElementById("wrapped-new-letter-btn")?.addEventListener("click", () => {
        switchView("letter");
    });

    // --------------------------------------------------------
    // Share Your Vibe Canvas PNG Generator
    // --------------------------------------------------------
    function drawShareCard() {
        const canvas = document.getElementById("share-canvas");
        if (!canvas) return;
        const ctx = canvas.getContext("2d");
        const w = canvas.width;
        const h = canvas.height;

        const res = state.currentResult;
        const vibeKey = res?.vibe || "romantic";
        const meta = DATA.vibeMeta[vibeKey] || DATA.vibeMeta.romantic;
        const accent = meta.accent || "#e37b92";
        const tracks = res?.songs?.slice(0, 3) || DATA.songsByVibe.romantic.slice(0, 3);
        const quote = res?.quote || meta.quotes[0];

        const bg = ctx.createLinearGradient(0, 0, w, h);
        bg.addColorStop(0, "#1c0e15");
        bg.addColorStop(0.55, "#0d0b10");
        bg.addColorStop(1, "#121018");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        // Soft glowing orb
        const orb = ctx.createRadialGradient(w * 0.78, h * 0.16, 10, w * 0.78, h * 0.16, 260);
        orb.addColorStop(0, accent + "66");
        orb.addColorStop(1, "transparent");
        ctx.fillStyle = orb;
        ctx.fillRect(0, 0, w, h);

        ctx.fillStyle = "rgba(255,255,255,0.65)";
        ctx.font = "600 13px Inter, sans-serif";
        ctx.fillText("DHUN  ·  MY HINDI VIBE", 42, 68);

        ctx.fillStyle = accent;
        ctx.font = "italic 54px 'Instrument Serif', Georgia, serif";
        ctx.fillText(meta.label, 42, 146);

        ctx.fillStyle = "rgba(245,242,237,0.86)";
        ctx.font = "italic 22px 'Instrument Serif', Georgia, serif";
        const words = `"${quote}"`.split(" ");
        let line = "";
        let y = 212;
        for (const word of words) {
            const test = line + word + " ";
            if (ctx.measureText(test).width > w - 84) {
                ctx.fillText(line.trim(), 42, y);
                line = word + " ";
                y += 30;
            } else {
                line = test;
            }
        }
        ctx.fillText(line.trim(), 42, y);

        // Tracklist card
        y = 350;
        ctx.fillStyle = "rgba(255,255,255,0.06)";
        ctx.strokeStyle = "rgba(255,255,255,0.12)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(38, y, w - 76, 310, 22);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "rgba(255,255,255,0.5)";
        ctx.font = "600 12px Inter, sans-serif";
        ctx.fillText("TOP PICKS ON REPEAT", 64, y + 40);

        tracks.forEach((song, idx) => {
            const rowY = y + 92 + idx * 72;
            ctx.fillStyle = accent;
            ctx.font = "600 14px Inter, sans-serif";
            ctx.fillText(`0${idx + 1}`, 64, rowY);

            ctx.fillStyle = "#ffffff";
            ctx.font = "600 20px Inter, sans-serif";
            ctx.fillText(song.title.slice(0, 28), 104, rowY);

            ctx.fillStyle = "rgba(255,255,255,0.62)";
            ctx.font = "400 14px Inter, sans-serif";
            ctx.fillText(`${song.artist} · ${song.year}`.slice(0, 38), 104, rowY + 24);
        });

        ctx.fillStyle = "rgba(255,255,255,0.45)";
        ctx.font = "italic 24px 'Instrument Serif', Georgia, serif";
        ctx.fillText("Dhun — Don't just listen. Feel the music.", 42, h - 54);
    }

    function openShareModal() {
        openModal("modal-share");
        drawShareCard();
    }

    document.getElementById("share-vibe-btn")?.addEventListener("click", openShareModal);
    document.getElementById("wrapped-share-btn")?.addEventListener("click", openShareModal);

    document.getElementById("download-share-btn")?.addEventListener("click", () => {
        const canvas = document.getElementById("share-canvas");
        const link = document.createElement("a");
        link.download = "dhun-my-vibe.png";
        link.href = canvas.toDataURL("image/png");
        link.click();
    });

    document.getElementById("copy-share-text-btn")?.addEventListener("click", () => {
        const res = state.currentResult;
        const label = res?.label || "Romantic & Love";
        const songs = (res?.songs?.slice(0, 3) || DATA.songsByVibe.romantic.slice(0, 3))
            .map(s => `• ${s.title} — ${s.artist}`).join("\n");
        const text = `My Dhun Vibe: ${label}\n${songs}\n#Dhun #BollywoodMusic`;
        navigator.clipboard?.writeText(text).then(() => {
            const btn = document.getElementById("copy-share-text-btn");
            if (btn) btn.innerHTML = '<i class="fa-solid fa-check"></i><span>Copied!</span>';
            setTimeout(() => {
                if (btn) btn.innerHTML = '<i class="fa-regular fa-copy"></i><span>Copy Text</span>';
            }, 1800);
        });
    });

    // --------------------------------------------------------
    // "MY PLAYLIST!" Interactive Vinyl Mixtape Studio
    // --------------------------------------------------------
    let selectedPlColor = "#e37b92";
    let activeMixtapeId = "smart-arijit";

    function buildSmartMixtapes() {
        const allSongs = [];
        Object.entries(DATA.songsByVibe).forEach(([vibe, list]) => {
            list.forEach(s => allSongs.push({ ...s, vibe }));
        });
        const unique = (arr) => {
            const seen = new Set();
            return arr.filter(s => {
                const id = songId(s);
                if (seen.has(id)) return false;
                seen.add(id);
                return true;
            });
        };

        return [
            {
                id: "smart-arijit",
                tag: "SMART MIXTAPE",
                name: "Late Night Arijit",
                desc: "Velvet midnight romance & quiet heartache.",
                accent: "#e37b92",
                songs: unique(allSongs.filter(s => s.artist.toLowerCase().includes("arijit"))).slice(0, 8)
            },
            {
                id: "smart-90s",
                tag: "SMART MIXTAPE",
                name: "90s & 2000s Magic",
                desc: "KK, Kumar Sanu, Sonu Nigam & pure nostalgia.",
                accent: "#e8b64c",
                songs: unique(allSongs.filter(s => s.era === "classic")).slice(0, 8)
            },
            {
                id: "smart-kk",
                tag: "SMART MIXTAPE",
                name: "KK Forever",
                desc: "Every heart-touching anthem KK gave us.",
                accent: "#5cb0cf",
                songs: unique(allSongs.filter(s => s.artist.toLowerCase().includes("kk"))).slice(0, 8)
            },
            {
                id: "smart-sukoon",
                tag: "SMART MIXTAPE",
                name: "Chai & Sukoon",
                desc: "Rainy windows, Sufi calm & slow peace.",
                accent: "#62be9d",
                songs: unique(DATA.songsByVibe.sukoon || []).slice(0, 8)
            },
            {
                id: "smart-dosti",
                tag: "SMART MIXTAPE",
                name: "Friends & Wins",
                desc: "Workshops, road trips & hackathon pride.",
                accent: "#eb7d4c",
                songs: unique([...(DATA.songsByVibe.victory || []).slice(0, 4), ...(DATA.songsByVibe.friendship || []).slice(0, 4)])
            },
            {
                id: "smart-party",
                tag: "SMART MIXTAPE",
                name: "Crazy Dance Floor",
                desc: "Max volume Bollywood club & shaadi bangers.",
                accent: "#d46cb8",
                songs: unique(DATA.songsByVibe.party || []).slice(0, 8)
            }
        ];
    }

    function getAllMixtapes() {
        const custom = getPlaylists().map((pl, idx) => ({
            id: `custom-${pl.id}`,
            customIdx: idx,
            isCustom: true,
            tag: "YOUR MIXTAPE",
            name: pl.name,
            desc: pl.songs.length ? `${pl.songs.length} handpicked tracks` : "Tap + on any song to fill this tape",
            accent: pl.color || "#e37b92",
            songs: pl.songs || []
        }));
        return [...custom, ...buildSmartMixtapes()];
    }

    document.querySelectorAll("[data-pl-color]").forEach(btn => {
        btn.addEventListener("click", () => {
            selectedPlColor = btn.getAttribute("data-pl-color") || "#e37b92";
            document.querySelectorAll("[data-pl-color]").forEach(b => b.classList.toggle("active", b === btn));
        });
    });

    function openPlaylistPicker(song) {
        state.pickerSong = song;
        const listEl = document.getElementById("playlist-picker-list");
        const playlists = getPlaylists();
        if (playlists.length === 0) {
            listEl.innerHTML = `<div class="empty-state"><p>Create a mixtape first inside the Playlists tab.</p><button type="button" class="btn btn-primary btn-sm" id="go-create-pl">Go to Playlists</button></div>`;
            listEl.querySelector("#go-create-pl")?.addEventListener("click", () => {
                closeModal("modal-playlist-pick");
                switchView("playlists");
            });
        } else {
            listEl.innerHTML = playlists.map((pl, idx) => `
                <button type="button" class="picker-item" data-pl-idx="${idx}">
                    <span>${escapeHtml(pl.name)}</span>
                    <span class="pl-count">${pl.songs.length} songs</span>
                </button>
            `).join("");
            listEl.querySelectorAll("[data-pl-idx]").forEach(btn => {
                btn.addEventListener("click", () => {
                    const idx = Number(btn.getAttribute("data-pl-idx"));
                    const all = getPlaylists();
                    if (!all[idx]) return;
                    const exists = all[idx].songs.some(s => songId(s) === songId(song));
                    if (!exists) all[idx].songs.unshift(song);
                    saveJson(PLAYLISTS_KEY, all);
                    closeModal("modal-playlist-pick");
                    renderPlaylistsView();
                });
            });
        }
        openModal("modal-playlist-pick");
    }

    document.getElementById("create-playlist-form")?.addEventListener("submit", (e) => {
        e.preventDefault();
        const input = document.getElementById("new-playlist-name");
        const name = input.value.trim();
        if (!name) return;
        const id = Date.now();
        const playlists = getPlaylists();
        playlists.unshift({ id, name, color: selectedPlColor, songs: [] });
        saveJson(PLAYLISTS_KEY, playlists);
        activeMixtapeId = `custom-${id}`;
        input.value = "";
        updateSavedBadge();
        renderPlaylistsView();
    });

    document.getElementById("play-all-liked-btn")?.addEventListener("click", () => {
        const liked = getLikedSongs();
        if (liked.length > 0) playSong(liked[0], liked);
    });

    function renderActiveMixtape(mix) {
        if (!mix) return;
        activeMixtapeId = mix.id;
        const deck = document.getElementById("mp-deck-card");
        if (deck) deck.style.setProperty("--mp-accent", mix.accent);
        const spread = document.getElementById("mp-spread");
        if (spread) spread.style.setProperty("--mp-accent", mix.accent);

        document.getElementById("mp-deck-tag").textContent = mix.tag;
        document.getElementById("mp-deck-name").textContent = mix.name;
        document.getElementById("mp-deck-desc").textContent = mix.desc;
        document.getElementById("mp-deck-count").textContent = `${mix.songs.length} track${mix.songs.length === 1 ? "" : "s"}`;
        document.getElementById("mp-deck-label").textContent = mix.name.split(" ")[0].toUpperCase().slice(0, 6);
        document.getElementById("mp-tracks-kicker").textContent = mix.tag;
        document.getElementById("mp-tracks-heading").textContent = mix.name;

        const deckImg = document.getElementById("mp-deck-img");
        if (deckImg) {
            deckImg.classList.add("hidden");
            if (mix.songs[0]) hydrateArtwork(deckImg, mix.songs[0]);
        }

        const tracksEl = document.getElementById("mp-active-tracks");
        if (tracksEl) {
            tracksEl.innerHTML = "";
            if (!mix.songs.length) {
                tracksEl.innerHTML = `<div class="empty-state" style="border:1px dashed var(--line);border-radius:18px;"><i class="fa-solid fa-record-vinyl"></i><p>This mixtape is empty — tap <strong>+</strong> on any song in Mehfil or Discover to add tracks.</p></div>`;
            } else {
                mix.songs.forEach((s, i) => {
                    const urls = platformUrls(s);
                    const id = songId(s);
                    const liked = isLiked(s);
                    const c1 = escapeHtml(s.gradient?.[0] || "#3a232b");
                    const c2 = escapeHtml(s.gradient?.[1] || mix.accent);
                    const row = document.createElement("div");
                    row.className = "mp-strip-row";
                    row.style.setProperty("--row-accent", mix.accent);
                    row.innerHTML = `
                        <span class="mp-strip-num">${String(i + 1).padStart(2, "0")}</span>
                        <button type="button" class="mp-strip-thumb" style="--c1:${c1};--c2:${c2};" aria-label="Play ${escapeHtml(s.title)}">
                            <img class="hidden" alt="">
                            <i class="fa-solid fa-play"></i>
                        </button>
                        <div class="mp-strip-info">
                            <strong>${escapeHtml(s.title)}</strong>
                            <small>${escapeHtml(s.artist)} &middot; ${escapeHtml(s.movie)} (${escapeHtml(s.year)})</small>
                        </div>
                        <div class="track-actions">
                            <button type="button" class="track-icon-btn ${liked ? "liked" : ""}" data-like-id="${escapeHtml(id)}" aria-label="Like"><i class="${liked ? "fa-solid" : "fa-regular"} fa-heart"></i></button>
                            <a href="${urls.youtube}" target="_blank" rel="noopener noreferrer" class="platform-pill yt" title="YouTube"><i class="fa-brands fa-youtube"></i></a>
                            <a href="${urls.spotify}" target="_blank" rel="noopener noreferrer" class="platform-pill sp" title="Spotify"><i class="fa-brands fa-spotify"></i></a>
                            ${mix.isCustom ? `<button type="button" class="track-icon-btn mp-rm-track" title="Remove"><i class="fa-solid fa-xmark"></i></button>` : ""}
                        </div>
                    `;
                    hydrateArtwork(row.querySelector("img"), s);
                    row.querySelector(".mp-strip-thumb")?.addEventListener("click", () => playSong(s, mix.songs));
                    row.querySelector(".mp-strip-info")?.addEventListener("click", () => playSong(s, mix.songs));
                    row.querySelector("[data-like-id]")?.addEventListener("click", () => toggleLike(s));
                    row.querySelector(".mp-rm-track")?.addEventListener("click", () => {
                        const all = getPlaylists();
                        all[mix.customIdx]?.songs.splice(i, 1);
                        saveJson(PLAYLISTS_KEY, all);
                        renderPlaylistsView();
                    });
                    tracksEl.appendChild(row);
                });
            }
        }

        document.getElementById("mp-play-btn").onclick = () => {
            if (mix.songs.length) playSong(mix.songs[0], mix.songs);
        };
        document.getElementById("mp-shuffle-btn").onclick = () => {
            if (!mix.songs.length) return;
            const shuffled = [...mix.songs].sort(() => Math.random() - 0.5);
            playSong(shuffled[0], shuffled);
        };
        document.getElementById("mp-share-btn").onclick = () => {
            state.currentResult = {
                vibe: "romantic",
                label: mix.name,
                accent: mix.accent,
                quote: mix.desc,
                songs: mix.songs
            };
            openShareModal();
        };

        document.querySelectorAll(".crate-card").forEach(c => {
            c.classList.toggle("active", c.getAttribute("data-mix-id") === mix.id);
        });
    }

    function renderPlaylistsView() {
        const mixtapes = getAllMixtapes();
        const activeMix = mixtapes.find(m => m.id === activeMixtapeId) || mixtapes[0];
        renderActiveMixtape(activeMix);

        const crate = document.getElementById("mp-crate-grid");
        if (crate) {
            crate.innerHTML = "";
            mixtapes.forEach(mix => {
                const card = document.createElement("div");
                card.className = `crate-card ${mix.id === activeMix.id ? "active" : ""}`;
                card.setAttribute("data-mix-id", mix.id);
                card.style.setProperty("--cc-accent", mix.accent);
                card.innerHTML = `
                    <div class="crate-mini-vinyl" aria-hidden="true"></div>
                    ${mix.isCustom ? `<button type="button" class="crate-del-btn" title="Delete mixtape"><i class="fa-solid fa-xmark"></i></button>` : ""}
                    <span class="crate-tag">${escapeHtml(mix.tag)} &middot; ${mix.songs.length}</span>
                    <h3>${escapeHtml(mix.name)}</h3>
                    <p>${escapeHtml(mix.desc)}</p>
                `;
                card.addEventListener("click", (e) => {
                    if (e.target.closest(".crate-del-btn")) return;
                    renderActiveMixtape(mix);
                    document.getElementById("mp-spread")?.scrollIntoView({ behavior: "smooth", block: "start" });
                });
                card.querySelector(".crate-del-btn")?.addEventListener("click", (e) => {
                    e.stopPropagation();
                    const all = getPlaylists();
                    all.splice(mix.customIdx, 1);
                    saveJson(PLAYLISTS_KEY, all);
                    activeMixtapeId = "smart-arijit";
                    updateSavedBadge();
                    renderPlaylistsView();
                });
                crate.appendChild(card);
            });
        }

        const liked = getLikedSongs();
        const likedPill = document.getElementById("liked-count-pill");
        if (likedPill) likedPill.textContent = String(liked.length);

        const likedEl = document.getElementById("liked-songs-list");
        if (likedEl) {
            likedEl.innerHTML = "";
            if (liked.length === 0) {
                likedEl.innerHTML = `<div class="empty-state"><i class="fa-regular fa-heart"></i><p>Tap the heart on any song to save it here.</p></div>`;
            } else {
                liked.forEach((s, i) => likedEl.appendChild(renderTrackRow(s, i, liked, true)));
            }
        }
    }

    document.getElementById("clear-liked-btn")?.addEventListener("click", () => {
        if (getLikedSongs().length && confirm("Clear all liked songs?")) {
            saveJson(LIKED_KEY, []);
            updateSavedBadge();
            renderPlaylistsView();
            renderLibrary();
        }
    });

    // --------------------------------------------------------
    // Photo to Playlist (Polaroid Context + Vision + TF-IDF)
    // --------------------------------------------------------
    const photoInput = document.getElementById("photo-file-input");
    const photoDropzone = document.getElementById("photo-dropzone");
    const photoPreviewImg = document.getElementById("photo-preview-img");
    const dropzonePlaceholder = document.getElementById("dropzone-placeholder");
    const photoReplaceBadge = document.getElementById("photo-replace-badge");
    const photoCaptionInput = document.getElementById("photo-caption-input");
    const photoEraSelect = document.getElementById("photo-era-select");
    const analyzePhotoBtn = document.getElementById("analyze-photo-btn");
    const photoError = document.getElementById("photo-error");
    const photoEmptyAnalysis = document.getElementById("photo-empty-analysis");
    const photoLoading = document.getElementById("photo-loading");
    const photoDna = document.getElementById("photo-dna");
    const photoPlaylistSection = document.getElementById("photo-playlist-section");
    let selectedPhotoBlob = null;
    let selectedPhotoName = "photo.jpg";
    let selectedPhotoUrl = null;
    let selectedPhotoContext = "";
    let lastPhotoResult = null;

    function showPhotoPreview(fileOrBlob, filename = "photo.jpg") {
        if (selectedPhotoUrl) URL.revokeObjectURL(selectedPhotoUrl);
        selectedPhotoBlob = fileOrBlob;
        selectedPhotoName = filename;
        photoError?.classList.add("hidden");
        selectedPhotoUrl = URL.createObjectURL(fileOrBlob);
        if (photoPreviewImg) {
            photoPreviewImg.src = selectedPhotoUrl;
            photoPreviewImg.classList.remove("hidden");
        }
        dropzonePlaceholder?.classList.add("hidden");
        photoReplaceBadge?.classList.remove("hidden");
        lastPhotoResult = null;
        photoDna?.classList.add("hidden");
        photoEmptyAnalysis?.classList.remove("hidden");
        photoPlaylistSection?.classList.add("hidden");
        const gmStatus = document.getElementById("gm-status-label");
        if (gmStatus) gmStatus.textContent = "Loaded";
    }

    photoInput?.addEventListener("change", () => {
        const file = photoInput.files?.[0];
        if (file) {
            showPhotoPreview(file, file.name);
        }
    });

    if (photoDropzone) {
        ["dragenter", "dragover"].forEach(evt => {
            photoDropzone.addEventListener(evt, (e) => {
                e.preventDefault();
                photoDropzone.classList.add("dragover");
            });
        });
        ["dragleave", "drop"].forEach(evt => {
            photoDropzone.addEventListener(evt, (e) => {
                e.preventDefault();
                photoDropzone.classList.remove("dragover");
            });
        });
        photoDropzone.addEventListener("drop", (e) => {
            const file = e.dataTransfer?.files?.[0];
            if (file && file.type.startsWith("image/")) {
                showPhotoPreview(file, file.name);
            } else if (photoError) {
                photoError.textContent = "Please drop a valid image file (JPG, PNG, or WEBP).";
                photoError.classList.remove("hidden");
            }
        });
    }

    // Moment / Relation chip selection (waits for explicit "Match Songs to This Photo" click)
    document.querySelectorAll("[data-context]").forEach(chip => {
        chip.addEventListener("click", () => {
            const val = chip.getAttribute("data-context") || "";
            if (selectedPhotoContext === val) {
                selectedPhotoContext = "";
                chip.classList.remove("active");
            } else {
                selectedPhotoContext = val;
                document.querySelectorAll("[data-context]").forEach(c => c.classList.toggle("active", c === chip));
            }
            const gmStatus = document.getElementById("gm-status-label");
            if (gmStatus && selectedPhotoBlob) {
                gmStatus.textContent = "Ready to match";
            }
        });
    });

    photoCaptionInput?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
            e.preventDefault();
            runPhotoAnalysis();
        }
    });

    async function runPhotoAnalysis() {
        if (!selectedPhotoBlob) {
            if (photoError) {
                photoError.textContent = "Upload a photo first to match songs.";
                photoError.classList.remove("hidden");
            }
            return;
        }

        photoError?.classList.add("hidden");
        photoEmptyAnalysis?.classList.add("hidden");
        photoDna?.classList.add("hidden");
        photoLoading?.classList.remove("hidden");

        const fd = new FormData();
        fd.append("photo", selectedPhotoBlob, selectedPhotoName);
        fd.append("caption", photoCaptionInput?.value.trim() || "");
        fd.append("context", selectedPhotoContext);
        fd.append("era", photoEraSelect?.value || "mixed");

        try {
            const res = await fetch("/api/photo-playlist", { method: "POST", body: fd });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "Analysis failed");

            lastPhotoResult = data;
            state.currentResult = data;
            setThemeVibe(data.vibe);
            recordSession(data, photoCaptionInput?.value.trim() || data.photo?.scene || "Photo Match");

            const photo = data.photo || {};
            const atmo = photo.atmosphere || {};

            document.getElementById("dna-vibe-label").textContent = photo.context_matched
                ? `${data.label} · Story Matched`
                : `${data.label} · Visual Read`;
            document.getElementById("dna-scene-title").textContent = photo.scene || data.label;
            document.getElementById("dna-confidence").textContent = `${data.confidence}% Match`;
            document.getElementById("dna-reason").textContent = data.summary || "";
            const gmStatus = document.getElementById("gm-status-label");
            if (gmStatus) gmStatus.textContent = "Matched";
            const aurora = document.getElementById("dream-aurora-bg");
            if (aurora && photo.accent_hex) {
                aurora.style.background = `radial-gradient(46% 58% at 24% 38%, ${photo.accent_hex}55, transparent 70%), radial-gradient(44% 55% at 78% 60%, ${data.accent || "#8d75d6"}44, transparent 72%)`;
            }

            // Render Top #1 Pick Spotlight (playable directly from the side panel)
            const topPickEl = document.getElementById("dna-top-pick");
            const feat = data.featured;
            if (topPickEl && feat) {
                const c1 = escapeHtml(feat.gradient?.[0] || "#3a2518");
                const c2 = escapeHtml(feat.gradient?.[1] || "#d99a38");
                topPickEl.innerHTML = `
                    <div class="dtp-thumb" style="--c1:${c1};--c2:${c2};">
                        <img class="hidden" alt="">
                        <i class="fa-solid fa-music"></i>
                    </div>
                    <div class="dtp-meta">
                        <span>#1 Best Match</span>
                        <strong>${escapeHtml(feat.title)}</strong>
                        <small>${escapeHtml(feat.artist)} &middot; ${escapeHtml(feat.movie)} (${escapeHtml(feat.year)})</small>
                    </div>
                    <button type="button" class="dtp-play-btn" aria-label="Play ${escapeHtml(feat.title)}">
                        <i class="fa-solid fa-play"></i>
                    </button>
                `;
                hydrateArtwork(topPickEl.querySelector("img"), feat);
                topPickEl.onclick = () => playSong(feat, data.songs);
            }

            // Colour Palette Bar & Swatches
            const palette = photo.palette || [];
            const totalShare = palette.reduce((sum, p) => sum + (p.share || 0), 0) || 1;
            document.getElementById("dna-palette-bar").innerHTML = palette
                .map(p => `<span style="width:${(p.share / totalShare) * 100}%;background:${escapeHtml(p.hex)}" title="${escapeHtml(p.hex)} (${p.share}%)"></span>`)
                .join("");
            document.getElementById("dna-palette-swatches").innerHTML = palette
                .map(p => `<span class="swatch-chip"><span class="swatch-dot" style="background:${escapeHtml(p.hex)}"></span>${escapeHtml(p.hex)} · ${p.share}%</span>`)
                .join("");

            // Atmosphere metrics
            document.getElementById("dna-atmosphere").innerHTML = `
                <div class="atmo-tile">
                    <div class="atmo-top"><span>Lighting</span><span>${atmo.brightness_pct ?? 0}%</span></div>
                    <div class="atmo-val">${escapeHtml(atmo.lighting || "Balanced")}</div>
                    <div class="atmo-meter"><i style="width:${atmo.brightness_pct ?? 0}%"></i></div>
                </div>
                <div class="atmo-tile">
                    <div class="atmo-top"><span>Vibrancy</span><span>${atmo.saturation_pct ?? 0}%</span></div>
                    <div class="atmo-val">${escapeHtml(atmo.vibrancy || "Rich")}</div>
                    <div class="atmo-meter"><i style="width:${atmo.saturation_pct ?? 0}%"></i></div>
                </div>
                <div class="atmo-tile">
                    <div class="atmo-top"><span>Tone</span><span></span></div>
                    <div class="atmo-val">${escapeHtml(atmo.temperature || "Neutral")}</div>
                    <div class="atmo-meter"><i style="width:${atmo.contrast_pct ?? 50}%"></i></div>
                </div>
                <div class="atmo-tile">
                    <div class="atmo-top"><span>Energy</span><span>${atmo.energy_pct ?? 0}%</span></div>
                    <div class="atmo-val">${escapeHtml(atmo.energy || "Balanced")}</div>
                    <div class="atmo-meter"><i style="width:${atmo.energy_pct ?? 0}%"></i></div>
                </div>
            `;

            // Populate sleek compact song list right below (no giant Polaroid images popup, no auto-scroll)
            const plKicker = document.getElementById("photo-playlist-kicker");
            const plTitle = document.getElementById("photo-playlist-title");
            const plCount = document.getElementById("photo-track-count");
            if (plKicker) plKicker.textContent = `${data.engine} · ${data.era_label}`;
            if (plTitle) plTitle.textContent = `${photo.scene || data.label} Song List`;
            if (plCount) plCount.textContent = `${(data.songs || []).length} songs`;

            const listEl = document.getElementById("photo-song-list");
            if (listEl) {
                listEl.innerHTML = "";
                (data.songs || []).forEach((s, i) => listEl.appendChild(renderTrackRow(s, i, data.songs, true)));
                listEl.classList.remove("hidden");
            }

            photoLoading?.classList.add("hidden");
            photoDna?.classList.remove("hidden");
            photoPlaylistSection?.classList.remove("hidden");
        } catch (err) {
            photoLoading?.classList.add("hidden");
            photoEmptyAnalysis?.classList.remove("hidden");
            if (photoError) {
                photoError.textContent = err.message || "Could not analyse this image.";
                photoError.classList.remove("hidden");
            }
        }
    }

    analyzePhotoBtn?.addEventListener("click", runPhotoAnalysis);

    document.getElementById("photo-play-top-btn")?.addEventListener("click", () => {
        if (lastPhotoResult?.featured) {
            playSong(lastPhotoResult.featured, lastPhotoResult.songs);
        }
    });

    // Download crazy, uncropped, photo-adaptive Polaroid Story Card PNG
    document.getElementById("download-polaroid-btn")?.addEventListener("click", () => {
        if (!lastPhotoResult || !selectedPhotoUrl) return;
        const img = new Image();
        img.onload = () => {
            const palette = lastPhotoResult.photo?.palette || [];
            const primaryHex = lastPhotoResult.photo?.accent_hex || palette[0]?.hex || lastPhotoResult.accent || "#e8b64c";
            const secondaryHex = palette[1]?.hex || lastPhotoResult.accent || "#e37b92";
            const captionText = (photoCaptionInput?.value.trim() || lastPhotoResult.photo?.scene || lastPhotoResult.label || "A moment worth remembering").slice(0, 44);
            const dateStr = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }).toUpperCase();

            // Adaptive photo size: ZERO cropping for landscape group photos, square, OR portrait!
            const W = 900;
            const photoMaxW = 684;
            const photoMaxH = 620;
            const ratio = img.width / Math.max(img.height, 1);
            let drawW = photoMaxW;
            let drawH = Math.round(drawW / ratio);
            if (drawH > photoMaxH) {
                drawH = photoMaxH;
                drawW = Math.round(drawH * ratio);
            }
            const framePadX = 28;
            const framePadTop = 28;
            const frameMarginBottom = 158;
            const frameW = Math.max(drawW + framePadX * 2, 620);
            const frameH = drawH + framePadTop + frameMarginBottom;

            const topSpace = 96;
            const gapAfterPolaroid = 46;
            const dockH = 290;
            const bottomSpace = 68;
            const H = topSpace + frameH + gapAfterPolaroid + dockH + bottomSpace;

            const c = document.createElement("canvas");
            c.width = W;
            c.height = H;
            const ctx = c.getContext("2d");

            // 1. Dynamic blurred copy of the user's OWN photo as ambient background
            ctx.save();
            ctx.filter = "blur(46px) saturate(1.35) brightness(0.42)";
            const bgScale = Math.max((W + 120) / img.width, (H + 120) / img.height);
            const bgW = img.width * bgScale;
            const bgH = img.height * bgScale;
            ctx.drawImage(img, (W - bgW) / 2, (H - bgH) / 2, bgW, bgH);
            ctx.restore();

            // Deep cinematic vignette + image-matched aura orbs
            const vig = ctx.createLinearGradient(0, 0, 0, H);
            vig.addColorStop(0, "rgba(10,8,12,0.52)");
            vig.addColorStop(0.5, "rgba(10,8,12,0.34)");
            vig.addColorStop(1, "rgba(8,7,10,0.86)");
            ctx.fillStyle = vig;
            ctx.fillRect(0, 0, W, H);

            const orb1 = ctx.createRadialGradient(W * 0.2, H * 0.16, 10, W * 0.2, H * 0.16, 420);
            orb1.addColorStop(0, `${primaryHex}55`);
            orb1.addColorStop(1, "transparent");
            ctx.fillStyle = orb1;
            ctx.fillRect(0, 0, W, H);

            const orb2 = ctx.createRadialGradient(W * 0.85, H * 0.82, 10, W * 0.85, H * 0.82, 420);
            orb2.addColorStop(0, `${secondaryHex}44`);
            orb2.addColorStop(1, "transparent");
            ctx.fillStyle = orb2;
            ctx.fillRect(0, 0, W, H);

            // Subtle header stamp
            ctx.fillStyle = "rgba(255,255,255,0.75)";
            ctx.font = "700 15px Inter, -apple-system, sans-serif";
            ctx.fillText("DHUN  ·  MEMORY POLAROID", 70, 58);
            ctx.textAlign = "right";
            ctx.fillStyle = "rgba(255,255,255,0.58)";
            ctx.fillText(dateStr, W - 70, 58);
            ctx.textAlign = "left";

            // 2. Tilted Tactile Film-Polaroid Frame with Real Shadow
            const fx = (W - frameW) / 2;
            const fy = topSpace;
            const cx = fx + frameW / 2;
            const cy = fy + frameH / 2;

            ctx.save();
            ctx.translate(cx, cy);
            ctx.rotate(-0.028); // subtle organic ~ -1.6deg tilt
            ctx.translate(-frameW / 2, -frameH / 2);

            // Drop shadow
            ctx.shadowColor = "rgba(0,0,0,0.62)";
            ctx.shadowBlur = 52;
            ctx.shadowOffsetX = 0;
            ctx.shadowOffsetY = 26;

            // Warm vintage ivory Polaroid paper gradient
            const paperGrad = ctx.createLinearGradient(0, 0, frameW, frameH);
            paperGrad.addColorStop(0, "#fdfaf3");
            paperGrad.addColorStop(1, "#ece3d3");
            ctx.fillStyle = paperGrad;
            ctx.beginPath();
            ctx.roundRect(0, 0, frameW, frameH, 14);
            ctx.fill();

            ctx.shadowColor = "transparent";

            // Full UNCROPPED user photo inside Polaroid window
            const px = (frameW - drawW) / 2;
            const py = framePadTop;
            ctx.save();
            ctx.beginPath();
            ctx.roundRect(px, py, drawW, drawH, 6);
            ctx.clip();
            ctx.drawImage(img, px, py, drawW, drawH);
            // Tiny film sheen across photo
            const sheen = ctx.createLinearGradient(px, py, px + drawW, py + drawH);
            sheen.addColorStop(0, "rgba(255,255,255,0.08)");
            sheen.addColorStop(0.5, "transparent");
            sheen.addColorStop(1, "rgba(0,0,0,0.08)");
            ctx.fillStyle = sheen;
            ctx.fillRect(px, py, drawW, drawH);
            ctx.restore();

            // Subtle inner photo border
            ctx.strokeStyle = "rgba(0,0,0,0.12)";
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.roundRect(px, py, drawW, drawH, 6);
            ctx.stroke();

            // Colour-tinted translucent washi masking tape across top edge
            ctx.save();
            ctx.translate(frameW / 2, 2);
            ctx.rotate(0.045);
            ctx.fillStyle = `${primaryHex}88`;
            ctx.beginPath();
            ctx.roundRect(-84, -18, 168, 36, 4);
            ctx.fill();
            ctx.strokeStyle = "rgba(255,255,255,0.35)";
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.restore();

            // Polaroid bottom caption + colour dots + mood badge
            const capY = py + drawH + 58;
            ctx.fillStyle = "#1f1916";
            ctx.font = "italic 44px 'Instrument Serif', Georgia, serif";
            ctx.fillText(captionText, 36, capY);

            // Real 5-colour palette dots
            const dotY = py + drawH + 108;
            palette.slice(0, 5).forEach((p, i) => {
                ctx.fillStyle = p.hex;
                ctx.beginPath();
                ctx.arc(46 + i * 32, dotY, 10, 0, Math.PI * 2);
                ctx.fill();
                ctx.strokeStyle = "rgba(0,0,0,0.15)";
                ctx.lineWidth = 1;
                ctx.stroke();
            });

            // Mood stamp pill inside Polaroid margin
            const moodText = (lastPhotoResult.photo?.scene || lastPhotoResult.label || "").toUpperCase();
            ctx.font = "700 13px Inter, -apple-system, sans-serif";
            const badgeW = Math.min(280, ctx.measureText(moodText).width + 32);
            ctx.fillStyle = "rgba(31,25,22,0.08)";
            ctx.beginPath();
            ctx.roundRect(frameW - badgeW - 32, dotY - 17, badgeW, 34, 999);
            ctx.fill();
            ctx.fillStyle = "#3a3029";
            ctx.textAlign = "right";
            ctx.fillText(moodText, frameW - 48, dotY + 5);
            ctx.textAlign = "left";

            ctx.restore();

            // 3. Sleek Frosted Glass Mini Music Player Dock
            const dx = 66;
            const dy = topSpace + frameH + gapAfterPolaroid;
            const dw = W - 132;

            ctx.save();
            ctx.fillStyle = "rgba(18, 15, 22, 0.72)";
            ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.roundRect(dx, dy, dw, dockH, 28);
            ctx.fill();
            ctx.stroke();

            // Accent left glow stripe
            const stripe = ctx.createLinearGradient(dx, dy, dx + 260, dy);
            stripe.addColorStop(0, `${primaryHex}44`);
            stripe.addColorStop(1, "transparent");
            ctx.fillStyle = stripe;
            ctx.beginPath();
            ctx.roundRect(dx, dy, 260, dockH, 28);
            ctx.fill();

            // #1 Match Header + Live-style Waveform Bars
            const songs = (lastPhotoResult.songs || []).slice(0, 3);
            ctx.fillStyle = primaryHex;
            ctx.font = "700 13px Inter, -apple-system, sans-serif";
            ctx.fillText("SOUNDTRACK FOR THIS MEMORY", dx + 34, dy + 42);

            const barHeights = [10, 18, 12, 26, 16, 28, 14, 22, 11, 24, 15, 19, 10];
            barHeights.forEach((bh, i) => {
                ctx.fillStyle = i < 7 ? primaryHex : "rgba(255,255,255,0.25)";
                ctx.beginPath();
                ctx.roundRect(dx + dw - 140 + i * 8, dy + 36 - bh / 2, 4, bh, 2);
                ctx.fill();
            });

            // Top 3 Songs inside glass dock
            songs.forEach((s, idx) => {
                const ry = dy + 94 + idx * 66;
                const isFirst = idx === 0;
                ctx.fillStyle = isFirst ? primaryHex : "rgba(255,255,255,0.45)";
                ctx.font = `${isFirst ? "800" : "600"} 16px Inter, -apple-system, sans-serif`;
                ctx.fillText(`0${idx + 1}`, dx + 34, ry);

                ctx.fillStyle = "#ffffff";
                ctx.font = `${isFirst ? "700 26px" : "600 21px"} Inter, -apple-system, sans-serif`;
                ctx.fillText(String(s.title || "").slice(0, 34), dx + 78, ry);

                ctx.fillStyle = "rgba(255,255,255,0.62)";
                ctx.font = "400 15px Inter, -apple-system, sans-serif";
                ctx.fillText(`${String(s.artist || "").split(",")[0]} · ${s.movie} (${s.year})`.slice(0, 48), dx + 78, ry + 24);

                if (isFirst) {
                    ctx.fillStyle = primaryHex;
                    ctx.beginPath();
                    ctx.arc(dx + dw - 52, ry + 2, 24, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.fillStyle = "#140f14";
                    ctx.beginPath();
                    ctx.moveTo(dx + dw - 58, ry - 7);
                    ctx.lineTo(dx + dw - 58, ry + 11);
                    ctx.lineTo(dx + dw - 42, ry + 2);
                    ctx.closePath();
                    ctx.fill();
                }
            });
            ctx.restore();

            // Signature tagline footer
            ctx.fillStyle = "rgba(255,255,255,0.62)";
            ctx.font = "italic 26px 'Instrument Serif', Georgia, serif";
            ctx.textAlign = "center";
            ctx.fillText("Dhun — Don't just listen. Feel the music.", W / 2, H - 28);
            ctx.textAlign = "left";

            const link = document.createElement("a");
            link.download = "dhun-memory-polaroid.png";
            link.href = c.toDataURL("image/png");
            link.click();
        };
        img.src = selectedPhotoUrl;
    });

    // --------------------------------------------------------
    // Musical Love Letter Studio
    // --------------------------------------------------------
    const letterForm = document.getElementById("letter-form");
    const letterToInput = document.getElementById("letter-to");
    const letterFromInput = document.getElementById("letter-from");
    const letterEraSelect = document.getElementById("letter-era");
    const letterMessageInput = document.getElementById("letter-message");
    const letterPhotoInput = document.getElementById("letter-photo-input");
    const letterPhotoLabel = document.getElementById("letter-photo-label");
    const removeLetterPhotoBtn = document.getElementById("remove-letter-photo-btn");
    const lepPhotoWrap = document.getElementById("lep-photo-wrap");
    const lepPhotoImg = document.getElementById("lep-photo-img");
    let selectedLetterPhotoFile = null;
    let selectedLetterPhotoUrl = null;
    const autoDraftBtn = document.getElementById("auto-draft-btn");

    letterPhotoInput?.addEventListener("change", () => {
        const f = letterPhotoInput.files?.[0];
        if (!f) return;
        if (selectedLetterPhotoUrl) URL.revokeObjectURL(selectedLetterPhotoUrl);
        selectedLetterPhotoFile = f;
        selectedLetterPhotoUrl = URL.createObjectURL(f);
        if (lepPhotoImg) lepPhotoImg.src = selectedLetterPhotoUrl;
        lepPhotoWrap?.classList.remove("hidden");
        if (letterPhotoLabel) letterPhotoLabel.textContent = f.name;
        removeLetterPhotoBtn?.classList.remove("hidden");
    });

    removeLetterPhotoBtn?.addEventListener("click", () => {
        selectedLetterPhotoFile = null;
        if (selectedLetterPhotoUrl) URL.revokeObjectURL(selectedLetterPhotoUrl);
        selectedLetterPhotoUrl = null;
        if (letterPhotoInput) letterPhotoInput.value = "";
        lepPhotoWrap?.classList.add("hidden");
        if (letterPhotoLabel) letterPhotoLabel.textContent = "Attach a photo with this person";
        removeLetterPhotoBtn.classList.add("hidden");
    });
    const letterError = document.getElementById("letter-error");
    const letterResultBox = document.getElementById("letter-result-box");
    let activeOccasion = "romance";

    function updateLetterLivePreview() {
        const toName = letterToInput?.value.trim() || "Someone Special";
        const fromName = letterFromInput?.value.trim() || "You";
        const msg = letterMessageInput?.value.trim() || "Write a message on the left or click Auto-write to see your letter come alive here…";
        const toEl = document.getElementById("lep-to-name");
        const fromEl = document.getElementById("lep-from-name");
        const sealEl = document.getElementById("lep-seal");
        const msgEl = document.getElementById("lep-message-preview");
        if (toEl) toEl.textContent = toName;
        if (fromEl) fromEl.textContent = fromName;
        if (sealEl) sealEl.textContent = toName.charAt(0).toUpperCase() || "D";
        if (msgEl) msgEl.textContent = msg;
    }

    letterToInput?.addEventListener("input", updateLetterLivePreview);
    letterFromInput?.addEventListener("input", updateLetterLivePreview);
    letterMessageInput?.addEventListener("input", updateLetterLivePreview);

    document.querySelectorAll("[data-occasion]").forEach(chip => {
        chip.addEventListener("click", () => {
            activeOccasion = chip.getAttribute("data-occasion") || "romance";
            document.querySelectorAll("[data-occasion]").forEach(c => c.classList.toggle("active", c === chip));
            const occLabelEl = document.getElementById("lep-occasion");
            if (occLabelEl) occLabelEl.textContent = chip.textContent.trim();
            const vibeMap = {
                romance: "romantic", anniversary: "romantic",
                missing: "heartbreak", sorry: "heartbreak",
                friendship: "friendship", papa: "family", maa: "family", sibling: "family",
                proud: "victory", birthday: "happy"
            };
            if (vibeMap[activeOccasion]) setThemeVibe(vibeMap[activeOccasion]);
        });
    });

    autoDraftBtn?.addEventListener("click", async () => {
        const recipient = letterToInput?.value.trim() || "You";
        try {
            const res = await fetch("/api/letter-draft", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ occasion: activeOccasion, recipient })
            });
            const data = await res.json();
            if (letterMessageInput && data.message) {
                letterMessageInput.value = data.message;
                updateLetterLivePreview();
            }
        } catch (err) {
            console.error(err);
        }
    });

    letterForm?.addEventListener("submit", async (e) => {
        e.preventDefault();
        const recipient = letterToInput?.value.trim() || "";
        if (!recipient) {
            if (letterError) {
                letterError.textContent = "Please enter who this letter is for.";
                letterError.classList.remove("hidden");
            }
            return;
        }
        letterError?.classList.add("hidden");

        try {
            const fd = new FormData();
            fd.append("recipient", recipient);
            fd.append("sender", letterFromInput?.value.trim() || "Someone who cares");
            fd.append("occasion", activeOccasion);
            fd.append("era", letterEraSelect?.value || "mixed");
            fd.append("message", letterMessageInput?.value.trim() || "");
            if (selectedLetterPhotoFile) {
                fd.append("photo", selectedLetterPhotoFile, selectedLetterPhotoFile.name);
            }
            const res = await fetch("/api/letters", {
                method: "POST",
                body: fd
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "Could not create letter");

            const fullUrl = `${window.location.origin}${data.url}`;
            document.getElementById("generated-letter-url").value = fullUrl;
            document.getElementById("open-letter-link-btn").href = data.url;
            document.getElementById("wa-letter-link-btn").href = `https://wa.me/?text=${encodeURIComponent(`I made a Musical Letter for you on Dhun 💌\n${fullUrl}`)}`;
            document.getElementById("letter-created-songs").innerHTML = (data.songs || [])
                .map((s, i) => `<div class="lps-item"><strong>0${i + 1} · ${escapeHtml(s.title)}</strong><span>${escapeHtml(s.artist.split(",")[0])}</span></div>`)
                .join("");

            if (letterMessageInput && !letterMessageInput.value.trim()) {
                letterMessageInput.value = data.message;
                updateLetterLivePreview();
            }

            letterResultBox?.classList.remove("hidden");
            loadSavedLetters();
        } catch (err) {
            if (letterError) {
                letterError.textContent = err.message || "Failed to create link.";
                letterError.classList.remove("hidden");
            }
        }
    });

    document.getElementById("copy-letter-url-btn")?.addEventListener("click", (e) => {
        const val = document.getElementById("generated-letter-url")?.value || "";
        if (!val) return;
        navigator.clipboard?.writeText(val).then(() => {
            e.currentTarget.textContent = "Copied!";
            setTimeout(() => { e.currentTarget.textContent = "Copy"; }, 1600);
        });
    });

    async function loadSavedLetters() {
        const grid = document.getElementById("saved-letters-grid");
        if (!grid) return;
        try {
            const res = await fetch("/api/letters");
            const data = await res.json();
            const items = data.letters || [];
            if (items.length === 0) {
                grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><i class="fa-regular fa-envelope"></i><p>Seal your first Musical Love Letter above to get a shareable link.</p></div>`;
                return;
            }
            grid.innerHTML = items.map(l => {
                const absUrl = `${window.location.origin}${l.url}`;
                return `
                    <article class="letter-archive-card">
                        <div class="lac-top">
                            <span>${escapeHtml(l.occasion_label)}</span>
                            <span>${escapeHtml(l.created_at)}</span>
                        </div>
                        <h3>For ${escapeHtml(l.recipient)}</h3>
                        <p>${escapeHtml(l.message)}</p>
                        <div class="lac-actions">
                            <a href="${escapeHtml(l.url)}" target="_blank" rel="noopener noreferrer">Open &rarr;</a>
                            <button type="button" data-copy-url="${escapeHtml(absUrl)}">Copy Link</button>
                            <button type="button" class="lac-delete-btn" data-delete-letter="${escapeHtml(l.id)}" data-recipient="${escapeHtml(l.recipient)}" aria-label="Delete letter for ${escapeHtml(l.recipient)}">
                                <i class="fa-regular fa-trash-can"></i> Delete
                            </button>
                        </div>
                    </article>
                `;
            }).join("");
            grid.querySelectorAll("[data-copy-url]").forEach(btn => {
                btn.addEventListener("click", () => {
                    navigator.clipboard?.writeText(btn.getAttribute("data-copy-url") || "").then(() => {
                        btn.textContent = "Copied!";
                        setTimeout(() => { btn.textContent = "Copy Link"; }, 1400);
                    });
                });
            });
            grid.querySelectorAll("[data-delete-letter]").forEach(btn => {
                btn.addEventListener("click", async () => {
                    const id = btn.getAttribute("data-delete-letter") || "";
                    const recipient = btn.getAttribute("data-recipient") || "this person";
                    if (!id) return;
                    if (!confirm(`Delete letter for ${recipient} and disable its shareable link?`)) return;
                    btn.disabled = true;
                    btn.textContent = "Deleting...";
                    try {
                        const res = await fetch(`/api/letters/${encodeURIComponent(id)}`, { method: "DELETE" });
                        if (!res.ok) throw new Error("Delete failed");
                        const genUrlInput = document.getElementById("generated-letter-url");
                        if (genUrlInput && genUrlInput.value.includes(`/letter/${id}`)) {
                            genUrlInput.value = "";
                            document.getElementById("letter-result-box")?.classList.add("hidden");
                        }
                        await loadSavedLetters();
                    } catch (err) {
                        console.error(err);
                        btn.disabled = false;
                        btn.innerHTML = `<i class="fa-regular fa-trash-can"></i> Delete`;
                        alert("Could not delete this letter. Please try again.");
                    }
                });
            });
        } catch (err) {
            console.error(err);
        }
    }

    // Boot
    updateSavedBadge();
    renderQuizStep();
    renderLibrary();
    renderPlaylistsView();
    loadForYou();
});
