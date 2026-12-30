import { createSlice, createAsyncThunk, isAnyOf } from "@reduxjs/toolkit";

export const STORAGE_KEY = "weather_app_data";
const CACHE_TTL = 10 * 60 * 1000; // 10 min: repeated clicks on the map reuse results
export const STALE_AFTER = 30 * 60 * 1000; // 30 min: App refreshes older saved data

// ---- helpers ---------------------------------------------------------------
const isValidCoords = (lat, lon) =>
  Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;

// Never trust localStorage: it can be edited or come from an older app version.
const isValidSaved = (d) =>
  d &&
  typeof d.city === "string" &&
  isValidCoords(d.coords?.lat, d.coords?.lon) &&
  Number.isFinite(d.current?.temperature) &&
  Array.isArray(d.chartData) &&
  !Number.isNaN(Date.parse(d.updatedAt));

const loadFromStorage = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return isValidSaved(saved) ? saved : null;
  } catch {
    return null;
  }
};

export const saveToStorage = (data) => {
  try {
    if (data) localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    /* storage full or blocked: the app still works without it */
  }
};

const cache = new Map();
let controller = null; // only the latest request may update the UI

const fetchJson = async (url, signal, errorText) => {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(errorText);
  return res.json();
};

async function loadForecast({ lat, lon, cityName, country }, signal) {
  if (!isValidCoords(lat, lon)) throw new Error("Koordinatlar nädogry.");

  const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL) {
    return { ...hit.data, city: cityName, country, updatedAt: new Date(hit.at).toISOString() };
  }

  const params = new URLSearchParams({
    latitude: lat,
    longitude: lon,
    current_weather: "true",
    daily:
      "temperature_2m_max,temperature_2m_min,weathercode,sunrise,sunset,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,uv_index_max",
    past_days: 7,
    forecast_days: 10,
    timezone: "auto",
  });
  const data = await fetchJson(
    `https://api.open-meteo.com/v1/forecast?${params}`,
    signal,
    "Howa maglumatyny alyp bolmady.",
  );
  console.log(data)

  const d = data.daily;
  const chartData = d.time.map((date, i) => ({
    date: date.slice(5),
    fullDate: date,
    max: d.temperature_2m_max[i],
    min: d.temperature_2m_min[i],
    code: d.weathercode[i],
    type: i < 7 ? "Geçen" : i === 7 ? "Şu gün" : "Çaklama",
  }));

  const payload = {
    city: cityName,
    country,
    coords: { lat, lon },
    current: data.current_weather,
    meta: {
      elevation: data.elevation,
      timezone: data.timezone,
      timezoneAbbreviation: data.timezone_abbreviation,
    },
    todayDetails: {
      sunrise: d.sunrise[7],
      sunset: d.sunset[7],
      precipitationSum: d.precipitation_sum[7],
      precipitationProb: d.precipitation_probability_max[7],
      windMax: d.wind_speed_10m_max[7],
      uvMax: d.uv_index_max[7],
    },
    chartData,
    updatedAt: new Date().toISOString(),
  };
  cache.set(key, { at: Date.now(), data: payload });
  return payload;
}

// Starts a new request and cancels the previous one (no race conditions).
const run = async (work, { rejectWithValue }) => {
  controller?.abort();
  const mine = (controller = new AbortController());
  try {
    return await work(mine.signal);
  } catch (err) {
    if (err.name === "AbortError") return rejectWithValue(null); // superseded, not an error
    return rejectWithValue(err.message || "Ýalňyşlyk çykdy.");
  }
};

// ---- thunks ----------------------------------------------------------------
export const fetchWeatherByCoords = createAsyncThunk(
  "weather/fetchByCoords",
  ({ lat, lon, cityName = "Meniň ýerim", country = "" }, api) =>
    run((signal) => loadForecast({ lat, lon, cityName, country }, signal), api),
);

export const fetchWeatherByCity = createAsyncThunk(
  "weather/fetchByCity",
  (cityQuery, api) =>
    run(async (signal) => {
      const name = String(cityQuery).trim().slice(0, 80);
      if (name.length < 2) throw new Error("Iň az 2 harp ýazyň.");

      const geo = await fetchJson(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=1&language=en&format=json`,
        signal,
        "Şäheri gözläp bolmady.",
      );
      const place = geo.results?.[0];
      if (!place) throw new Error("Şäher tapylmady.");

      return loadForecast(
        { lat: place.latitude, lon: place.longitude, cityName: place.name, country: place.country ?? "" },
        signal,
      );
    }, api),
);

// ---- slice -----------------------------------------------------------------
const pending = isAnyOf(fetchWeatherByCoords.pending, fetchWeatherByCity.pending);
const fulfilled = isAnyOf(fetchWeatherByCoords.fulfilled, fetchWeatherByCity.fulfilled);
const rejected = isAnyOf(fetchWeatherByCoords.rejected, fetchWeatherByCity.rejected);

const weatherSlice = createSlice({
  name: "weather",
  initialState: { data: loadFromStorage(), status: "idle", error: null },
  reducers: {
    clearError(state) {
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addMatcher(pending, (state) => {
        state.status = "loading";
        state.error = null;
      })
      .addMatcher(fulfilled, (state, action) => {
        state.status = "succeeded";
        state.data = action.payload;
      })
      .addMatcher(rejected, (state, action) => {
        if (action.payload === null) return; // aborted: newer request owns the state
        state.status = "failed";
        state.error = action.payload ?? "Ýalňyşlyk çykdy.";
      });
  },
});

export const { clearError } = weatherSlice.actions;
export default weatherSlice.reducer;

export const selectWeather = (s) => s.weather.data;
export const selectStatus = (s) => s.weather.status;
export const selectError = (s) => s.weather.error;
