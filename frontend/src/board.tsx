import type { ReactNode } from 'react';
import { decodeFen } from './chess';

const files = 'abcdefgh';

const shapes: Record<string, ReactNode> = {
  k: <><path d="M22.5 13V3m-4 4h8" fill="none"/><path d="M22.5 24s-5-7-4-11c.8-3.7 7.2-3.7 8 0 1 4-4 11-4 11Z"/><path d="M11 30c-4-3-5.7-9-2.4-12.1 4.9-4.7 11.2.2 13.9 5.4 2.7-5.2 9-10.1 13.9-5.4C39.7 21 38 27 34 30v8c-6.5 3.8-16.5 3.8-23 0Z"/><path d="M11 30c6-3 17-3 23 0m-23 4c6-2.6 17-2.6 23 0m-23 4c6-2 17-2 23 0" className="stroke-(--detail)" fill="none"/></>,
  q: <><path d="m8 16 4 14v8c4.5 4 16.5 4 21 0v-8l4-14-8 8-1-11-5.5 11L17 13l-1 11Z"/><circle cx="7.5" cy="13" r="2.6"/><circle cx="17" cy="10.5" r="2.6"/><circle cx="28" cy="10.5" r="2.6"/><circle cx="37.5" cy="13" r="2.6"/><path d="M12 30c5.5-2.5 15.5-2.5 21 0m-21 4c5.5-2.1 15.5-2.1 21 0m-21 4c5.5-2.1 15.5-2.1 21 0" className="stroke-(--detail)" fill="none"/></>,
  r: <><path d="M9 39v-4l3-3v-4l3-3V17l-4-3V7h6v4h3V7h5v4h3V7h6v7l-4 3v8l3 3v4l3 3v4Z"/><path d="M11 14h23m-19 3h15m-15 8h15m-18 3h21m-21 4h21M9 35h27" className="stroke-(--detail)" fill="none"/></>,
  b: <><path d="M10 38c-2-1.5.5-4.5 4-5.5 2-1 4.5-1 6-4h5c1.5 3 4 3 6 4 3.5 1 6 4 4 5.5-2.5 2-7.5.5-12.5.5S12.5 40 10 38Z"/><path d="M17 29c-1.5-1-2-3-1-5-5.5-4-4-9.8 6.5-16 10.5 6.2 12 12 6.5 16 1 2 .5 4-1 5Z"/><circle cx="22.5" cy="6.5" r="2.5"/><path d="m23 13-4 8m1-4 6 3m-10 4h13m-12 5h11m-14 5.5c5-1.5 12-1.5 17 0" className="stroke-(--detail)" fill="none"/></>,
  n: <><path d="M11 39c0-6.8 2.5-11.3 9-16-3 1.6-5.4 2.3-8.2 1.4l-3 1L6 21l4-4.3 2.3-4.4 4-3.3 1.7-5 3.2 4.6 3.5-2.8 1.2 3.5C34 11 38.4 20 37 39Z"/><path d="M22 10c7 2.5 12 10 11 25M10 21l1.3-1.2m5.2-3.8 1.5-1.1M12 35h24" className="stroke-(--detail)" fill="none" strokeWidth="1.8"/></>,
  p: <><path d="M22.5 9a5.3 5.3 0 0 1 3.4 9.4 7.5 7.5 0 0 1 2.7 10.5c4.2 2.3 6 5.5 6 9.1H10.4c0-3.6 1.8-6.8 6-9.1a7.5 7.5 0 0 1 2.7-10.5A5.3 5.3 0 0 1 22.5 9Z"/><path d="M16 29h13m-17 6h21" className="stroke-(--detail)" fill="none"/></>,
};

export function Piece({ piece, className = 'h-full w-full' }: { piece: string; className?: string }) {
  const white = piece === piece.toUpperCase();
  return <svg viewBox="0 0 45 45" aria-hidden="true" className={`${className} ${white ? '[--detail:#624b42]' : '[--detail:#bcab99]'}`} fill={white ? '#fff6e6' : '#272223'} stroke={white ? '#302524' : '#211a1b'} strokeWidth="1.55" strokeLinejoin="round" strokeLinecap="round">{shapes[piece.toLowerCase()]}</svg>;
}

export function Board({ fen, marks = [], coordinates = false, label, flip = false }: { fen: string; marks?: string[]; coordinates?: boolean; label: string; flip?: boolean }) {
  const squares = decodeFen(fen)?.squares ?? Array<string>(64).fill('');
  return <div role="img" aria-label={label} className="relative grid aspect-square w-full grid-cols-8 grid-rows-8 overflow-hidden">
    {Array.from({ length: 64 }, (_, display) => {
      const index = flip ? 63 - display : display;
      const row = Math.floor(index / 8);
      const col = index % 8;
      const rank = 8 - row;
      const tag = marks.indexOf(`${files[col]}${rank}`);
      const light = (row + col) % 2 === 0;
      const square = tag === 1 ? 'bg-[#b96e77]' : tag === 0 ? 'bg-[#bd9190]' : light ? 'bg-[#e4cfb4]' : 'bg-[#9d7e70]';
      return <div aria-hidden="true" key={display} className={`relative flex min-w-0 items-center justify-center ${square}`}>
        {squares[index] && <Piece piece={squares[index]} className="size-[92%] drop-shadow-[0_1px_0_#42271c55]" />}
        {coordinates && display % 8 === 0 && <span className="absolute top-[2px] left-[3px] text-xs leading-none font-bold text-[#382922]">{rank}</span>}
        {coordinates && display >= 56 && <span className="absolute right-[3px] bottom-[2px] text-xs leading-none font-bold text-[#382922]">{files[col]}</span>}
      </div>;
    })}
  </div>;
}

