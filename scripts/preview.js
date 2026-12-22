// 조종 없는 미리보기를 한 폴더로 모은다: npm run preview → dist-preview/
// 배포되는 public에는 넣지 않으므로 친구가 받는 주소에서는 열리지 않는다.
import { cp, rm } from 'node:fs/promises';

const out = 'dist-preview';
await rm(out, { recursive: true, force: true });
await cp('preview', out, { recursive: true });
for (const name of ['js', 'photos', 'icons', 'people', 'style.css']) await cp(`public/${name}`, `${out}/${name}`, { recursive: true });
console.log(`${out}/ 준비됨`);
