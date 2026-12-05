// CLI-обёртка генератора карты домена (TASK 10.17 §13). Логика — в lib-map.ts
// (единственный генератор; двойная генерация детерминирована, проверяется verify:generated).
import { buildMap } from './lib-map.ts';

if (import.meta.main) {
  const { map, counts } = buildMap();
  console.log(`db/map.json: ${Object.keys(map).length} столбцов, разметка ${JSON.stringify(counts)}`);
}