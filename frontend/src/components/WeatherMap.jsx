
import React, { useCallback, useEffect, useRef, useState } from "react";

import { useDispatch, useSelector } from "react-redux";

import L from "leaflet";
import "leaflet/dist/leaflet.css";

import { Maximize2, Minimize2, Crosshair } from "lucide-react";

import { fetchWeatherByCoords } from "../store/weatherSlice";

// ============================================================
// CONFIGURATION
// ============================================================

const DEFAULT_CENTER = {
    lat: 37.95,
    lon: 58.38,
};

const DEFAULT_ZOOM = 10;
const LOCATE_ZOOM = 13;

const ACCENT = "#0284c7";

const LOCATION_OPTIONS = {
    setView: false,
    maxZoom: 14,
    enableHighAccuracy: true,
    timeout: 10000,
    maximumAge: 60000,
};

// ============================================================
// TEXT
// ============================================================

const TEXT = {
    title: "Karta (Geolokasiýa)",

    locate: "Kartada tap",
    locating: "Gözlenýär…",

    expand: "Ulalt",
    collapse: "Kiçelt",

    expandTitle: "Uly ekranda aç",
    collapseTitle: "Kiçelt (Esc)",

    hint: "Kartany süýşüriň ýa-da islendik ýere basyp, howany görüň.",

    hintExpanded: "Çykmak üçin «Kiçelt» düwmesine ýa-da Esc basyň.",

    picked: (lat, lon) => `Saýlanan ýer (${lat.toFixed(2)}, ${lon.toFixed(2)})`,

    myLocation: "Enjamyň ýeri",

    locateError:
        "Ýeriňiz anyklanmady. Brauzeriň ýerleşiş rugsadyny açyp, täzeden synanyşyň.",

    permissionError:
        "Ýerleşiş rugsady berilmedi. Brauzeriň sazlamalaryndan rugsat beriň.",

    unavailableError: "Ýerleşiş hyzmaty häzirki wagtda elýeterli däl.",

    timeoutError: "Ýerleşişi anyklamak üçin wagt gutardy. Täzeden synanyşyň.",

    secureContextError: "Geolokasiýa üçin HTTPS ýa-da localhost gerek.",

    weatherError: "Howa maglumatyny alyp bolmady.",
};

// ============================================================
// HELPERS
// ============================================================

const isValidCoords = (lat, lon) =>
    Number.isFinite(Number(lat)) &&
    Number.isFinite(Number(lon)) &&
    Math.abs(Number(lat)) <= 90 &&
    Math.abs(Number(lon)) <= 180;

const getZoom = (zoom) => {
    const value = Number(zoom);

    return Number.isFinite(value)
        ? Math.min(18, Math.max(2, value))
        : DEFAULT_ZOOM;
};

const formatTemperature = (temperature) => {
    const value = Number(temperature);

    return Number.isFinite(value) ? `${Math.round(value)}°C` : "—";
};

const formatWind = (windspeed) => {
    const value = Number(windspeed);

    return Number.isFinite(value) ? `${value} km/sag` : "—";
};

// ============================================================
// POPUP
// ============================================================

function buildPopup(data) {
    const root = document.createElement("div");

    const name = document.createElement("strong");

    name.textContent = [data.city, data.country].filter(Boolean).join(", ");

    const temperature = document.createElement("div");

    temperature.textContent = `Temperatura: ${formatTemperature(
        data.current?.temperature,
    )}`;

    const wind = document.createElement("div");

    wind.textContent = `Ýel: ${formatWind(data.current?.windspeed)}`;

    root.append(name, temperature, wind);

    return root;
}

// ============================================================
// TOOLTIP
// ============================================================

function buildTooltip(data) {
    const label = document.createElement("span");

    label.textContent = [data.city, data.country].filter(Boolean).join(", ");

    return label;
}

// ============================================================
// GEOLOCATION ERROR
// ============================================================

function getLocationError(error) {
    if (!error) {
        return TEXT.locateError;
    }

    switch (error.code) {
        case 1:
            return TEXT.permissionError;

        case 2:
            return TEXT.unavailableError;

        case 3:
            return TEXT.timeoutError;

        default:
            return TEXT.locateError;
    }
}

// ============================================================
// COMPONENT
// ============================================================

export default function WeatherMap() {
    const dispatch = useDispatch();

    const data = useSelector((state) => state.weather.data);

    // ========================================================
    // STATE
    // ========================================================

    const [isExpanded, setIsExpanded] = useState(false);

    const [isLocating, setIsLocating] = useState(false);

    const [locateError, setLocateError] = useState("");

    // ========================================================
    // REFS
    // ========================================================

    const mapRef = useRef(null);

    const mapInstance = useRef(null);

    const markerRef = useRef(null);

    const accuracyRef = useRef(null);

    const locatingRef = useRef(false);

    const locateHandlersRef = useRef(null);

    const resizeTimerRef = useRef(null);

    // ========================================================
    // WEATHER REQUEST
    // ========================================================

    const loadWeather = useCallback(
        (lat, lon, cityName, mapZoom = DEFAULT_ZOOM) => {
            if (!isValidCoords(lat, lon)) {
                return;
            }

            return dispatch(
                fetchWeatherByCoords({
                    lat: Number(lat),
                    lon: Number(lon),
                    cityName,
                    mapZoom,
                }),
            );
        },
        [dispatch],
    );

    // ========================================================
    // LOCATION STATE
    // ========================================================

    const resetLocationState = useCallback(() => {
        locatingRef.current = false;

        setIsLocating(false);
    }, []);

    // ========================================================
    // REMOVE LOCATION LISTENERS
    // ========================================================

    const removeLocationListeners = useCallback(() => {
        const map = mapInstance.current;

        const handlers = locateHandlersRef.current;

        if (!map || !handlers) return;

        map.off("locationfound", handlers.onFound);

        map.off("locationerror", handlers.onError);

        locateHandlersRef.current = null;
    }, []);

    // ========================================================
    // CANCEL GEOLOCATION
    // ========================================================

    const cancelLocationRequest = useCallback(() => {
        const map = mapInstance.current;

        if (map && locatingRef.current) {
            removeLocationListeners();

            map.stopLocate();
        }

        resetLocationState();
    }, [removeLocationListeners, resetLocationState]);

    // ========================================================
    // INITIALIZE LEAFLET MAP
    // ========================================================

    useEffect(() => {
        const container = mapRef.current;

        if (!container || mapInstance.current) {
            return;
        }

        const initialCoords = data?.coords ?? DEFAULT_CENTER;

        const initialZoom = getZoom(data?.mapZoom ?? DEFAULT_ZOOM);

        if (!isValidCoords(initialCoords.lat, initialCoords.lon)) {
            return;
        }

        // Create map.
        const map = L.map(container, {
            zoomControl: true,
            scrollWheelZoom: true,
            doubleClickZoom: true,
            dragging: true,
            keyboard: true,
            preferCanvas: true,
        }).setView([initialCoords.lat, initialCoords.lon], initialZoom);

        mapInstance.current = map;

        // OpenStreetMap tiles.
        L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
            maxZoom: 18,

            attribution:
                '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',

            crossOrigin: true,
        }).addTo(map);

        // Main marker.
        const marker = L.circleMarker([initialCoords.lat, initialCoords.lon], {
            radius: 9,

            color: ACCENT,

            fillColor: "#38bdf8",

            fillOpacity: 0.95,

            weight: 3,
        }).addTo(map);

        markerRef.current = marker;

        // Click on map.
        const handleMapClick = ({ latlng }) => {
            setLocateError("");

            cancelLocationRequest();

            // Remove old accuracy circle.
            if (accuracyRef.current) {
                accuracyRef.current.remove();

                accuracyRef.current = null;
            }

            loadWeather(
                latlng.lat,
                latlng.lng,
                TEXT.picked(latlng.lat, latlng.lng),
            );
        };

        map.on("click", handleMapClick);

        // Save event handler for cleanup.
        map._weatherMapClickHandler = handleMapClick;

        return () => {
            cancelLocationRequest();

            if (resizeTimerRef.current) {
                clearTimeout(resizeTimerRef.current);

                resizeTimerRef.current = null;
            }

            map.off("click", handleMapClick);

            map.remove();

            mapInstance.current = null;
            markerRef.current = null;
            accuracyRef.current = null;
        };
    }, [data?.coords, data?.mapZoom, loadWeather, cancelLocationRequest]);

    // ========================================================
    // UPDATE MAP WHEN WEATHER DATA CHANGES
    // ========================================================

    useEffect(() => {
        const map = mapInstance.current;

        const marker = markerRef.current;

        if (!map || !marker || !data?.coords) {
            return;
        }

        const { lat, lon } = data.coords;

        if (!isValidCoords(lat, lon)) {
            return;
        }

        const target = L.latLng(Number(lat), Number(lon));

        const zoom = getZoom(data.mapZoom);

        // Update marker position.
        marker.setLatLng(target);

        // Update tooltip.
        marker.unbindTooltip();

        marker.bindTooltip(buildTooltip(data), {
            permanent: true,

            direction: "top",

            offset: [0, -10],

            className: "weather-map-tooltip",

            opacity: 1,
        });

        // Update popup.
        marker.unbindPopup();

        if (data.current) {
            marker.bindPopup(buildPopup(data), {
                closeButton: true,

                autoPan: true,

                maxWidth: 240,
            });
        }

        // Remove previous map animation.
        map.stop();

        // Move map to the latest coordinates.
        map.flyTo(target, zoom, {
            animate: true,
            duration: 1.2,
            easeLinearity: 0.25,
        });
    }, [data]);

    // ========================================================
    // FULLSCREEN BODY SCROLL LOCK
    // ========================================================

    useEffect(() => {
        if (!isExpanded) return;

        const body = document.body;

        const previousOverflow = body.style.overflow;

        const previousPaddingRight = body.style.paddingRight;

        const scrollbarWidth =
            window.innerWidth - document.documentElement.clientWidth;

        body.style.overflow = "hidden";

        if (scrollbarWidth > 0) {
            body.style.paddingRight = `${scrollbarWidth}px`;
        }

        const handleKeyDown = (event) => {
            if (event.key === "Escape") {
                setIsExpanded(false);
            }
        };

        window.addEventListener("keydown", handleKeyDown);

        return () => {
            body.style.overflow = previousOverflow;

            body.style.paddingRight = previousPaddingRight;

            window.removeEventListener("keydown", handleKeyDown);
        };
    }, [isExpanded]);

    // ========================================================
    // MAP RESIZE
    // ========================================================

    useEffect(() => {
        if (resizeTimerRef.current) {
            clearTimeout(resizeTimerRef.current);
        }

        resizeTimerRef.current = setTimeout(() => {
            const map = mapInstance.current;

            if (!map) return;

            map.invalidateSize({
                animate: false,
                pan: false,
            });

            const marker = markerRef.current;

            if (marker) {
                map.panTo(marker.getLatLng(), {
                    animate: false,
                });
            }

            resizeTimerRef.current = null;
        }, 250);

        return () => {
            if (resizeTimerRef.current) {
                clearTimeout(resizeTimerRef.current);

                resizeTimerRef.current = null;
            }
        };
    }, [isExpanded]);

    // ========================================================
    // LOCATE DEVICE
    // ========================================================

    const handleLocateDevice = useCallback(() => {
        const map = mapInstance.current;

        if (!map || locatingRef.current) {
            return;
        }

        setLocateError("");

        // Geolocation requires a secure context.
        if (
            !window.isSecureContext &&
            window.location.hostname !== "localhost"
        ) {
            setLocateError(TEXT.secureContextError);

            return;
        }

        locatingRef.current = true;

        setIsLocating(true);

        // Remove previous location listeners.
        removeLocationListeners();

        // Remove previous accuracy circle.
        if (accuracyRef.current) {
            accuracyRef.current.remove();

            accuracyRef.current = null;
        }

        // Successful location.
        const onFound = ({ latlng, accuracy }) => {
            removeLocationListeners();

            resetLocationState();

            setLocateError("");

            // Accuracy circle.
            accuracyRef.current = L.circle(latlng, {
                radius: accuracy,

                color: ACCENT,

                fillColor: ACCENT,

                fillOpacity: 0.12,

                weight: 1,
            }).addTo(map);

            // Update marker.
            markerRef.current?.setLatLng(latlng);

            // Move map.
            map.flyTo(latlng, LOCATE_ZOOM, {
                animate: true,
                duration: 1,
            });

            // Fetch weather for current location.
            loadWeather(latlng.lat, latlng.lng, TEXT.myLocation, LOCATE_ZOOM);
        };

        // Location error.
        const onError = (error) => {
            removeLocationListeners();

            resetLocationState();

            setLocateError(getLocationError(error));
        };

        locateHandlersRef.current = {
            onFound,
            onError,
        };

        map.on("locationfound", onFound);

        map.on("locationerror", onError);

        map.locate(LOCATION_OPTIONS);
    }, [loadWeather, removeLocationListeners, resetLocationState]);

    // ========================================================
    // EXPAND / COLLAPSE
    // ========================================================

    const toggleExpanded = useCallback(() => {
        setIsExpanded((previous) => !previous);
    }, []);

    // ========================================================
    // RENDER
    // ========================================================

    return (
        <div className={`map-slot ${isExpanded ? "map-slot--expanded" : ""}`}>
            {/* Fullscreen backdrop */}
            {isExpanded && (
                <div
                    className="map-backdrop"
                    onClick={() => setIsExpanded(false)}
                    aria-hidden="true"
                />
            )}

            <section
                className={`map-panel ${
                    isExpanded ? "map-panel--expanded" : ""
                }`}
                role={isExpanded ? "dialog" : undefined}
                aria-modal={isExpanded || undefined}
                aria-label={TEXT.title}
            >
                {/* Header */}
                <div className="map-header">
                    <h3 className="map-title">{TEXT.title}</h3>

                    <div className="map-controls">
                        {/* Locate button */}
                        <button
                            type="button"
                            className="btn btn-secondary map-btn"
                            onClick={handleLocateDevice}
                            disabled={isLocating}
                            aria-label={TEXT.locate}
                        >
                            <Crosshair
                                size={14}
                                aria-hidden="true"
                                className={isLocating ? "animate-spin" : ""}
                            />

                            <span>
                                {isLocating ? TEXT.locating : TEXT.locate}
                            </span>
                        </button>

                        {/* Fullscreen button */}
                        <button
                            type="button"
                            className="btn btn-secondary map-btn"
                            onClick={toggleExpanded}
                            aria-expanded={isExpanded}
                            title={
                                isExpanded
                                    ? TEXT.collapseTitle
                                    : TEXT.expandTitle
                            }
                            aria-label={
                                isExpanded ? TEXT.collapse : TEXT.expand
                            }
                        >
                            {isExpanded ? (
                                <Minimize2 size={14} aria-hidden="true" />
                            ) : (
                                <Maximize2 size={14} aria-hidden="true" />
                            )}

                            <span>
                                {isExpanded ? TEXT.collapse : TEXT.expand}
                            </span>
                        </button>
                    </div>
                </div>

                {/* Map */}
                <div
                    ref={mapRef}
                    className={`map-canvas ${
                        isExpanded ? "map-canvas--expanded" : ""
                    }`}
                    aria-label="Howa maglumatlarynyň kartasy"
                />

                {/* Status */}
                {locateError ? (
                    <p className="map-status" role="alert" aria-live="polite">
                        {locateError}
                    </p>
                ) : (
                    <p className="map-hint" aria-live="polite">
                        {isExpanded ? TEXT.hintExpanded : TEXT.hint}
                    </p>
                )}
            </section>
        </div>
    );
}
