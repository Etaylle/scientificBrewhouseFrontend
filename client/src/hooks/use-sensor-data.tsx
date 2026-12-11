import { useQuery } from "@tanstack/react-query";

type ReadingValue = number | string | null;
export type SensorData = { timestamp: string } & Record<string, ReadingValue>;

type Process = { id: string; name: string; state: "running" | "completed" };
type Metric = { key: string; label: string; unit: string };
type ConnectionStatus = "connected" | "stale" | "disconnected";

type SensorResponse = {
  data: SensorData[];
  processes: Process[];
  metrics: Metric[];
  selectedProcessId?: string;
  connectionStatus?: ConnectionStatus;
  incomplete?: boolean;
  mode?: "simulation" | "production";
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseSamples(samples: unknown): SensorData[] {
  if (!Array.isArray(samples)) throw new Error("Invalid sensor response");
  return samples.map((sample: unknown) => {
    if (!isRecord(sample) || typeof sample.timestamp !== "string" ||
        !Number.isFinite(Date.parse(sample.timestamp)) || !isRecord(sample.values)) {
      throw new Error("Invalid sensor reading");
    }
    const values: Record<string, ReadingValue> = Object.create(null);
    for (const [key, value] of Object.entries(sample.values)) {
      if (value === null || typeof value === "number" || typeof value === "string") {
        values[key] = value;
      }
    }
    return { ...values, timestamp: sample.timestamp };
  });
}

export async function fetchSensorData(
  sensorType: string,
  isLiveMode: boolean,
  selectedDate: Date,
  daysRange: number,
  processId: string | undefined,
  signal: AbortSignal,
): Promise<SensorResponse> {
  async function fetchDay(date?: string): Promise<SensorResponse> {
    const route = date ? `history/${sensorType}/${date}` : `live/${sensorType}`;
    const params = new URLSearchParams();
    if (sensorType === "gaerung") params.set("view", "qubicon");
    if (processId) params.set("processId", processId);
    const query = params.size ? `?${params}` : "";
    const res = await fetch(`/api/${route}${query}`, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Sensor API returned ${res.status}`);
    const body: unknown = await res.json();
    if (sensorType !== "gaerung") {
      return { data: parseSamples(body), processes: [], metrics: [] };
    }

    if (!isRecord(body) || body.source !== "qubicon" ||
        !Array.isArray(body.processes) || !Array.isArray(body.metrics) ||
        (body.connectionStatus !== "connected" && body.connectionStatus !== "stale" &&
         body.connectionStatus !== "disconnected")) {
      throw new Error("Fermentation response is missing Qubicon data or connection status");
    }
    const processes = body.processes.filter((process: unknown): process is Process =>
      isRecord(process) && typeof process.id === "string" &&
      typeof process.name === "string" &&
      (process.state === "running" || process.state === "completed"),
    );
    const metrics = body.metrics.filter((metric: unknown): metric is Metric =>
      isRecord(metric) && typeof metric.key === "string" && metric.key !== "timestamp" &&
      typeof metric.label === "string" && typeof metric.unit === "string",
    );
    if ((processId && body.selectedProcessId !== processId) ||
        (body.selectedProcessId !== undefined &&
         !processes.some(process => process.id === body.selectedProcessId))) {
      throw new Error("Unexpected fermentation process");
    }
    const data = parseSamples(body.samples);
    if (data.length && !body.selectedProcessId) throw new Error("Unexpected fermentation process");
    return {
      data,
      processes,
      metrics,
      selectedProcessId: typeof body.selectedProcessId === "string" ? body.selectedProcessId : undefined,
      connectionStatus: body.connectionStatus,
      incomplete: body.incomplete === true,
      mode: body.mode === "simulation" || body.mode === "production" ? body.mode : undefined,
    };
  }

  if (isLiveMode) return fetchDay();
  const start = Date.UTC(selectedDate.getUTCFullYear(), selectedDate.getUTCMonth(), selectedDate.getUTCDate());
  const dayMs = 86_400_000;
  const dates = Array.from({ length: daysRange }, (_, index) => start + index * dayMs)
    .filter(date => date <= Date.now())
    .map(date => new Date(date).toISOString().slice(0, 10));

  const days: SensorResponse[] = [];
  let incomplete = false;
  // Limit concurrent requests while keeping a 30-day view responsive.
  for (let i = 0; i < dates.length; i += 5) {
    signal.throwIfAborted();
    const results = await Promise.allSettled(dates.slice(i, i + 5).map(fetchDay));
    for (const result of results) {
      if (result.status === "fulfilled") days.push(result.value);
      else incomplete = true;
    }
  }
  if (!days.length) {
    if (incomplete) throw new Error("Sensor history is unavailable");
    return { data: [], processes: [], metrics: [] };
  }

  // Default selections may differ by day. Display one process at a time.
  const selected = days.find(day => day.data.length > 0) ?? days[0];
  const matchingDays = days.filter(day => day.selectedProcessId === selected.selectedProcessId);
  return {
    ...selected,
    data: matchingDays.flatMap(day => day.data),
    processes: Array.from(new Map(days.flatMap(day => day.processes).map(process => [process.id, process])).values()),
    metrics: Array.from(new Map(matchingDays.flatMap(day => day.metrics).map(metric => [metric.key, metric])).values()),
    incomplete: incomplete || matchingDays.some(day => day.incomplete),
  };
}

export function useSensorData(
  sensorType: string,
  isLiveMode: boolean,
  selectedDate: Date,
  daysRange = 1,
  processId?: string,
) {
  const dateKey = isLiveMode ? "live" : selectedDate.toISOString().slice(0, 10);
  return useQuery({
    queryKey: ["sensor-data", sensorType, dateKey, daysRange, processId],
    queryFn: ({ signal }) => fetchSensorData(sensorType, isLiveMode, selectedDate, daysRange, processId, signal),
    placeholderData: previous => previous && {
      data: [],
      metrics: [],
      processes: previous.processes,
      mode: previous.mode,
    },
    refetchInterval: isLiveMode ? 10000 : false,
    enabled: !!sensorType,
  });
}
