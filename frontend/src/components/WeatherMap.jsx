import React, { useCallback, useEffect, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Maximize2, Minimize2, Crosshair } from "lucide-react";
import { fetchWeatherByCoords } from "../store/weatherSlice";

const DEFAULT_CENTER = { lat: 37.95, lon: 58.38 }; // Ashgabat
const DEFAULT_ZOOM = 10;
const LOCATE_ZOOM = 13;
const ACCENT = "#0284c7";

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
};

// Builds popup content as DOM nodes so city names are never parsed as HTML.
function buildPopup({ city, current }) {
    const root = document.createElement("div");
    const name = document.createElement("strong");
    name.textContent = city;
    root.append(
        name,
        document.createElement("br"),
        `Temperatura: ${Math.round(current.temperature)}°C`,
        document.createElement("br"),
        `Ýel: ${current.windspeed} km/sag`,
    );
    return root;
}

export default function WeatherMap() {
    const dispatch = useDispatch();
    const data = useSelector((state) => state.weather.data);

    const [isExpanded, setIsExpanded] = useState(false);
    const [isLocating, setIsLocating] = useState(false);
    const [locateError, setLocateError] = useState("");

    const mapRef = useRef(null);
    const mapInstance = useRef(null);
    const markerRef = useRef(null);
    const accuracyRef = useRef(null);
    const hasCenteredOnce = useRef(false);

    const loadWeather = useCallback(
        (lat, lon, cityName) =>
            dispatch(fetchWeatherByCoords({ lat, lon, cityName })),
        [dispatch],
    );
    
    // 1. Create the map once
    useEffect(() => {
        if (!mapRef.current || mapInstance.current) return;

        const { lat, lon } = data?.coords ?? DEFAULT_CENTER;
        const map = L.map(mapRef.current).setView([lat, lon], DEFAULT_ZOOM);

        L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
            maxZoom: 18,
            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
        }).addTo(map);

        markerRef.current = L.circleMarker([lat, lon], {
            radius: 8,
            color: ACCENT,
            fillColor: "#38bdf8",
            fillOpacity: 0.9,
            weight: 2,
        }).addTo(map);

        map.on("click", ({ latlng }) =>
            loadWeather(
                latlng.lat,
                latlng.lng,
                TEXT.picked(latlng.lat, latlng.lng),
            ),
        );

        mapInstance.current = map;

        return () => {
            map.remove();
            mapInstance.current = null;
            markerRef.current = null;
            accuracyRef.current = null;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps -- create once; initial coords only
    }, [loadWeather]);

    // 2. Sync marker + popup with data (recenter only the first time,
    //    so the user's panning is never overridden)
    useEffect(() => {
        const map = mapInstance.current;
        const marker = markerRef.current;
        if (!map || !marker || !data?.coords) return;

        const { lat, lon } = data.coords;
        marker.setLatLng([lat, lon]);

        if (!hasCenteredOnce.current) {
            map.setView([lat, lon], DEFAULT_ZOOM, { animate: false });
            hasCenteredOnce.current = true;
        }

        if (data.current) marker.bindPopup(buildPopup(data));
    }, [data]);

    // 3. Fullscreen: lock page scroll, close on Esc
    useEffect(() => {
        if (!isExpanded) return;

        const { overflow, paddingRight } = document.body.style;
        const scrollbar =
            window.innerWidth - document.documentElement.clientWidth;

        document.body.style.overflow = "hidden";
        if (scrollbar > 0) document.body.style.paddingRight = `${scrollbar}px`;

        const onKeyDown = (e) => e.key === "Escape" && setIsExpanded(false);
        window.addEventListener("keydown", onKeyDown);

        return () => {
            document.body.style.overflow = overflow;
            document.body.style.paddingRight = paddingRight;
            window.removeEventListener("keydown", onKeyDown);
        };
    }, [isExpanded]);

    // 4. Tell Leaflet the container size changed
    useEffect(() => {
        const timer = setTimeout(() => {
            const map = mapInstance.current;
            if (!map) return;
            map.invalidateSize({ pan: false });
            if (markerRef.current) {
                map.panTo(markerRef.current.getLatLng(), { animate: false });
            }
        }, 80);
        return () => clearTimeout(timer);
    }, [isExpanded]);

    const handleLocateDevice = () => {
        const map = mapInstance.current;
        if (!map) return;

        setLocateError("");
        setIsLocating(true);

        map.once("locationfound", ({ latlng, accuracy }) => {
            accuracyRef.current?.remove();
            accuracyRef.current = L.circle(latlng, {
                radius: accuracy,
                color: ACCENT,
                fillColor: ACCENT,
                fillOpacity: 0.12,
                weight: 1,
            }).addTo(map);

            markerRef.current?.setLatLng(latlng);
            map.setView(latlng, LOCATE_ZOOM, { animate: false });
            setIsLocating(false);
            loadWeather(latlng.lat, latlng.lng, TEXT.myLocation);
        })
            .once("locationerror", () => {
                setIsLocating(false);
                setLocateError(TEXT.locateError);
            })
            .locate({ setView: false, maxZoom: 14, enableHighAccuracy: true });
    };

    // One stable tree: the map container is never unmounted, so Leaflet
    // keeps working when switching between inline and fullscreen.
    return (
        <div className={`map-slot ${isExpanded ? "map-slot--expanded" : ""}`}>
            {isExpanded && (
                <div
                    className="map-backdrop"
                    onClick={() => setIsExpanded(false)}
                    aria-hidden="true"
                />
            )}

            <section
                className={`map-panel ${isExpanded ? "map-panel--expanded" : ""}`}
                role={isExpanded ? "dialog" : undefined}
                aria-modal={isExpanded || undefined}
                aria-label={TEXT.title}
            >
                <div className="map-header">
                    <h3 className="map-title">{TEXT.title}</h3>

                    <div className="map-controls">
                        <button
                            type="button"
                            className="btn btn-secondary map-btn"
                            onClick={handleLocateDevice}
                            disabled={isLocating}
                        >
                            <Crosshair size={14} aria-hidden="true" />
                            <span>
                                {isLocating ? TEXT.locating : TEXT.locate}
                            </span>
                        </button>

                        <button
                            type="button"
                            className="btn btn-secondary map-btn"
                            onClick={() => setIsExpanded((v) => !v)}
                            aria-expanded={isExpanded}
                            title={
                                isExpanded
                                    ? TEXT.collapseTitle
                                    : TEXT.expandTitle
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

                <div
                    ref={mapRef}
                    className={`map-canvas ${isExpanded ? "map-canvas--expanded" : ""}`}
                />

                {locateError ? (
                    <p className="map-status" role="alert">
                        {locateError}
                    </p>
                ) : (
                    <p className="map-hint">
                        {isExpanded ? TEXT.hintExpanded : TEXT.hint}
                    </p>
                )}
            </section>
        </div>
    );
}
