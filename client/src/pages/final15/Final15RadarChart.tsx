import {
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
} from "recharts";

export default function Final15RadarChart({
  data,
}: {
  data: Array<{ subject: string; score: number }>;
}) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <RadarChart data={data}>
        <PolarGrid stroke="#e5e7eb" />
        <PolarAngleAxis dataKey="subject" tick={{ fontSize: 11, fill: "#525252" }} />
        <PolarRadiusAxis domain={[0, 90]} tick={false} axisLine={false} />
        <Radar dataKey="score" stroke="#ef4444" fill="#ef4444" fillOpacity={0.22} strokeWidth={2} />
      </RadarChart>
    </ResponsiveContainer>
  );
}
