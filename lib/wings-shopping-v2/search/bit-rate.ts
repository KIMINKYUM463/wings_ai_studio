type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null;

/** 더우인·틱톡 bit_rate 목록 → 해상도 큰 순서의 play_addr (H.265/ByteVC1 는 브라우저·편집에서 문제가 많아 뺀다) */
export function bestBitRates(list: unknown): unknown[] {
  if (!Array.isArray(list)) return [];
  const rows = list.filter(isObj).filter((b) => {
    const gear = String(b.gear_name ?? '');
    return !Number(b.is_h265) && !Number(b.is_bytevc1) && b.is_h265 !== true && b.is_bytevc1 !== true && !/bytevc1|h265/i.test(gear) && isObj(b.play_addr);
  });
  const area = (b: Obj) => { const p = b.play_addr as Obj; return (Number(p.width) || 0) * (Number(p.height) || 0); };
  return rows.sort((a, b) => area(b) - area(a) || (Number(b.bit_rate) || 0) - (Number(a.bit_rate) || 0)).map((b) => b.play_addr);
}
