import React, { memo } from "react";
import { useSelector } from "react-redux";
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from "recharts";
import { selectWeather } from "../store/weatherSlice";

const tooltipLabel = (label, payload) => {
  const item = payload?.[0]?.payload;
  return item ? `${item.fullDate} (${item.type})` : label;
};

// Colours come from CSS variables so the chart follows light/dark theme.
const tooltipStyle = {
  background: "var(--surface)",
  border: "1px solid var(--border)",
  borderRadius: 8,
  color: "var(--text)",
};

function WeatherChart() {
  const data = useSelector(selectWeather);
  if (!data?.chartData) return null;

  return (
    <div className="chart-panel">
      <h3 className="chart-title">Geçen 7 gün we indiki 10 günüň temperaturasy (°C)</h3>
      <div className="chart-body" role="img" aria-label="Temperatura grafigi: iň ýokary we iň pes gradus">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data.chartData}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
            <XAxis dataKey="date" stroke="var(--text-muted)" tick={{ fontSize: 12 }} />
            <YAxis unit="°" stroke="var(--text-muted)" tick={{ fontSize: 12 }} />
            <Tooltip labelFormatter={tooltipLabel} contentStyle={tooltipStyle} />
            <Legend />
            <Line type="monotone" dataKey="max" name="Iň ýokary" stroke="#f97316" strokeWidth={2} dot={false} isAnimationActive={false} />
            <Line type="monotone" dataKey="min" name="Iň pes" stroke="#38bdf8" strokeWidth={2} dot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export default memo(WeatherChart);
