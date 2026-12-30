import React, {
  Suspense,
  lazy,
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import { useDispatch, useSelector } from "react-redux";

import {
  Search,
  MapPin,
  Wind,
  CircleAlert,
  Clock,
  X,
  Sun,
  Moon,
  LoaderCircle,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

import {
  clearError,
  fetchWeatherByCity,
  fetchWeatherByCoords,
  selectError,
  selectStatus,
  selectWeather,
  STALE_AFTER,
} from "./store/weatherSlice";

import ForecastList from "./components/ForecastList";
import WeatherDetails from "./components/WeatherDetails";

import "./App.css";
import logo from "./assets/logo.png";

const WeatherChart = lazy(() => import("./components/WeatherChart"));
const WeatherMap = lazy(() => import("./components/WeatherMap"));

const DEBOUNCE_DELAY = 450;
const MIN_SEARCH_LENGTH = 2;

const PanelFallback = memo(function PanelFallback() {
  return <div className="skeleton skeleton-panel" aria-hidden="true" />;
});

// --------------------------------------------------
// Forecast carousel (7 / 10 days)
//
// Wraps <ForecastList /> and enhances the `.forecast-grid` it renders:
// arrows, dots, progress bar, keyboard support and a slide-in animation
// whenever the number of cards changes (7 ↔ 10 days).
// No changes to ForecastList are required, as long as it renders
// `.forecast-grid` > `.forecast-item`.
// --------------------------------------------------

const PAGE_RATIO = 0.85;

const ForecastCarousel = memo(function ForecastCarousel({ children }) {
  const rootRef = useRef(null);
  const trackRef = useRef(null);
  const goToRef = useRef(() => {});

  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);
  const [pages, setPages] = useState(1);
  const [active, setActive] = useState(0);
  const [progress, setProgress] = useState(1);
  const [arrowTop, setArrowTop] = useState(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;

    let track = null;
    let itemCount = 0;
    let switchTimer = null;
    let frame = 0;
    let resizeObserver = null;

    const pageWidth = () => (track ? track.clientWidth * PAGE_RATIO : 0);

    const measure = () => {
      if (!track) return;

      const max = Math.max(0, track.scrollWidth - track.clientWidth);
      const ratio = max > 0 ? track.scrollLeft / max : 1;
      const pageCount = Math.max(
        1,
        Math.ceil(track.scrollWidth / Math.max(1, pageWidth())),
      );
      const visible = track.clientWidth / Math.max(1, track.scrollWidth);

      setCanPrev(track.scrollLeft > 4);
      setCanNext(track.scrollLeft < max - 4);
      setPages(pageCount);
      setActive(Math.round(ratio * (pageCount - 1)));
      setProgress(Math.min(1, visible + ratio * (1 - visible)));

      const trackBox = track.getBoundingClientRect();
      const rootBox = root.getBoundingClientRect();
      setArrowTop(trackBox.top - rootBox.top + trackBox.height / 2);
    };

    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };

    const onKeyDown = (event) => {
      if (event.key === "ArrowRight") {
        track.scrollBy({ left: pageWidth() / 3, behavior: "smooth" });
      } else if (event.key === "ArrowLeft") {
        track.scrollBy({ left: -pageWidth() / 3, behavior: "smooth" });
      }
    };

    const attach = () => {
      const next = root.querySelector(".forecast-grid");
      if (next === track) return;

      // detach from previous track
      if (track) {
        track.removeEventListener("scroll", onScroll);
        track.removeEventListener("keydown", onKeyDown);
        resizeObserver?.disconnect();
      }

      track = next;
      trackRef.current = track;
      if (!track) return;

      itemCount = track.children.length;
      track.tabIndex = 0;
      track.setAttribute("aria-label", "Howa çaklamasy karuseli");
      track.addEventListener("scroll", onScroll, { passive: true });
      track.addEventListener("keydown", onKeyDown);

      resizeObserver = new ResizeObserver(measure);
      resizeObserver.observe(track);
      measure();
    };

    // 7 ↔ 10 day switch: reset position and play the slide-in animation
    const onMutation = () => {
      attach();
      if (!track) return;

      const count = track.children.length;

      if (count !== itemCount) {
        itemCount = count;
        track.scrollTo({ left: 0 });
        track.classList.add("is-switching");

        clearTimeout(switchTimer);
        switchTimer = setTimeout(
          () => track?.classList.remove("is-switching"),
          700,
        );
      }

      measure();
    };

    goToRef.current = (left) => track?.scrollTo({ left, behavior: "smooth" });

    attach();

    const mutationObserver = new MutationObserver(onMutation);
    mutationObserver.observe(root, { childList: true, subtree: true });

    window.addEventListener("resize", measure);

    return () => {
      mutationObserver.disconnect();
      resizeObserver?.disconnect();
      window.removeEventListener("resize", measure);
      cancelAnimationFrame(frame);
      clearTimeout(switchTimer);

      if (track) {
        track.removeEventListener("scroll", onScroll);
        track.removeEventListener("keydown", onKeyDown);
      }
    };
  }, []);

  const scrollByPage = useCallback((direction) => {
    const track = trackRef.current;
    if (!track) return;

    track.scrollBy({
      left: direction * track.clientWidth * PAGE_RATIO,
      behavior: "smooth",
    });
  }, []);

  const goToPage = useCallback(
    (index) => {
      const track = trackRef.current;
      if (!track) return;

      const max = Math.max(0, track.scrollWidth - track.clientWidth);
      goToRef.current(pages > 1 ? (max / (pages - 1)) * index : 0);
    },
    [pages],
  );

  const arrowStyle = arrowTop == null ? undefined : { top: `${arrowTop}px` };

  return (
    <>
      <div className="forecast-carousel" ref={rootRef}>
        <button
          type="button"
          className="carousel-btn carousel-btn--prev"
          style={arrowStyle}
          onClick={() => scrollByPage(-1)}
          disabled={!canPrev}
          aria-label="Öňki günler"
        >
          <ChevronLeft size={20} aria-hidden="true" />
        </button>

        {children}

        <button
          type="button"
          className="carousel-btn carousel-btn--next"
          style={arrowStyle}
          onClick={() => scrollByPage(1)}
          disabled={!canNext}
          aria-label="Indiki günler"
        >
          <ChevronRight size={20} aria-hidden="true" />
        </button>
      </div>

      {pages > 1 && (
        <div className="carousel-dots">
          {Array.from({ length: pages }, (_, index) => (
            <button
              key={index}
              type="button"
              className={`carousel-dot${index === active ? " is-active" : ""}`}
              aria-label={`${index + 1}-nji sahypa`}
              aria-current={index === active}
              onClick={() => goToPage(index)}
            />
          ))}
        </div>
      )}

      <div className="carousel-progress" aria-hidden="true">
        <span style={{ "--carousel-progress": progress.toFixed(3) }} />
      </div>
    </>
  );
});

// --------------------------------------------------
// Weather information
// --------------------------------------------------

const getWeatherInfo = (code) => {
  const value = Number(code);

  if (value === 0) {
    return { type: "sunny", label: "Açyk we güneşli" };
  }

  if (value === 1) {
    return { type: "partly-cloudy", label: "Esasan açyk" };
  }

  if (value === 2) {
    return { type: "partly-cloudy", label: "Az bulutly" };
  }

  if (value === 3) {
    return { type: "cloudy", label: "Bulutly" };
  }

  if (value === 45 || value === 48) {
    return { type: "fog", label: "Dumanly" };
  }

  if (value >= 51 && value <= 57) {
    return { type: "rain", label: "Çisňäp dur" };
  }

  if (value >= 61 && value <= 67) {
    return { type: "rain", label: "Ýagyşly" };
  }

  if (value >= 71 && value <= 77) {
    return { type: "snow", label: "Gar ýagýar" };
  }

  if (value >= 80 && value <= 82) {
    return { type: "rain", label: "Çabga ýagyş" };
  }

  if (value === 85 || value === 86) {
    return { type: "snow", label: "Gar çabgasy" };
  }

  if (value >= 95 && value <= 99) {
    return { type: "storm", label: "Ýyldyrymly tupan" };
  }

  return { type: "cloudy", label: "Howa ýagdaýy" };
};

// --------------------------------------------------
// Animated weather scene
// --------------------------------------------------

const WeatherAnimation = memo(function WeatherAnimation({ code }) {
  const weather = getWeatherInfo(code);

  return (
    <div
      className={`weather-scene weather-scene--${weather.type}`}
      role="img"
      aria-label={`Howa ýagdaýy: ${weather.label}`}
    >
      <div className="weather-scene__sky">
        {weather.type === "sunny" && (
          <>
            <div className="weather-sun">
              <span className="weather-sun__core" />
            </div>

            <div className="weather-sun-glow" />
          </>
        )}

        {weather.type === "partly-cloudy" && (
          <>
            <div className="weather-sun weather-sun--small">
              <span className="weather-sun__core" />
            </div>

            <div className="weather-cloud weather-cloud--front" />
            <div className="weather-cloud weather-cloud--back" />
          </>
        )}

        {weather.type === "cloudy" && (
          <>
            <div className="weather-cloud weather-cloud--back" />
            <div className="weather-cloud weather-cloud--front" />
            <div className="weather-cloud weather-cloud--third" />
          </>
        )}

        {weather.type === "rain" && (
          <>
            <div className="weather-cloud weather-cloud--rain" />

            <div className="rain-drops">
              {Array.from({ length: 18 }, (_, i) => (
                <span
                  key={i}
                  className="rain-drop"
                  style={{
                    "--drop-index": i,
                    "--drop-delay": `${(i % 6) * -0.22}s`,
                  }}
                />
              ))}
            </div>
          </>
        )}

        {weather.type === "snow" && (
          <>
            <div className="weather-cloud weather-cloud--snow" />

            <div className="snow-particles">
              {Array.from({ length: 20 }, (_, i) => (
                <span
                  key={i}
                  className="snow-particle"
                  style={{
                    "--snow-index": i,
                    "--snow-delay": `${(i % 7) * -0.6}s`,
                  }}
                />
              ))}
            </div>
          </>
        )}

        {weather.type === "storm" && (
          <>
            <div className="weather-cloud weather-cloud--storm" />

            <div className="storm-rain">
              {Array.from({ length: 16 }, (_, i) => (
                <span
                  key={i}
                  className="rain-drop"
                  style={{
                    "--drop-index": i,
                    "--drop-delay": `${(i % 5) * -0.2}s`,
                  }}
                />
              ))}
            </div>

            <div className="lightning">
              <span />
            </div>
          </>
        )}

        {weather.type === "fog" && (
          <div className="fog-layers">
            <span />
            <span />
            <span />
          </div>
        )}

        <div className="weather-scene__ground" />
      </div>

      <div className="weather-scene__caption">
        <span className="weather-scene__indicator" />
        {weather.label}
      </div>
    </div>
  );
});

// --------------------------------------------------
// Main application
// --------------------------------------------------

export default function App() {
  const dispatch = useDispatch();

  // Redux state
  const data = useSelector(selectWeather);
  const status = useSelector(selectStatus);
  const error = useSelector(selectError);

  // Local state
  const [query, setQuery] = useState("");
  const [geoError, setGeoError] = useState("");
  const [isLocating, setIsLocating] = useState(false);

  const isLoading = status === "loading";
  const message = geoError || error;

  // Request control
  const debounceRef = useRef(null);
  const lastSearchRef = useRef("");
  const searchSequenceRef = useRef(0);
  const startedRef = useRef(false);
  const locatingRef = useRef(false);

  // Initial data freshness
  const [initial] = useState(() => {
    if (!data?.updatedAt) return null;

    const updatedTime = Date.parse(data.updatedAt);

    return {
      at: data.updatedAt,
      stale:
        !Number.isFinite(updatedTime) || Date.now() - updatedTime > STALE_AFTER,
    };
  });

  // ------------------------------------------------
  // Initial weather loading
  // ------------------------------------------------

  useEffect(() => {
    if (startedRef.current) return;

    startedRef.current = true;

    if (!data) {
      dispatch(fetchWeatherByCity("Ashgabat"));
      return;
    }

    if (initial?.stale && data.coords) {
      dispatch(
        fetchWeatherByCoords({
          lat: data.coords.lat,
          lon: data.coords.lon,
          cityName: data.city,
          country: data.country,
        }),
      );
    }
  }, [dispatch, data, initial]);

  // ------------------------------------------------
  // Search function
  // ------------------------------------------------

  const executeSearch = useCallback(
    (value) => {
      const normalized = value.trim().replace(/\s+/g, " ");
      const searchKey = normalized.toLocaleLowerCase();

      if (normalized.length < MIN_SEARCH_LENGTH) {
        return;
      }

      // Prevent duplicate searches
      if (lastSearchRef.current === searchKey) {
        return;
      }

      lastSearchRef.current = searchKey;
      searchSequenceRef.current += 1;

      setGeoError("");
      dispatch(clearError());

      dispatch(fetchWeatherByCity(normalized));
    },
    [dispatch],
  );

  // ------------------------------------------------
  // Debounced search
  // ------------------------------------------------

  const handleQueryChange = useCallback(
    (event) => {
      const value = event.target.value;

      setQuery(value);

      // Clear previous timer
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }

      const normalized = value.trim().replace(/\s+/g, " ");

      if (normalized.length < MIN_SEARCH_LENGTH) {
        return;
      }

      // Do not request the same query again
      if (normalized.toLocaleLowerCase() === lastSearchRef.current) {
        return;
      }

      debounceRef.current = setTimeout(() => {
        executeSearch(normalized);
      }, DEBOUNCE_DELAY);
    },
    [executeSearch],
  );

  // Cleanup debounce timer
  useEffect(() => {
    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }
    };
  }, []);

  // ------------------------------------------------
  // Manual search: Enter / Search button
  // ------------------------------------------------

  const handleSearch = useCallback(
    (event) => {
      event.preventDefault();

      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }

      executeSearch(query);
    },
    [executeSearch, query],
  );

  // ------------------------------------------------
  // Geolocation
  // ------------------------------------------------

  const handleGeolocation = useCallback(() => {
    if (locatingRef.current) return;

    setGeoError("");
    dispatch(clearError());

    if (!navigator.geolocation) {
      setGeoError("Brauzeriňiz geolokasiýany goldamaýar.");
      return;
    }

    locatingRef.current = true;
    setIsLocating(true);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        locatingRef.current = false;
        setIsLocating(false);

        // Reset duplicate search guard
        lastSearchRef.current = "";

        dispatch(
          fetchWeatherByCoords({
            lat: position.coords.latitude,
            lon: position.coords.longitude,
          }),
        );
      },

      (geoPositionError) => {
        locatingRef.current = false;
        setIsLocating(false);

        if (geoPositionError.code === 1) {
          setGeoError(
            "Geolokasiýa rugsat berilmedi. Brauzeriň sazlamalaryndan rugsat beriň.",
          );
        } else if (geoPositionError.code === 2) {
          setGeoError("Ýerleşýän ýeriňizi kesgitläp bolmady.");
        } else if (geoPositionError.code === 3) {
          setGeoError("Geolokasiýa wagty gutardy. Täzeden synanyşyň.");
        } else {
          setGeoError("Geolokasiýa wagtynda näsazlyk ýüze çykdy.");
        }
      },

      {
        enableHighAccuracy: false,
        timeout: 10000,
        maximumAge: 60000,
      },
    );
  }, [dispatch]);

  // ------------------------------------------------
  // Theme
  // ------------------------------------------------

  const [theme, setTheme] = useState(() => {
    try {
      const savedTheme = localStorage.getItem("weather-theme");

      if (savedTheme === "light" || savedTheme === "dark") {
        return savedTheme;
      }

      return window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light";
    } catch {
      return "light";
    }
  });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;

    try {
      localStorage.setItem("weather-theme", theme);
    } catch {
      // Theme remains active for the current session.
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((current) => (current === "light" ? "dark" : "light"));
  }, []);

  // ------------------------------------------------
  // Error handling
  // ------------------------------------------------

  const handleCloseError = useCallback(() => {
    setGeoError("");
    dispatch(clearError());
  }, [dispatch]);

  // ------------------------------------------------
  // Weather information
  // ------------------------------------------------

  const isStale = Boolean(initial?.stale && data?.updatedAt === initial.at);

  const weatherCode =
    data?.current?.weather_code ??
    data?.current?.weathercode ??
    data?.current?.weatherCode ??
    data?.current?.code ??
    3;

  // ------------------------------------------------
  // UI
  // ------------------------------------------------

  return (
    <div className="app">
      <div className="container">
        {/* Header */}
        <header className="header">
          <h1 className="title">
            <img src={logo} alt="Weather dashboard" className="logo" />
          </h1>

          {/* Search */}
          <form onSubmit={handleSearch} className="search-form" role="search">
            <div className="search-box">
              <Search size={16} className="search-icon" aria-hidden="true" />

              <input
                type="search"
                value={query}
                maxLength={80}
                autoComplete="off"
                spellCheck="false"
                onChange={handleQueryChange}
                placeholder="Şäher ýa-da ýurt gözläň..."
                aria-label="Şäher ýa-da ýurt gözlegi"
                className="search-input"
              />

              <button
                type="submit"
                className="search-submit"
                aria-label="Gözle"
                disabled={query.trim().length < MIN_SEARCH_LENGTH}
              >
                <Search size={16} aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={handleGeolocation}
                disabled={isLoading || isLocating}
                className="geo-btn"
                aria-label="Meniň ýerim"
                title="Meniň ýerleşýän ýerimi görkez"
              >
                {isLocating ? (
                  <LoaderCircle
                    size={16}
                    className="animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <MapPin size={16} aria-hidden="true" />
                )}

                <span>{isLocating ? "Kesgitlenýär..." : "Meniň ýerim"}</span>
              </button>
            </div>
          </form>

          {/* Theme */}
          <button
            type="button"
            className="theme-toggle"
            onClick={toggleTheme}
            aria-label={
              theme === "light" ? "Garaňky tema geç" : "Ýagty tema geç"
            }
            title={theme === "light" ? "Dark mode" : "Light mode"}
          >
            {theme === "light" ? (
              <Moon size={19} aria-hidden="true" />
            ) : (
              <Sun size={19} aria-hidden="true" />
            )}
          </button>
        </header>

        {/* Loading announcement */}
        <div aria-live="polite" className="sr-only">
          {isLoading ? "Maglumat ýüklenýär" : ""}
        </div>

        {/* Initial loading skeleton */}
        {isLoading && !data && (
          <div className="grid" aria-hidden="true">
            <div className="skeleton skeleton-hero col-span-12" />
            <div className="skeleton skeleton-panel col-span-7" />
            <div className="skeleton skeleton-panel col-span-5" />
          </div>
        )}

        {/* Error */}
        {message && (
          <div role="alert" className="alert-error alert-row">
            <CircleAlert size={18} aria-hidden="true" />

            <span>{message}</span>

            <button
              type="button"
              className="alert-close"
              aria-label="Ýalňyşlyk habaryny ýap"
              onClick={handleCloseError}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Weather dashboard */}
        {data && (
          <main className="grid" aria-busy={isLoading}>
            {/* Current weather — location + giant temperature on the left,
                animated scene on the right */}
            <section className="card card-hero col-span-12">
              <div className="hero-content">
                <div className="hero-location">
                  <div>
                    <div className="status-badge">
                      <span className="status-dot" />

                      <span>
                        {isLoading
                          ? "Täzelenýär..."
                          : isStale
                            ? "Köne maglumat"
                            : "Häzirki ýagdaý"}
                      </span>
                    </div>

                    <h2 className="city-title">
                      {data.city}
                      {data.country ? `, ${data.country}` : ""}
                    </h2>

                    <p className="updated-at alert-row">
                      <Clock size={13} aria-hidden="true" />

                      <span>
                        Soňky täzelenme:{" "}
                        {new Date(data.updatedAt).toLocaleString()}
                      </span>
                    </p>
                  </div>

                  <div className="hero-metrics">
                    <div className="temp-value">
                      {Math.round(data.current.temperature)}
                      <span className="temp-unit">°C</span>
                    </div>

                    <div className="wind-box">
                      <div className="wind-label">Ýel tizligi</div>

                      <div className="wind-value alert-row">
                        <Wind size={18} aria-hidden="true" />

                        <span>{data.current.windspeed} km/sag</span>
                      </div>
                    </div>
                  </div>
                </div>

                <WeatherAnimation code={weatherCode} />
              </div>

              {/* Background refresh indicator */}
              {isLoading && (
                <div className="weather-refresh-indicator" role="status">
                  <LoaderCircle size={14} className="animate-spin" />
                  <span>Maglumat täzelenýär...</span>
                </div>
              )}
            </section>

            {/* Forecast carousel (7 / 10 days) */}
            <section className="card col-span-12">
              <ForecastCarousel>
                <ForecastList />
              </ForecastCarousel>
            </section>

            {/* Chart */}
            <section className="card card-embed col-span-7">
              <Suspense fallback={<PanelFallback />}>
                <WeatherChart />
              </Suspense>
            </section>

            {/* Map */}
            <section className="card card-embed col-span-5">
              <Suspense fallback={<PanelFallback />}>
                <WeatherMap />
              </Suspense>
            </section>

            {/* Details */}
            <section className="card col-span-12">
              <WeatherDetails />
            </section>
          </main>
        )}
      </div>
    </div>
  );
}
