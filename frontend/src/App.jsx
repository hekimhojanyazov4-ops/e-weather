import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Search, MapPin, Wind, CircleAlert, Clock, X } from "lucide-react";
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

// Heavy libraries (recharts, leaflet) load only when needed, after first paint.
const WeatherChart = lazy(() => import("./components/WeatherChart"));
const WeatherMap = lazy(() => import("./components/WeatherMap"));

const PanelFallback = () => <div className="skeleton skeleton-panel" aria-hidden="true" />;

export default function App() {
  const [query, setQuery] = useState("");
  const [geoError, setGeoError] = useState("");
  const dispatch = useDispatch();
  const data = useSelector(selectWeather);
  const status = useSelector(selectStatus);
  const error = useSelector(selectError);
  const started = useRef(false);
  // Snapshot taken once at mount: was the saved data old when the app opened?
  const [initial] = useState(() =>
    data ? { at: data.updatedAt, stale: Date.now() - Date.parse(data.updatedAt) > STALE_AFTER } : null,
  );

  // Load once: default city if nothing saved, otherwise refresh saved data when it is old.
  useEffect(() => {
    if (started.current) return; // StrictMode runs effects twice in dev
    started.current = true;
    if (!data) {
      dispatch(fetchWeatherByCity("Ashgabat"));
    } else if (initial?.stale) {
      dispatch(
        fetchWeatherByCoords({
          lat: data.coords.lat,
          lon: data.coords.lon,
          cityName: data.city,
          country: data.country,
        }),
      );
    }
  }, [data, initial, dispatch]);

  const handleSearch = (e) => {
    e.preventDefault();
    setGeoError("");
    if (query.trim()) dispatch(fetchWeatherByCity(query));
  };

  const handleGeolocation = useCallback(() => {
    setGeoError("");
    if (!navigator.geolocation) {
      setGeoError("Brauzeriňiz geolokasiýany goldamaýar.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        dispatch(fetchWeatherByCoords({ lat: pos.coords.latitude, lon: pos.coords.longitude })),
      () => setGeoError("Geolokasiýa rugsat berilmedi. Brauzeriň sazlamalaryndan rugsat beriň."),
      { timeout: 10000, maximumAge: 60000 },
    );
  }, [dispatch]);

  const isLoading = status === "loading";
  const message = geoError || error;
  const isStale = Boolean(initial?.stale && data?.updatedAt === initial.at);

  return (
    <div className="app">
      <div className="container">
        <header className="header">
          <h1 className="title">Howa Maglumaty</h1>

          <form onSubmit={handleSearch} className="search-form" role="search">
            <input
              type="search"
              value={query}
              maxLength={80}
              autoComplete="off"
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Şäher gözläň (mysal: Mary)..."
              aria-label="Şäheriň ady"
              className="search-input"
            />
            <div className="actions">
              <button type="submit" disabled={isLoading || !query.trim()} className="btn btn-primary">
                <Search size={16} aria-hidden="true" />
                <span>{isLoading ? "Gözlenýär..." : "Gözle"}</span>
              </button>
              <button type="button" onClick={handleGeolocation} disabled={isLoading} className="btn btn-secondary">
                <MapPin size={16} aria-hidden="true" />
                <span>Meniň ýerim</span>
              </button>
            </div>
          </form>
        </header>

        <div aria-live="polite" className="sr-only">
          {isLoading ? "Maglumat ýüklenýär" : ""}
        </div>

        {isLoading && !data && (
          <div className="grid" aria-hidden="true">
            <div className="skeleton skeleton-hero col-span-12" />
            <div className="skeleton skeleton-panel col-span-7" />
            <div className="skeleton skeleton-panel col-span-5" />
          </div>
        )}

        {message && (
          <div role="alert" className="alert-error alert-row">
            <CircleAlert size={18} aria-hidden="true" />
            <span>{message}</span>
            <button
              type="button"
              className="alert-close"
              aria-label="Ýalňyşlyk habaryny ýap"
              onClick={() => {
                setGeoError("");
                dispatch(clearError());
              }}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        )}

        {data && (
          <main className="grid" aria-busy={isLoading}>
            <section className="card card-hero col-span-12">
              <div className="hero-content">
                <div>
                  <div className="status-badge">
                    <span className="status-dot" />
                    <span>{isLoading ? "Täzelenýär…" : isStale ? "Köne maglumat" : "Häzirki ýagdaý"}</span>
                  </div>
                  <h2 className="city-title">
                    {data.city}
                    {data.country ? `, ${data.country}` : ""}
                  </h2>
                  <p className="updated-at alert-row">
                    <Clock size={13} aria-hidden="true" />
                    <span>Soňky täzelenme: {new Date(data.updatedAt).toLocaleString()}</span>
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
            </section>

            <section className="card col-span-12">
              <ForecastList />
            </section>

            <section className="card card-embed col-span-7">
              <Suspense fallback={<PanelFallback />}>
                <WeatherChart />
              </Suspense>
            </section>

            <section className="card card-embed col-span-5">
              <Suspense fallback={<PanelFallback />}>
                <WeatherMap />
              </Suspense>
            </section>

            <section className="card col-span-12">
              <WeatherDetails />
            </section>
          </main>
        )}
      </div>
    </div>
  );
}
