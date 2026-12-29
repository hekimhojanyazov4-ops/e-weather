import React, { memo } from "react";
import { useSelector } from "react-redux";
import { selectWeather } from "../store/weatherSlice";

const formatTime = (isoString) => {
  if (!isoString) return "—";
  const d = new Date(isoString);
  return Number.isNaN(d.getTime())
    ? isoString
    : d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
};

function WeatherDetails() {
  const data = useSelector(selectWeather);
  if (!data) return null;

  const { current, meta, todayDetails, coords } = data;

  const rows = [
    { label: "Koordinatlar", value: `${coords.lat.toFixed(4)}, ${coords.lon.toFixed(4)}` },
    { label: "Beýiklik", value: meta?.elevation != null ? `${meta.elevation} m` : "—" },
    { label: "Sagat guşagy", value: meta?.timezone ? `${meta.timezone} (${meta.timezoneAbbreviation})` : "—" },
    { label: "Wagt belgisi (API)", value: current?.time ?? "—" },
    { label: "Gündiz / Gije", value: current?.is_day === 1 ? "Gündiz" : "Gije" },
    { label: "Ýeliň ugry", value: current?.winddirection != null ? `${current.winddirection}°` : "—" },
    { label: "Howa kody (WMO)", value: current?.weathercode ?? "—" },
    { label: "Gün dogýar", value: formatTime(todayDetails?.sunrise) },
    { label: "Gün ýaşýar", value: formatTime(todayDetails?.sunset) },
    { label: "Ygal möçberi (şu gün)", value: `${todayDetails?.precipitationSum ?? 0} mm` },
    { label: "Ygal ähtimallygy", value: `${todayDetails?.precipitationProb ?? 0}%` },
    { label: "Iň ýokary ýel (şu gün)", value: `${todayDetails?.windMax ?? 0} km/sag` },
    { label: "UV indeks (max)", value: todayDetails?.uvMax ?? "—" },
  ];

  return (
    <div className="details-panel">
      <h3 className="forecast-title" style={{ marginBottom: 14 }}>
        API-den gelýän doly maglumatlar
      </h3>
      <div className="details-grid">
        {rows.map((row) => (
          <div key={row.label} className="detail-item">
            <span className="detail-label">{row.label}</span>
            <span className="detail-value">{row.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default memo(WeatherDetails);
