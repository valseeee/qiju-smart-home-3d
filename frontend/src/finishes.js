export function roomFinish(room,finishes) {
  const saved=finishes.find(f=>f.id===room.floorFinish);
  if(saved)return saved;
  if(room.id==='bath'||/卫|浴/.test(room.name))return finishes.find(f=>f.id==='terrazzo');
  if(['entry','kitchen'].includes(room.id)||/玄关|厨|过道/.test(room.name))return finishes.find(f=>f.id==='limestone');
  if(room.id==='bedroom'||/卧室/.test(room.name))return finishes.find(f=>f.id==='walnut');
  return finishes.find(f=>f.id==='oak');
}
