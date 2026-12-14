import React from 'react';
import { Radar } from 'lucide-react';

export const RadarSkeleton: React.FC = () => (
  <div
    aria-busy="true"
    aria-label="Cargando mapa de radar y satélite"
    className="flex flex-col rounded-xl border border-slate-800 bg-[#0B111C] overflow-hidden"
  >
    <div className="h-14 border-b border-slate-800 bg-[#070B12] px-4 flex items-center gap-3">
      <div className="h-7 w-32 rounded-md bg-slate-800/80 animate-pulse motion-reduce:animate-none" />
      <div className="h-7 w-28 rounded-md bg-slate-800/60 animate-pulse motion-reduce:animate-none" />
      <div className="h-7 w-24 rounded-md bg-slate-800/60 animate-pulse motion-reduce:animate-none hidden sm:block" />
    </div>
    <div className="relative h-[460px] sm:h-[540px] lg:h-[580px] w-full bg-[#06090F] flex flex-col items-center justify-center gap-3 text-slate-400">
      <Radar className="h-8 w-8 text-cyan-400 animate-spin motion-reduce:animate-none" />
      <span className="text-xs font-mono">Cargando mapa meteorológico y satélite GOES-19...</span>
    </div>
    <div className="h-16 border-t border-slate-800 bg-[#070B12] px-4 flex items-center">
      <div className="h-4 w-72 rounded bg-slate-800/70 animate-pulse motion-reduce:animate-none" />
    </div>
  </div>
);
