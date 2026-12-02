/** Le uma coluna sem se importar com a caixa do nome. */
export function pick(o: any, ...keys: string[]): any {
  if (!o) return undefined;
  for (const k of keys) {
    for (const v of [k, k.toUpperCase(), k.toLowerCase()]) {
      if (o[v] !== undefined && o[v] !== null) return o[v];
    }
  }
  // ultima tentativa: comparacao normalizada das chaves do objeto
  const alvo = keys.map((k) => k.toLowerCase());
  for (const key of Object.keys(o)) {
    if (alvo.includes(key.toLowerCase()) && o[key] !== undefined && o[key] !== null) return o[key];
  }
  return undefined;
}
