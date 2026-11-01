import React from 'react';
import { TruckSlot } from '../types';

import { FALLBACK_TRUCK_IMAGE } from '../constants';

const BACKUP_IMAGE = FALLBACK_TRUCK_IMAGE;

interface Props {
  slot: TruckSlot;
  onClick: (slot: TruckSlot) => void;
  onDragStart: (e: React.DragEvent, slot: TruckSlot) => void;
  onDragOver: (e: React.DragEvent) => void;
  onDrop: (e: React.DragEvent, slot: TruckSlot) => void;
}

const ParkingSlot: React.FC<Props> = ({ slot, onClick, onDragStart, onDragOver, onDrop }) => {
  // 1. Get the value directly from App.tsx ("2", "1", "0", "OVERSTAY")
  const statusLabel = slot.remainingDays;

  // 2. Determine Badge Color based on the value
  let badgeStyle = "bg-emerald-600/90 border-emerald-400 text-white"; // Default: Safe (Green)

  if (statusLabel === "OVERSTAY") {
    badgeStyle = "bg-red-600 border-red-400 text-white animate-pulse";
  } 
  // If 0 days (Today) or 1 day (Tomorrow), use Amber (Warning)
  else if (statusLabel === "0" || statusLabel === "1") {
    badgeStyle = "bg-amber-500/90 border-amber-300 text-black";
  }

  return (
    <div
      draggable
      onDragStart={(e) => onDragStart(e, slot)}
      onDragOver={onDragOver}
      onDrop={(e) => onDrop(e, slot)}
      onClick={() => onClick(slot)}
      className={`
        relative aspect-[3/4] rounded-2xl border-2 transition-all duration-300 cursor-pointer overflow-hidden group hover:scale-[1.02] shadow-2xl
        
        /* HOVER EFFECT: Gold Border + Gold Glow from behind */
        hover:border-amber-400 hover:shadow-[0_0_35px_rgba(251,191,36,0.6)]

        ${slot.isOccupied 
          ? (slot.isOverdue ? 'bg-rose-950 border-rose-500 shadow-[0_0_40px_rgba(244,63,94,0.6)]' : 'bg-zinc-900 border-red-600 shadow-[0_0_30px_rgba(220,38,38,0.5)]') 
          : 'bg-zinc-800 border-emerald-500 shadow-[0_0_20px_rgba(16,185,129,0.3)]'
        }
      `}
    >
      {/* --- BACKGROUND IMAGE --- */}
      <div className="absolute inset-0 z-0 bg-zinc-800">
          <img 
            src={slot.truckImageUrl || BACKUP_IMAGE} 
            alt="Truck" 
            onError={(e) => {
              e.currentTarget.src = BACKUP_IMAGE;
              e.currentTarget.onerror = null; 
            }}
            // High Brightness + Contrast for sunlight visibility
            className="w-full h-full object-cover brightness-110 contrast-125"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent" />
      </div>

      {/* --- CONTENT CONTAINER --- */}
      <div className="relative z-10 p-3 h-full flex flex-col justify-between">
        
        {/* TOP HEADER */}
        <div className="flex justify-between items-start">
          {/* Lot Number (Bright Gold) */}
          <span className="oswald font-black text-4xl text-amber-400 tracking-tighter drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)] stroke-black">
            {slot.id}
          </span>
          
          {/* Status Dot */}
          <div className={`w-3 h-3 rounded-full shadow-[0_0_10px_currentColor]
            ${slot.isOccupied 
                ? 'bg-red-600 text-red-600'
                : 'bg-emerald-500 text-emerald-500'
            }
            ${slot.isOverdue ? 'animate-ping' : ''} 
          `} />
        </div>

        {/* MIDDLE: Info */}
        {slot.isOccupied ? (
          // No Black Background, White Text with Shadow
          <div className="space-y-0.5 mt-2">
             <p className="text-white font-black text-3xl uppercase leading-none truncate drop-shadow-[0_3px_3px_rgba(0,0,0,1)] stroke-black">
                {slot.truckNumber}
             </p>
             <p className="text-[10px] font-bold text-white uppercase tracking-widest truncate drop-shadow-[0_2px_2px_rgba(0,0,0,1)]">
                {slot.companyName}
             </p>
          </div>
        ) : (
          <div className="flex items-center justify-center h-full">
            {/* Small OPEN Label */}
            <div className="bg-emerald-600/90 px-3 py-1 rounded-lg border border-emerald-400 shadow-lg backdrop-blur-sm">
                <p className="text-xs font-black uppercase tracking-widest text-white drop-shadow-md">OPEN</p>
            </div>
          </div>
        )}

        {/* BOTTOM: Stay Info + Countdown */}
        {slot.isOccupied && (
          <div className="flex justify-between items-end border-t-2 border-white/20 pt-2 mt-1">
              {/* Left: Total Duration */}
              <div>
                <p className="text-[10px] font-black uppercase text-zinc-300 tracking-wider drop-shadow-md">Duration</p>
                <p className="text-2xl font-black text-white leading-none drop-shadow-[0_2px_2px_rgba(0,0,0,1)]">
                    {slot.stayDays}<span className="text-sm align-top text-zinc-300 ml-0.5">DAYS</span>
                </p>
              </div>
              
              {/* Right: Countdown Badge (Pure Number) */}
              <div>
                 <div className={`px-2 py-1 rounded-md border text-xl font-black uppercase shadow-lg tracking-wider backdrop-blur-md ${badgeStyle}`}>
                   {/* JUST THE NUMBER (e.g. "2", "1", "0") OR "OVERSTAY" */}
                   {statusLabel}
                 </div>
              </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default ParkingSlot;