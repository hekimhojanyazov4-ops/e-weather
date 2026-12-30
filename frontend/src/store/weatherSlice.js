
import { createSlice, createAsyncThunk } from "@reduxjs/toolkit";

// ============================================================
// CONFIGURATION
// ============================================================

export const STORAGE_KEY = "weather_app_data";

const CACHE_TTL = 10 * 60 * 1000;
export const STALE_AFTER = 30 * 60 * 1000;

const DEFAULT_MAP_ZOOM = 10;
const CITY_MAP_ZOOM = 11;
const COUNTRY_MAP_ZOOM = 5;

const API = {
  forecast: "https://api.open-meteo.com/v1/forecast",
  geocoding: "https://geocoding-api.open-meteo.com/v1/search",
  countries: "https://restcountries.com/v3.1/name",
};

// ============================================================
// VALIDATION
// ============================================================

const isValidCoords = (lat, lon) =>
  Number.isFinite(Number(lat)) &&
  Number.isFinite(Number(lon)) &&
  Math.abs(Number(lat)) <= 90 &&
  Math.abs(Number(lon)) <= 180;

const isValidSaved = (data) =>
  data &&
  typeof data.city === "string" &&
  isValidCoords(data.coords?.lat, data.coords?.lon) &&
  Number.isFinite(Number(data.current?.temperature)) &&
  Array.isArray(data.chartData) &&
  data.chartData.length > 0 &&
  typeof data.updatedAt === "string" &&
  Number.isFinite(Date.parse(data.updatedAt));

const normalizeZoom = (zoom) => {
  const value = Number(zoom);

  if (!Number.isFinite(value)) {
    return DEFAULT_MAP_ZOOM;
  }

  return Math.min(18, Math.max(2, value));
};

const normalizeQuery = (value) =>
  String(value ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 80);

// ============================================================
// LOCAL STORAGE
// ============================================================

const loadFromStorage = () => {
  try {
    if (typeof localStorage === "undefined") {
      return null;
    }

    const raw = localStorage.getItem(STORAGE_KEY);

    if (!raw) return null;

    const saved = JSON.parse(raw);

    return isValidSaved(saved) ? saved : null;
  } catch {
    return null;
  }
};

export const saveToStorage = (data) => {
  try {
    if (typeof localStorage === "undefined" || !isValidSaved(data)) {
      return;
    }

    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Storage may be unavailable or full.
  }
};

const removeFromStorage = () => {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors.
  }
};

// ============================================================
// CACHE
// ============================================================

const cache = new Map();

const getCacheKey = (lat, lon) =>
  `${Number(lat).toFixed(3)},${Number(lon).toFixed(3)}`;

const getCachedForecast = (lat, lon) => {
  const key = getCacheKey(lat, lon);
  const cached = cache.get(key);

  if (!cached) return null;

  const expired = Date.now() - cached.at >= CACHE_TTL;

  if (expired) {
    cache.delete(key);
    return null;
  }

  return cached.data;
};

const setCachedForecast = (lat, lon, data) => {
  const key = getCacheKey(lat, lon);

  cache.set(key, {
    at: Date.now(),
    data,
  });

  // Prevent unlimited cache growth.
  if (cache.size > 50) {
    const oldestKey = cache.keys().next().value;

    if (oldestKey) {
      cache.delete(oldestKey);
    }
  }
};

// ============================================================
// API HELPERS
// ============================================================

const fetchJson = async (url, signal, errorText) => {
  const response = await fetch(url, {
    method: "GET",
    signal,
    headers: {
      Accept: "application/json",
    },
  });

  if (!response.ok) {
    throw new Error(errorText);
  }

  return response.json();
};

const isAbortError = (error) => error?.name === "AbortError";

// ============================================================
// REQUEST MANAGER
// ============================================================

// Only one weather request should be active at a time.
let activeController = null;

const run = async (work, { signal, rejectWithValue }) => {
  // Cancel the previous weather request.
  activeController?.abort();

  const controller = new AbortController();

  activeController = controller;

  // Connect Redux Toolkit cancellation to fetch cancellation.
  const abortFromThunk = () => controller.abort();

  if (signal?.aborted) {
    controller.abort();
  } else {
    signal?.addEventListener("abort", abortFromThunk, { once: true });
  }

  try {
    return await work(controller.signal);
  } catch (error) {
    if (isAbortError(error) || controller.signal.aborted) {
      return rejectWithValue(null);
    }

    return rejectWithValue(error?.message || "Ýalňyşlyk çykdy.");
  } finally {
    signal?.removeEventListener("abort", abortFromThunk);

    if (activeController === controller) {
      activeController = null;
    }
  }
};

// ============================================================
// CITY GEOCODING
// ============================================================

async function searchCity(name, signal) {
  const params = new URLSearchParams({
    name,
    count: "1",
    language: "en",
    format: "json",
  });

  const result = await fetchJson(
    `${API.geocoding}?${params.toString()}`,
    signal,
    "Şäheri gözläp bolmady.",
  );

  const city = result.results?.[0];

  if (!city || !isValidCoords(city.latitude, city.longitude)) {
    return null;
  }

  return city;
}

// ============================================================
// COUNTRY GEOCODING
// ============================================================

async function searchCountry(name, signal) {
  const url =
    `${API.countries}/${encodeURIComponent(name)}` + "?fields=name,latlng";

  const result = await fetchJson(url, signal, "Ýurdy gözläp bolmady.");

  if (!Array.isArray(result) || !result.length) {
    return null;
  }

  return (
    result.find((country) => {
      const coords = country.latlng;

      return (
        Array.isArray(coords) &&
        coords.length >= 2 &&
        isValidCoords(coords[0], coords[1])
      );
    }) ?? null
  );
}

// ============================================================
// WEATHER FORECAST
// ============================================================

async function loadForecast(
  { lat, lon, cityName, country = "", mapZoom = DEFAULT_MAP_ZOOM },
  signal,
) {
  lat = Number(lat);
  lon = Number(lon);

  if (!isValidCoords(lat, lon)) {
    throw new Error("Koordinatlar nädogry.");
  }

  const zoom = normalizeZoom(mapZoom);

  // Check cache first.
  const cached = getCachedForecast(lat, lon);

  if (cached) {
    return {
      ...cached,
      city: cityName || cached.city,
      country: country || cached.country,
      coords: { lat, lon },
      mapZoom: zoom,
    };
  }

  // Open-Meteo API parameters.
  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),

    current_weather: "true",

    daily: [
      "temperature_2m_max",
      "temperature_2m_min",
      "weathercode",
      "sunrise",
      "sunset",
      "precipitation_sum",
      "precipitation_probability_max",
      "wind_speed_10m_max",
      "uv_index_max",
    ].join(","),

    past_days: "7",
    forecast_days: "10",
    timezone: "auto",
  });

  const weather = await fetchJson(
    `${API.forecast}?${params.toString()}`,
    signal,
    "Howa maglumatyny alyp bolmady.",
  );

  if (!weather.current_weather || !Array.isArray(weather.daily?.time)) {
    throw new Error("Howa maglumatlary doly däl.");
  }

  const daily = weather.daily;

  // 7 previous days + today = index 7.
  const todayIndex = 7;

  // ==========================================================
  // CHART DATA
  // ==========================================================

  const chartData = daily.time.map((date, index) => ({
    date: date.slice(5),
    fullDate: date,

    max: daily.temperature_2m_max?.[index] ?? null,

    min: daily.temperature_2m_min?.[index] ?? null,

    code: daily.weathercode?.[index] ?? null,

    type:
      index < todayIndex
        ? "Geçen"
        : index === todayIndex
          ? "Şu gün"
          : "Çaklama",
  }));

  // ==========================================================
  // FINAL PAYLOAD
  // ==========================================================

  const payload = {
    city: cityName,
    country,

    coords: {
      lat,
      lon,
    },

    mapZoom: zoom,

    current: weather.current_weather,

    meta: {
      elevation: weather.elevation ?? null,
      timezone: weather.timezone ?? null,

      timezoneAbbreviation: weather.timezone_abbreviation ?? null,
    },

    todayDetails: {
      sunrise: daily.sunrise?.[todayIndex] ?? null,

      sunset: daily.sunset?.[todayIndex] ?? null,

      precipitationSum: daily.precipitation_sum?.[todayIndex] ?? null,

      precipitationProb:
        daily.precipitation_probability_max?.[todayIndex] ?? null,

      windMax: daily.wind_speed_10m_max?.[todayIndex] ?? null,

      uvMax: daily.uv_index_max?.[todayIndex] ?? null,
    },

    chartData,

    updatedAt: new Date().toISOString(),
  };

  // Save successful response to cache.
  setCachedForecast(lat, lon, payload);

  return payload;
}

// ============================================================
// FETCH WEATHER BY COORDINATES
// ============================================================

export const fetchWeatherByCoords = createAsyncThunk(
  "weather/fetchByCoords",

  async (
    {
      lat,
      lon,
      cityName = "Meniň ýerim",
      country = "",
      mapZoom = DEFAULT_MAP_ZOOM,
    },
    api,
  ) => {
    return run(
      (signal) =>
        loadForecast(
          {
            lat,
            lon,
            cityName,
            country,
            mapZoom,
          },
          signal,
        ),
      api,
    );
  },
);

// ============================================================
// FETCH WEATHER BY CITY OR COUNTRY
// ============================================================

export const fetchWeatherByCity = createAsyncThunk(
  "weather/fetchByCity",

  async (cityQuery, api) => {
    return run(async (signal) => {
      const name = normalizeQuery(cityQuery);

      if (name.length < 2) {
        throw new Error("Iň az 2 harp ýazyň.");
      }

      // 1. Try city search.
      const city = await searchCity(name, signal);

      if (city) {
        return loadForecast(
          {
            lat: city.latitude,
            lon: city.longitude,

            cityName: city.name,
            country: city.country ?? "",

            mapZoom: CITY_MAP_ZOOM,
          },
          signal,
        );
      }

      // 2. Try country search.
      const country = await searchCountry(name, signal);

      if (!country) {
        throw new Error("Şäher ýa-da ýurt tapylmady.");
      }

      const [lat, lon] = country.latlng;

      const countryName = country.name?.common || name;

      return loadForecast(
        {
          lat,
          lon,

          cityName: countryName,
          country: countryName,

          mapZoom: COUNTRY_MAP_ZOOM,
        },
        signal,
      );
    }, api);
  },
);

// ============================================================
// INITIAL STATE
// ============================================================

const initialState = {
  data: loadFromStorage(),

  status: "idle",

  error: null,

  // Used to prevent outdated requests from updating state.
  currentRequestId: null,
};

// ============================================================
// WEATHER SLICE
// ============================================================

const weatherSlice = createSlice({
  name: "weather",

  initialState,

  reducers: {
    clearError(state) {
      state.error = null;
    },

    clearWeather(state) {
      state.data = null;
      state.status = "idle";
      state.error = null;
      state.currentRequestId = null;

      removeFromStorage();
    },
  },

  extraReducers: (builder) => {
    builder

      // ------------------------------------------------------
      // PENDING
      // ------------------------------------------------------

      .addMatcher(
        (action) =>
          fetchWeatherByCity.pending.match(action) ||
          fetchWeatherByCoords.pending.match(action),

        (state, action) => {
          state.status = "loading";
          state.error = null;

          state.currentRequestId = action.meta.requestId;
        },
      )

      // ------------------------------------------------------
      // FULFILLED
      // ------------------------------------------------------

      .addMatcher(
        (action) =>
          fetchWeatherByCity.fulfilled.match(action) ||
          fetchWeatherByCoords.fulfilled.match(action),

        (state, action) => {
          // Ignore outdated responses.
          if (state.currentRequestId !== action.meta.requestId) {
            return;
          }

          if (!action.payload) {
            state.status = state.data ? "succeeded" : "idle";

            state.currentRequestId = null;

            return;
          }

          state.status = "succeeded";
          state.data = action.payload;
          state.error = null;
          state.currentRequestId = null;

          saveToStorage(action.payload);
        },
      )

      // ------------------------------------------------------
      // REJECTED
      // ------------------------------------------------------

      .addMatcher(
        (action) =>
          fetchWeatherByCity.rejected.match(action) ||
          fetchWeatherByCoords.rejected.match(action),

        (state, action) => {
          // Ignore outdated responses.
          if (state.currentRequestId !== action.meta.requestId) {
            return;
          }

          state.currentRequestId = null;

          // Cancelled requests are not user-facing errors.
          if (action.payload === null || action.meta.aborted) {
            state.status = state.data ? "succeeded" : "idle";

            return;
          }

          state.status = "failed";

          state.error =
            action.payload ?? action.error?.message ?? "Ýalňyşlyk çykdy.";
        },
      );
  },
});

// ============================================================
// EXPORTS
// ============================================================

export const { clearError, clearWeather } = weatherSlice.actions;

export default weatherSlice.reducer;

// ============================================================
// SELECTORS
// ============================================================

export const selectWeather = (state) => state.weather.data;

export const selectStatus = (state) => state.weather.status;

export const selectError = (state) => state.weather.error;
