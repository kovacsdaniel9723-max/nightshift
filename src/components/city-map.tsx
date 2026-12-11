import { project } from "@/lib/game";

const RIVER: ReadonlyArray<readonly [number, number]> = [
  [47.538, 19.046],
  [47.522, 19.044],
  [47.508, 19.0435],
  [47.495, 19.047],
  [47.48, 19.055],
];

export type MapPin = {
  id: string;
  name: string;
  lat: number;
  lng: number;
  done?: boolean;
};

export function CityMap({ pins, onSelect, focusId }: { pins: MapPin[]; onSelect?: (id: string) => void; focusId?: string | null }) {
  const d = RIVER.map(([lat, lng], index) => {
    const point = project(lat, lng);
    return (index === 0 ? "M " : "L ") + point.x.toFixed(2) + " " + point.y.toFixed(2);
  }).join(" ");
  return (
    <div className="ns-map" role="img" aria-label="Budapest éjszakai térképe">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <path d={d} />
      </svg>
      <span className="ns-geo ns-geo-buda">Buda</span>
      <span className="ns-geo ns-geo-pest">Pest</span>
      <span className="ns-geo ns-geo-river">Duna</span>
      <span className="ns-geo ns-geo-north">É</span>
      {pins.map((pin) => {
        const point = project(pin.lat, pin.lng);
        const className = "ns-pin" + (pin.done ? " is-done" : "") + (focusId === pin.id ? " is-focus" : "");
        const style = { left: point.x + "%", top: point.y + "%" };
        if (!onSelect) return <span key={pin.id} className={className} style={style} title={pin.name} />;
        return (
          <button
            key={pin.id}
            type="button"
            className={className}
            style={style}
            title={pin.name}
            aria-label={pin.name}
            onClick={() => onSelect(pin.id)}
          />
        );
      })}
    </div>
  );
}
