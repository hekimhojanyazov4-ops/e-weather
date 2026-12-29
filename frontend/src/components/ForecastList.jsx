import React, { memo, useMemo, useState } from "react";
import { useSelector } from "react-redux";
import { selectWeather } from "../store/weatherSlice";

const getWeatherMeta = (code) => {
    if (code === 0) return { icon: "☀️", nightIcon: "🌙", label: "Açyk" };
    if ([1, 2, 3].includes(code))
        return { icon: "⛅", nightIcon: "☁️", label: "Bulutly" };
    if ([45, 48].includes(code))
        return { icon: "🌫️", nightIcon: "🌫️", label: "Dumanly" };
    if ([51, 53, 55, 56, 57].includes(code))
        return { icon: "🌦️", nightIcon: "🌧️", label: "Çisňi" };
    if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code))
        return { icon: "🌧️", nightIcon: "🌧️", label: "Ýagyşly" };
    if ([71, 73, 75, 77, 85, 86].includes(code))
        return { icon: "❄️", nightIcon: "❄️", label: "Garly" };
    if ([95, 96, 99].includes(code))
        return { icon: "⛈️", nightIcon: "⛈️", label: "Ýyldyrymly" };
    return { icon: "🌡️", nightIcon: "🌙", label: "Adaty" };
};

const formatDayName = (fullDate, index) => {
    if (index === 0) return "Şu gün";
    const date = new Date(fullDate + "T00:00:00");
    const days = ["Ýek", "Duş", "Siş", "Çar", "Pen", "Ann", "Şen"];
    return days[date.getDay()];
};

function ForecastList() {
    const data = useSelector(selectWeather);
    const [daysCount, setDaysCount] = useState(7);

    const upcomingDays = useMemo(
        () => (data?.chartData ?? []).filter((item) => item.type !== "Geçen").slice(0, daysCount),
        [data, daysCount],
    );

    if (!data?.chartData) return null;

    return (
        <div className="forecast-wrapper">
            <div className="forecast-header">
                <h3 className="forecast-title">
                    Indiki {daysCount} günlük çaklama (Gündiz / Gije)
                </h3>

                <div
                    className="forecast-toggle"
                    role="group"
                    aria-label="Gün sany"
                >
                    <button
                        type="button"
                        className={`toggle-btn ${daysCount === 7 ? "active" : ""}`}
                        aria-pressed={daysCount === 7}
                        onClick={() => setDaysCount(7)}
                    >
                        7 gün
                    </button>
                    <button
                        type="button"
                        className={`toggle-btn ${daysCount === 10 ? "active" : ""}`}
                        aria-pressed={daysCount === 10}
                        onClick={() => setDaysCount(10)}
                    >
                        10 gün
                    </button>
                </div>
            </div>

            <div className="forecast-grid">
                {upcomingDays.map((day, index) => {
                    const meta = getWeatherMeta(day.code);
                    return (
                        <div
                            key={day.fullDate}
                            className={`forecast-item ${index === 0 ? "is-today" : ""}`}
                        >
                            <div className="forecast-day">
                                {formatDayName(day.fullDate, index)}
                            </div>
                            <div className="forecast-date">{day.date}</div>

                            <div className="forecast-icons" aria-hidden="true">
                                <span title="Gündiz">{meta.icon}</span>
                                <span className="night-icon" title="Gije">
                                    {meta.nightIcon}
                                </span>
                            </div>

                            <div className="forecast-label">{meta.label}</div>

                            <div className="forecast-temps-split">
                                <div className="temp-row">
                                    <span className="temp-tag">Gündiz</span>
                                    <span className="temp-max">
                                        {Math.round(day.max)}°
                                    </span>
                                </div>
                                <div className="temp-row temp-row-night">
                                    <span className="temp-tag">Gije</span>
                                    <span className="temp-min">
                                        {Math.round(day.min)}°
                                    </span>
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

export default memo(ForecastList);
