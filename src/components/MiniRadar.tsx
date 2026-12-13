import React from 'react';
import type { MatchSnapshot, PlayerEntity } from '../game/types.ts';

interface Props {
  snapshot: MatchSnapshot;
  localPlayer: PlayerEntity;
}

export const MiniRadar: React.FC<Props> = ({ snapshot, localPlayer }) => {
  const size = 128;
  const half = size / 2;
  const scale = 1.45; // 44m arena fits inside 64px radius

  const toRadar = (wx: number, wz: number) => {
    const dx = wx - localPlayer.x;
    const dz = wz - localPlayer.z;
    return {
      x: Math.max(6, Math.min(size - 6, half + dx * scale)),
      y: Math.max(6, Math.min(size - 6, half + dz * scale)),
    };
  };

  return (
    <div className="relative rounded-lg border border-white/10 bg-[#0B0E14]/90 p-1.5">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="block">
        <circle cx={half} cy={half} r={half - 4} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
        <circle cx={half} cy={half} r={(half - 4) * 0.5} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="1" />
        <line x1={half} y1={4} x2={half} y2={size - 4} stroke="rgba(255,255,255,0.05)" strokeWidth="1" />
        <line x1={4} y1={half} x2={size - 4} y2={half} stroke="rgba(255,255,255,0.05)" strokeWidth="1" />

        {/* Barricades */}
        {snapshot.barricades.map((b) => {
          const p = toRadar(b.x, b.z);
          return (
            <rect
              key={b.id}
              x={p.x - 2.5}
              y={p.y - 2.5}
              width={5}
              height={5}
              fill={b.hp > 0 ? '#94A3B8' : '#475569'}
              opacity={b.hp > 0 ? 0.85 : 0.3}
            />
          );
        })}

        {/* Pickups */}
        {snapshot.pickups.map((pk) => {
          const p = toRadar(pk.x, pk.z);
          return <circle key={pk.id} cx={p.x} cy={p.y} r={2} fill="#38BDF8" />;
        })}

        {/* Zombies */}
        {snapshot.zombies.map((z) => {
          const p = toRadar(z.x, z.z);
          const color =
            z.type === 'brute'
              ? '#F97316'
              : z.type === 'spitter'
                ? '#84CC16'
                : z.type === 'sprinter'
                  ? '#F43F5E'
                  : '#EF4444';
          return <circle key={z.id} cx={p.x} cy={p.y} r={z.type === 'brute' ? 3.2 : 2.1} fill={color} />;
        })}

        {/* Teammates */}
        {snapshot.players
          .filter((pl) => pl.id !== localPlayer.id && pl.alive)
          .map((pl) => {
            const p = toRadar(pl.x, pl.z);
            return <circle key={pl.id} cx={p.x} cy={p.y} r={3.2} fill="#10B981" />;
          })}

        {/* Local player */}
        <circle cx={half} cy={half} r={3.5} fill="#F59E0B" />
      </svg>
    </div>
  );
};
