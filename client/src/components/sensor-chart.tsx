import React, { useState, useMemo } from "react";
import { Line } from "react-chartjs-2";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  TimeScale,
  Filler,
} from "chart.js";
import "chartjs-adapter-date-fns";
import { useSensorData } from "@/hooks/use-sensor-data";
import { useLanguage } from "@/components/language-provider";
import { useTheme } from "@/components/theme-provider";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Activity, Thermometer, Droplets, Gauge, Beer, Cloudy, Timer } from "lucide-react";
import { de } from 'date-fns/locale';


ChartJS.register(
    CategoryScale,
    LinearScale,
    PointElement,
    LineElement,
    Title,
    Tooltip,
    Legend,
    TimeScale,
    Filler
);

// @ts-ignore
const normalizeSensorType = (type) => {
  // Wenn type ein Array ist, nimm das erste Element
  const typeStr = Array.isArray(type) ? type[0] : type;
  
  switch (typeStr) {
    case "fermentation": return "gaerung";
    case "mashing": return "maischen"; 
    case "hopBoiling": return "maischen";
    default: return typeStr;
  }
};


// @ts-ignore
function getMetricsMap(t) {
  return {
    gaerung: [
      { key: "temperatur", label: t("metrics.temperature"), color: "#10B981", unit: "°C", icon: <Thermometer className="w-4 h-4" /> },
      { key: "druck", label: t("metrics.pressure"), color: "#F59E0B", unit: "bar", icon: <Gauge className="w-4 h-4" /> },
      { key: "stammwuerze", label: t("metrics.stammwuerze"), color: "#8B5CF6", unit: "°P", icon: <Droplets className="w-4 h-4" /> },
      { key: "alkohol", label: t("metrics.alcohol"), color: "#EF4444", unit: "%", icon: <Beer className="w-4 h-4" /> },
      { key: "restextrakt", label: t("metrics.extract"), color: "#3B82F6", unit: "%", icon: <Cloudy className="w-4 h-4" /> },
    ],
    maischen: [
      { key: "temperatur", label: t("metrics.temperature"), color: "#10B981", unit: "°C", icon: <Thermometer className="w-4 h-4" /> },
      { key: "fuellstand", label: t("metrics.level"), color: "#F59E0B", unit: "%", icon: <Gauge className="w-4 h-4" /> },
      { key: "stammwuerze", label: t("metrics.stammwuerze"), color: "#8B5CF6", unit: "°P", icon: <Droplets className="w-4 h-4" /> },
    ],
  };
}

// @ts-ignore
export function SensorChart({ sensorType, title, icon }) {
  const normalizedType = normalizeSensorType(sensorType);
  const isFermentation = normalizedType === "gaerung";
  const [isLiveMode, setIsLiveMode] = useState(true);
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [selectedProcess, setSelectedProcess] = useState<string>();
  const { t } = useLanguage();
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const dateInputRef = React.useRef<HTMLInputElement>(null);
  const daysRange = isFermentation && !isLiveMode ? 30 : 1;
  const { data: response, isLoading, isPlaceholderData, isError } = useSensorData(normalizedType, isLiveMode, selectedDate, daysRange, selectedProcess);
  const { data, connectionStatus, processes, selectedProcessId, incomplete, mode } = response ?? {};
  const activeProcess = processes?.find(process => process.id === selectedProcessId);
  const metrics = useMemo(() => {
    const defaults = getMetricsMap(t);
    if (!isFermentation) return defaults.maischen;
    return (response?.metrics ?? []).map((metric, index) => {
      const style = defaults.gaerung.find(item => item.key === metric.key);
      return {
        ...metric,
        label: style?.label ?? metric.label,
        color: style?.color ?? defaults.gaerung[index % defaults.gaerung.length].color,
        icon: style?.icon ?? <Activity className="w-4 h-4" />,
      };
    });
  }, [isFermentation, response?.metrics, t]);

  const processedData = useMemo(() => {
    if (!data?.length) return [];
    const sorted = data.slice().sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
    if (!isLiveMode && !isFermentation) {
      const halfHourlyMap = new Map();

      sorted.forEach((d) => {
        const date = new Date(d.timestamp);
        const slot = date.getMinutes() < 30 ? "00" : "30";
        const key30min = date.toISOString().slice(0, 13) + ":" + slot;
        if (!halfHourlyMap.has(key30min)) {
          halfHourlyMap.set(key30min, d);
        }
      });

      return Array.from(halfHourlyMap.values());
    }

    return sorted;
  }, [data, isLiveMode, isFermentation]);

  const chartData = useMemo(() => {
    const datasets = metrics.map((metric: { key: string; label: any; color: string; }) => {
      const points = processedData.filter(d => Object.hasOwn(d, metric.key)).map((d) => {
        const raw = d[metric.key];
        const val = typeof raw === "string" ? parseFloat(raw) : raw;

        return {
          x: new Date(d.timestamp),
          y: val != null && !isNaN(val)
              ? (metric.key === "dauer" ? parseFloat((val / 60).toFixed(2)) : parseFloat(val.toFixed(2)))
              : null,
        };
      });

      return {
        label: metric.label,
        data: points,
        borderColor: metric.color,
        backgroundColor: metric.color + "20",
        borderWidth: 2,
        tension: 0.5,
        pointRadius: 0,
        pointHoverRadius: 5,
        fill: false,
      };
    });
    return { datasets };
  }, [metrics, processedData]);

  const chartOptions = useMemo(() => ({
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: "index" as const, intersect: false },
    plugins: {
      legend: {
        position: "bottom" as const,
        labels: {
          color: isDark ? "#f1f5f9" : "#1e293b",
          font: {
            size: 13,
            weight: 500,
          },
          boxWidth: 12,
          padding: 15,
          usePointStyle: true,
          pointStyle: "circle" as const,
        },
      },
      tooltip: {
        mode: "index" as const,
        intersect: false,
        usePointStyle: true,
        callbacks: {
          label: function(context: any) {
            const label = context.dataset.label || "";
            const value = context.parsed.y !== null ? context.parsed.y : "-";
            const metric = metrics.find((m: { label: string; }) => m.label === label);
            const unit = metric ? metric.unit : "";
            return `${label}: ${value}${unit}`;
          }
        }
      }
    },
    scales: {
      x: {
        type: "time" as const,
        time: {
          unit: (normalizedType === "gaerung" && !isLiveMode ? "day" : isLiveMode ? "minute" : "hour") as "day" | "minute" | "hour",
          displayFormats: {
            day: "dd. MMM",
            hour: "HH:mm",
            minute: "HH:mm",
          },
          tooltipFormat: normalizedType === "gaerung" && !isLiveMode ? "dd.MM.yyyy HH:mm" : "HH:mm",
          locale: de,
        },
        ticks: {
          color: isDark ? "#94a3b8" : "#475569",
        },
      },
      y: {
        ticks: {
          color: isDark ? "#94a3b8" : "#475569",
        },
      },
    },
  }), [isDark, isLiveMode, metrics, normalizedType]);

  const latest = processedData[processedData.length - 1];
  const loading = isLoading || isPlaceholderData;
  const status = isError || (isLiveMode && connectionStatus === "disconnected") ? "disconnected"
    : loading ? "loading"
    : incomplete ? "partial"
    : isLiveMode && activeProcess?.state === "completed" ? "completed"
    : isLiveMode && connectionStatus === "stale" ? "stale"
    : !latest ? "empty"
    : isLiveMode ? "live" : undefined;
  const latestByMetric = useMemo(() => {
    const readings = new Map<string, { value: number; timestamp: string }>();
    for (const sample of processedData) {
      for (const { key } of metrics) {
        const raw = sample[key];
        const numeric = typeof raw === "string" ? parseFloat(raw) : raw;
        if (typeof numeric === "number" && Number.isFinite(numeric)) {
          readings.set(key, { value: numeric, timestamp: sample.timestamp });
        }
      }
    }
    return readings;
  }, [metrics, processedData]);

  // @ts-ignore
  return (
      <Card className="shadow-xl hover:shadow-2xl transition-all duration-300 border-0 bg-gradient-to-br from-card/95 to-card backdrop-blur-sm">
        <CardHeader className="pb-4 space-y-4">
          <div className="flex justify-between items-center">
            <CardTitle className="flex items-center gap-3 text-2xl font-bold">
              <div className="p-2 bg-gradient-to-br from-primary/20 to-primary/10 rounded-lg">
                {icon}
              </div>
              <span className="text-foreground">
                {title}
              </span>
            </CardTitle>
            {status && (
              <Badge variant="outline" role="status" className="text-xs px-3 py-1.5">
                {t(`sensors.${status}`)}
              </Badge>
            )}
          </div>

          {mode === "simulation" && (
            <p className="text-sm font-medium text-muted-foreground">{t("sensors.simulation")}</p>
          )}
          {isFermentation && !!processes?.length && (
            <label className="flex flex-wrap items-center gap-2 text-sm">
              <span>{t("sensors.process")}</span>
              <select
                className="rounded-md border bg-background px-2 py-1.5"
                value={selectedProcess ?? selectedProcessId ?? ""}
                onChange={event => setSelectedProcess(event.target.value || undefined)}
              >
                <option value="">{t("sensors.defaultProcess")}</option>
                {processes.map(process => (
                  <option key={process.id} value={process.id}>{process.name}</option>
                ))}
              </select>
            </label>
          )}
          {isLiveMode && latest && (
            <p className="text-xs text-muted-foreground">
              {t("sensors.lastReading")}{" "}
              <time dateTime={latest.timestamp}>{new Date(latest.timestamp).toLocaleString()}</time>
            </p>
          )}

          <div className="flex flex-col sm:flex-row justify-between gap-4 items-start sm:items-center">
            {/* Tab-Style Mode Switcher */}
            <div className="flex items-center gap-2 bg-muted/50 p-1 rounded-xl border border-border/50">
              <button
                onClick={() => setIsLiveMode(true)}
                className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all duration-300 flex items-center gap-2
                  ${isLiveMode 
                    ? 'bg-gradient-to-r from-green-500 to-emerald-500 text-white shadow-lg shadow-green-500/30' 
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted/50'}`}
              >
                <div className={`w-2 h-2 rounded-full ${isLiveMode ? 'bg-white animate-pulse' : 'bg-current opacity-50'}`} />
                {t("mode.live")}
              </button>
              <button
                onClick={() => setIsLiveMode(false)}
                className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all duration-300 flex items-center gap-2
                  ${!isLiveMode 
                    ? 'bg-gradient-to-r from-blue-500 to-cyan-500 text-white shadow-lg shadow-blue-500/30' 
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted/50'}`}
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
                {t(isFermentation ? "mode.fermentationHistory" : "mode.history")}
              </button>
            </div>

            {/* Date Picker - nur sichtbar im History Mode */}
            {!isLiveMode && (
              <div className="flex flex-col gap-3">
                {/* Datepicker mit Label */}
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <span className="font-medium">
                    {normalizedType === "gaerung" 
                      ? "Wähle Startdatum (zeigt 30 Tage ab diesem Datum)" 
                      : "Wähle ein Datum (letzter Tag)"}
                  </span>
                </div>
                
                {/* Großer, klarer Datepicker Button */}
                <div className="relative">
                  <div 
                    onClick={() => {
                      console.log('🔴 BUTTON CLICKED!');
                      console.log('Ref exists:', !!dateInputRef.current);
                      if (dateInputRef.current) {
                        console.log('🔵 Triggering input click');
                        dateInputRef.current.showPicker();
                      }
                    }}
                    className="flex items-center gap-3 bg-gradient-to-r from-blue-500/10 to-cyan-500/10 hover:from-blue-500/20 hover:to-cyan-500/20 px-5 py-3 rounded-xl border-2 border-blue-500/30 hover:border-blue-500/50 cursor-pointer transition-all duration-200 group"
                  >
                    <svg className="w-5 h-5 text-blue-600 dark:text-blue-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                    </svg>
                    <div className="flex-1">
                      <div className="text-xs text-blue-600/70 dark:text-blue-400/70 font-medium mb-0.5">
                        {normalizedType === "gaerung" ? "Startdatum" : "Ausgewähltes Datum"}
                      </div>
                      <div className="text-sm font-bold text-blue-700 dark:text-blue-300">
                        {new Date(selectedDate).toLocaleDateString('de-DE', { 
                          weekday: 'short', 
                          year: 'numeric', 
                          month: 'short', 
                          day: 'numeric' 
                        })}
                        {normalizedType === "gaerung" && (
                          <span className="text-xs text-blue-600/50 dark:text-blue-400/50 ml-2">
                            (+ 30 Tage)
                          </span>
                        )}
                      </div>
                    </div>
                    <svg className="w-5 h-5 text-blue-600/50 dark:text-blue-400/50 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  </div>
                  <input
                      ref={dateInputRef}
                      type="date"
                      value={selectedDate.toISOString().split("T")[0]}
                      onChange={(e) => {
                        console.log('🟢 Date changed:', e.target.value);
                        if (e.target.value) setSelectedDate(new Date(e.target.value));
                      }}
                      max={new Date().toISOString().split("T")[0]}
                      min={new Date(Date.now() - (normalizedType === "gaerung" ? 365 : 30) * 24 * 60 * 60 * 1000).toISOString().split("T")[0]}
                      className="absolute opacity-0 pointer-events-none w-0 h-0"
                      onClick={(e) => console.log('📅 Input clicked directly', e)}
                  />
                </div>
              </div>
            )}
          </div>

          <div className="flex gap-4 text-sm flex-wrap pt-2 border-t border-border/50">
            {metrics.map((m: { key: string; label: string; icon: React.ReactNode; color: string; unit: string }) => {
              const reading = latestByMetric.get(m.key);
              return (
                <div key={m.key} className="flex items-center gap-2 px-3 py-2 bg-muted/50 rounded-lg hover:bg-muted transition-colors duration-200">
                  <span className="opacity-70">{m.icon}</span>
                  <div className="flex flex-col">
                    <span className="text-xs text-muted-foreground">{m.label}</span>
                    <span className="font-semibold" style={{ color: m.color }} title={reading && new Date(reading.timestamp).toLocaleString()}>
                      {reading ? `${reading.value.toFixed(1)} ${m.unit}` : "–"}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </CardHeader>

        <CardContent>
          <div className="h-[400px] p-4 bg-gradient-to-br from-muted/30 to-transparent rounded-xl">
            {loading ? (
                <div className="flex flex-col items-center justify-center h-full gap-3">
                  <div className="animate-spin rounded-full h-10 w-10 border-3 border-primary/30 border-t-primary" />
                  <p className="text-sm text-muted-foreground">{t("sensors.loading")}</p>
                </div>
            ) : (
                latest && metrics.length
                  ? <Line data={chartData} options={chartOptions} />
                  : <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                      {t(status === "disconnected" ? "sensors.unavailable" : "sensors.empty")}
                    </div>
            )}
          </div>
        </CardContent>
      </Card>
  );
}
