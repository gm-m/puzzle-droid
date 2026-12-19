// SPDX-License-Identifier: GPL-3.0-or-later
// Deterministic compositions. Require a unique key and, in two, a single reply and finish.
import { Chess, SQUARES } from 'chess.js';
import { writeFileSync } from 'node:fs';

let seed = 7081;
const pick = arr => arr[Math.floor((seed = seed * 16807 % 2147483647) / 2147483647 * arr.length)];
const edge = SQUARES.filter(s => /[a-h][18]|[ah]/.test(s));
function candidate(color) {
  const other = color === 'w' ? 'b' : 'w';
  const c = new Chess();
  c.clear();
  c.put({type:'k',color:other}, pick(edge));
  for (const type of 'k' + pick(['qr','qbn','rr','rnb','qn','q','rb','qpp','rnp','rbn'])) {
    const s = pick(SQUARES);
    if (c.get(s) || type === 'p' && /[18]/.test(s)) return;
    c.put({type,color},s);
  }
  for(const type of pick(['p','pp','n','r','bp',''])) {
    const s=pick(SQUARES);
    if(c.get(s) || type==='p' && /[18]/.test(s)) return;
    c.put({type,color:other},s);
  }
  if(c.isCheck()) return;
  c.setTurn('b');
  if(c.isCheck()) return;
  c.setTurn(color);
  return c;
}
const one=[],two=[], seen=new Set();
while (one.length<65 || two.length<35) {
  const c=candidate((one.length+two.length)%2?'b':'w');
  if(!c || seen.has(c.fen())) continue;
  const fen=c.fen(), moves=c.moves(), mates=moves.filter(m=>m.endsWith('#'));
  if(mates.length) {
    if(mates.length===1 && one.length<65) { one.push([fen,mates]); seen.add(fen); }
    continue;
  }
  if(two.length>=35)continue;
  const keys=[];
  // First screen for forcing checks, then rule out all alternative keys.
  for(const move of moves.sort((a,b)=>Number(b.endsWith('+'))-Number(a.endsWith('+')))) {
    if(!move.endsWith('+') && !keys.length)break;
    c.move(move);
    const replies=c.moves();
    let line;
    if(replies.length && replies.every(reply=>{
      c.move(reply);
      const wins=c.moves().filter(m=>m.endsWith('#'));
      c.undo();
      if(replies.length===1 && wins.length===1)line=[move,reply,wins[0]];
      return wins.length>0;
    })) keys.push(line);
    c.undo();
    if(keys.length>1)break;
  }
  if(keys.length===1 && keys[0]){two.push([fen,keys[0]]);seen.add(fen)}
}
function save(name,entries) {
  writeFileSync('public/assets/pgn/'+name+'.pgn',entries.map(([fen,line],i)=>{
    const c=new Chess(fen);
    const theme=line.length===1?'Matto in una':'Matto in due';
    c.header('Event',theme+' · '+(i+1),'Theme',theme,'Difficulty',line.length===1?'Base':'Intermedio');
    for(const san of line)c.move(san);
    if(!c.isCheckmate())throw Error(fen);
    c.header('Result',c.turn()==='w'?'0-1':'1-0');
    return c.pgn();
  }).join('\n\n')+'\n');
}
save('prime-5-tattiche',one.slice(0,5));
save('matto-in-una',one.slice(5));
save('matto-in-due',two);
